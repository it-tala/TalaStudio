-- TalaStudio buyer portal: team functions (public.ts_staff_*). Caller must be in commerce.staff.
-- The team steps in at: PI review (only when the system could not issue it), payments, production/QC,
-- loading and shipment. Account approval is gone: staff can only suspend a company after the fact.

create function commerce.staff_check(p_roles text[] default null)
returns commerce.staff language plpgsql stable security definer set search_path = '' as $$
declare s commerce.staff;
begin
  select * into s from commerce.staff where user_id = auth.uid();
  if not found then raise exception 'staff_only' using errcode = '42501'; end if;
  if p_roles is not null and s.role <> 'admin' and not (s.role = any (p_roles)) then
    raise exception 'role_not_allowed:%', s.role using errcode = '42501';
  end if;
  return s;
end $$;

-- Recalculate PI totals after prices or freight change.
create function commerce.pi_recalc(p_pi uuid)
returns void language sql security definer set search_path = '' as $$
  update commerce.pi_items set amount = unit_price * qty where pi_id = p_pi;
  update commerce.proforma_invoices pi set
    subtotal = x.sub, total = x.sub + pi.freight, deposit_amount = round((x.sub + pi.freight) * pi.deposit_pct / 100, 2)
  from (select sum(amount) sub from commerce.pi_items where pi_id = p_pi) x
  where pi.id = p_pi;
$$;

-- Payments: used by staff (wire) and by the payment gateway webhook (service role, phase 2).
create function commerce.record_payment(p_invoice uuid, p_amount numeric, p_method text, p_reference text,
                                        p_gateway text default null, p_fee numeric default 0, p_raw jsonb default null,
                                        p_received_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare inv commerce.invoices; o commerce.orders; v_paid numeric;
begin
  select * into inv from commerce.invoices where id = p_invoice for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if inv.status = 'void' then raise exception 'invoice_void' using errcode = '55000'; end if;
  insert into commerce.payments (invoice_id, method, gateway, reference, amount, fee, received_at, confirmed_by, raw)
  values (p_invoice, p_method, p_gateway, p_reference, p_amount, coalesce(p_fee, 0), coalesce(p_received_at, now()), auth.uid(), p_raw)
  on conflict (method, reference) do nothing;   -- same webhook twice = one payment
  if not found then return jsonb_build_object('duplicate', true); end if;

  select sum(amount) into v_paid from commerce.payments where invoice_id = p_invoice;
  update commerce.invoices set paid_amount = v_paid,
    status = case when v_paid >= amount then 'paid' else 'partially_paid' end
  where id = p_invoice returning * into inv;

  select * into o from commerce.orders where id = inv.order_id;
  if inv.kind = 'deposit' and inv.status = 'paid' and o.stage = 'awaiting_deposit' then
    update commerce.orders set stage = 'confirmed', updated_at = now() where id = o.id;
    perform commerce.log(o.company_id, 'order', o.id, 'stage:confirmed', null, 'both');
  end if;
  perform commerce.log(o.company_id, 'invoice', inv.id, 'payment_received',
    jsonb_build_object('amount', p_amount, 'invoice', inv.number, 'status', inv.status), 'both');
  return to_jsonb(inv);
end $$;

-- ===== Staff functions =====================================================================================

-- Work queue: what the team must act on now.
create function public.ts_staff_inbox()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check();
begin
  return jsonb_build_object(
    'pi_review', (select jsonb_agg(jsonb_build_object('id', pi.id, 'number', pi.number, 'company', c.name,
                    'reasons', pi.review_reasons, 'subtotal', pi.subtotal, 'created_at', pi.created_at) order by pi.created_at)
                  from commerce.proforma_invoices pi join commerce.companies c on c.id = pi.company_id where pi.status = 'pending_review'),
    'pi_issued', (select jsonb_agg(jsonb_build_object('id', pi.id, 'number', pi.number, 'company', c.name, 'total', pi.total,
                    'valid_until', pi.valid_until) order by pi.valid_until)
                  from commerce.proforma_invoices pi join commerce.companies c on c.id = pi.company_id where pi.status = 'issued'),
    'unpaid', (select jsonb_agg(jsonb_build_object('id', i.id, 'number', i.number, 'order', o.number, 'company', c.name,
                 'kind', i.kind, 'amount', i.amount, 'paid', i.paid_amount, 'due_date', i.due_date) order by i.due_date)
               from commerce.invoices i join commerce.orders o on o.id = i.order_id join commerce.companies c on c.id = o.company_id
               where i.status in ('unpaid', 'partially_paid')),
    'orders', (select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'company', c.name, 'stage', o.stage,
                 'target_ship_date', o.target_ship_date) order by o.created_at)
               from commerce.orders o join commerce.companies c on c.id = o.company_id where o.stage not in ('closed', 'cancelled')),
    'new_companies', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'country', c.country,
                        'type', c.business_type, 'status', c.status, 'created_at', c.created_at) order by c.created_at desc)
                      from commerce.companies c where c.created_at > now() - interval '14 days'),
    'outbox_pending', (select count(*) from commerce.activity where notify is not null and notified_at is null));
end $$;

create function public.ts_staff_pi_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check();
begin
  return commerce.pi_json(p_id) || jsonb_build_object('company',
    (select to_jsonb(c) from commerce.companies c join commerce.proforma_invoices pi on pi.company_id = c.id where pi.id = p_id));
end $$;

-- Fill in what the system could not: prices per line, freight, incoterm, lead time, note to buyer.
-- p: {"lines": [{"line": 1, "unit_price": 210}], "freight": 0, "incoterm": "FOB", "lead_time_days": 75, "note": "..."}
create function public.ts_staff_pi_update(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales']); pi commerce.proforma_invoices; l jsonb;
begin
  select * into pi from commerce.proforma_invoices where id = p_id;
  if pi.status <> 'pending_review' then raise exception 'pi_not_in_review:%', pi.status using errcode = '55000'; end if;
  for l in select * from jsonb_array_elements(coalesce(p -> 'lines', '[]')) loop
    update commerce.pi_items set unit_price = (l ->> 'unit_price')::numeric,
      note = coalesce(l ->> 'note', note)
    where pi_id = p_id and line = (l ->> 'line')::int;
  end loop;
  update commerce.proforma_invoices set
    freight = coalesce((p ->> 'freight')::numeric, freight),
    incoterm = coalesce(nullif(p ->> 'incoterm', ''), incoterm),
    lead_time_days = coalesce((p ->> 'lead_time_days')::int, lead_time_days),
    deposit_pct = coalesce((p ->> 'deposit_pct')::numeric, deposit_pct),
    note = coalesce(p ->> 'note', note)
  where id = p_id;
  perform commerce.pi_recalc(p_id);
  return public.ts_staff_pi_get(p_id);
end $$;

create function public.ts_staff_pi_issue(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales']); pi commerce.proforma_invoices;
begin
  select * into pi from commerce.proforma_invoices where id = p_id;
  if pi.status <> 'pending_review' then raise exception 'pi_not_in_review:%', pi.status using errcode = '55000'; end if;
  if exists (select 1 from commerce.pi_items where pi_id = p_id and unit_price is null) then
    raise exception 'lines_without_price' using errcode = '22023';
  end if;
  perform commerce.pi_recalc(p_id);
  update commerce.proforma_invoices set status = 'issued', issued_at = now(), issued_by = auth.uid(),
    valid_until = current_date + (select pi_valid_days from commerce.settings)
  where id = p_id;
  perform commerce.log(pi.company_id, 'pi', p_id, 'issued_by_staff', jsonb_build_object('by', s.name), 'buyer');
  return public.ts_staff_pi_get(p_id);
end $$;

-- Send it back: PI cancelled, container returns to the buyer as a draft, with a note.
create function public.ts_staff_pi_return(p_id uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales']); pi commerce.proforma_invoices;
begin
  select * into pi from commerce.proforma_invoices where id = p_id;
  if pi.status not in ('pending_review', 'issued') then raise exception 'pi_locked:%', pi.status using errcode = '55000'; end if;
  update commerce.proforma_invoices set status = 'cancelled', note = p_note where id = p_id;
  update commerce.containers set status = 'draft', submitted_at = null, updated_at = now() where id = pi.container_id;
  perform commerce.log(pi.company_id, 'pi', p_id, 'returned_to_buyer', jsonb_build_object('note', p_note), 'buyer');
  return commerce.pi_json(p_id);
end $$;

create function public.ts_staff_payment_record(p_invoice uuid, p_amount numeric, p_reference text,
                                               p_method text default 'wire', p_received_at timestamptz default now())
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['finance']);
begin
  return commerce.record_payment(p_invoice, p_amount, p_method, p_reference, null, 0, null, p_received_at);
end $$;

-- Move an order along. ready_to_load issues the balance invoice (QC passed, before loading).
create function public.ts_staff_order_stage(p_id uuid, p_stage text, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales', 'logistics']); o commerce.orders; v_total numeric; v_dep numeric;
begin
  select * into o from commerce.orders where id = p_id for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_stage = 'in_production' and o.stage = 'awaiting_deposit' then
    raise exception 'deposit_not_paid' using errcode = '55000';
  end if;
  if p_stage = 'loaded' and exists (select 1 from commerce.invoices where order_id = p_id and kind = 'balance' and status <> 'paid')
     and coalesce(p_note, '') not ilike '%against b/l%' then
    -- Balance before loading is the default term; "against B/L" in the note lets it through.
    raise exception 'balance_not_paid' using errcode = '55000';
  end if;
  update commerce.orders set stage = p_stage, updated_at = now() where id = p_id;

  if p_stage = 'ready_to_load' and not exists (select 1 from commerce.invoices where order_id = p_id and kind = 'balance') then
    select total into v_total from commerce.proforma_invoices where id = o.pi_id;
    select coalesce(sum(amount), 0) into v_dep from commerce.invoices where order_id = p_id and kind = 'deposit';
    insert into commerce.invoices (number, order_id, kind, amount, currency, due_date)
    values (commerce.next_number('INV'), p_id, 'balance', v_total - v_dep,
            (select currency from commerce.proforma_invoices where id = o.pi_id),
            current_date + (select balance_due_days from commerce.settings));
  end if;
  perform commerce.log(o.company_id, 'order', p_id, 'stage:' || p_stage, jsonb_build_object('note', p_note), 'buyer');
  return commerce.order_json(p_id, false);
end $$;

create function public.ts_staff_order_item(p_order uuid, p_line int, p_status text, p_qc_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales', 'logistics']);
begin
  update commerce.order_items set status = p_status, qc_note = coalesce(p_qc_note, qc_note) where order_id = p_order and line = p_line;
  return commerce.order_json(p_order, false);
end $$;

-- Create or edit the shipment of an order. p: container_no, seal_no, bl_no, shipping_line, vessel, voyage, pol, pod, etd, eta
create function public.ts_staff_shipment_save(p_order uuid, p jsonb, p_shipment uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['logistics']); v uuid := p_shipment; o commerce.orders;
begin
  select * into o from commerce.orders where id = p_order;
  if v is null then
    insert into commerce.shipments (order_id, pol) values (p_order, (select port_of_loading from commerce.settings)) returning id into v;
  end if;
  update commerce.shipments set
    container_no = coalesce(p ->> 'container_no', container_no), seal_no = coalesce(p ->> 'seal_no', seal_no),
    bl_no = coalesce(p ->> 'bl_no', bl_no), shipping_line = coalesce(p ->> 'shipping_line', shipping_line),
    vessel = coalesce(p ->> 'vessel', vessel), voyage = coalesce(p ->> 'voyage', voyage),
    pol = coalesce(p ->> 'pol', pol), pod = coalesce(p ->> 'pod', pod),
    etd = coalesce((p ->> 'etd')::date, etd), eta = coalesce((p ->> 'eta')::date, eta), updated_at = now()
  where id = v and order_id = p_order;
  perform commerce.log(o.company_id, 'shipment', v, 'saved', p, null);
  return commerce.order_json(p_order, false);
end $$;

-- One tracking event (manual now; an API job can call commerce tables directly later with source 'api').
-- kind eta_changed: pass the new date in p_new_eta.
create function public.ts_staff_shipment_event(p_shipment uuid, p_kind text, p_at timestamptz default now(),
                                               p_location text default null, p_note text default null, p_new_eta date default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['logistics']); sh commerce.shipments; o commerce.orders;
begin
  select * into sh from commerce.shipments where id = p_shipment;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into o from commerce.orders where id = sh.order_id;
  insert into commerce.shipment_events (shipment_id, at, kind, location, note) values (p_shipment, p_at, p_kind, p_location, p_note);
  if p_kind = 'eta_changed' and p_new_eta is not null then update commerce.shipments set eta = p_new_eta, updated_at = now() where id = p_shipment; end if;
  if p_kind = 'loaded' and o.stage in ('ready_to_load') then update commerce.orders set stage = 'loaded', updated_at = now() where id = o.id; end if;
  if p_kind = 'departed' and o.stage in ('ready_to_load', 'loaded') then update commerce.orders set stage = 'shipped', updated_at = now() where id = o.id; end if;
  if p_kind = 'arrived' and o.stage in ('loaded', 'shipped') then update commerce.orders set stage = 'arrived', updated_at = now() where id = o.id; end if;
  perform commerce.log(o.company_id, 'shipment', p_shipment, 'event:' || p_kind,
    jsonb_build_object('at', p_at, 'location', p_location, 'new_eta', p_new_eta), 'buyer');
  return commerce.order_json(o.id, false);
end $$;

create function public.ts_staff_document_add(p_order uuid, p_kind text, p_storage_path text, p_title text default null,
                                             p_visible boolean default true, p_shipment uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(); o commerce.orders;
begin
  select * into o from commerce.orders where id = p_order;
  insert into commerce.documents (order_id, shipment_id, kind, title, storage_path, visible_to_buyer)
  values (p_order, p_shipment, p_kind, p_title, p_storage_path, p_visible);
  if p_visible then perform commerce.log(o.company_id, 'order', p_order, 'document:' || p_kind, jsonb_build_object('title', p_title), 'buyer'); end if;
  return commerce.order_json(p_order, false);
end $$;

-- After-the-fact control (no approval gate): suspend/reactivate, price tier, incoterm.
create function public.ts_staff_company_set(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales']);
begin
  update commerce.companies set
    status = coalesce(nullif(p ->> 'status', ''), status),
    price_tier = coalesce(nullif(p ->> 'price_tier', ''), price_tier),
    incoterm = coalesce(nullif(p ->> 'incoterm', ''), incoterm),
    updated_at = now()
  where id = p_id;
  perform commerce.log(p_id, 'company', p_id, 'changed_by_staff', p, null);
  return (select to_jsonb(c) from commerce.companies c where c.id = p_id);
end $$;

create function public.ts_staff_companies()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check();
begin
  return coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object(
      'members', (select count(*) from commerce.company_users u where u.company_id = c.id),
      'containers', (select count(*) from commerce.containers k where k.company_id = c.id and k.status <> 'archived'),
      'orders', (select count(*) from commerce.orders o where o.company_id = c.id)) order by c.created_at desc)
    from commerce.companies c), '[]'::jsonb);
end $$;

create function public.ts_staff_settings(p jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff;
begin
  if p is null then s := commerce.staff_check(); return (select to_jsonb(x) from commerce.settings x); end if;
  s := commerce.staff_check(array['admin']);
  update commerce.settings set
    auto_pi = coalesce((p ->> 'auto_pi')::boolean, auto_pi),
    deposit_pct = coalesce((p ->> 'deposit_pct')::numeric, deposit_pct),
    deposit_due_days = coalesce((p ->> 'deposit_due_days')::int, deposit_due_days),
    balance_due_days = coalesce((p ->> 'balance_due_days')::int, balance_due_days),
    pi_valid_days = coalesce((p ->> 'pi_valid_days')::int, pi_valid_days),
    default_incoterm = coalesce(nullif(p ->> 'default_incoterm', ''), default_incoterm),
    port_of_loading = coalesce(nullif(p ->> 'port_of_loading', ''), port_of_loading),
    updated_at = now();
  return (select to_jsonb(x) from commerce.settings x);
end $$;

-- Trade data entry (CBM / cartons, MOQ, lead time, prices) for many items at once, by STANDARD CODE.
-- p: [{"code": "DH-104", "moq": 10, "lead_time_days": 75, "cbm_override": null,
--      "cartons": [{"l": 1460, "w": 620, "h": 760, "kg": 68}],
--      "prices": [{"fob_usd": 420, "finish": "SO", "tier": "standard"}]}]
-- cartons, when given, replace the item's cartons. prices are added (a new valid_from closes nothing; set valid_to by hand).
create function public.ts_staff_trade_upsert(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s commerce.staff := commerce.staff_check(array['sales']); r jsonb; c jsonb; pr jsonb; v_pl uuid; v_n int := 0; v_missing text[] := '{}'; i int;
begin
  for r in select * from jsonb_array_elements(p) loop
    select id into v_pl from product.placements where code = r ->> 'code' and status <> 'moved' order by published desc limit 1;
    if v_pl is null then v_missing := v_missing || (r ->> 'code'); continue; end if;
    insert into commerce.item_trade (placement_id, moq, lead_time_days, cbm_override, orderable, note)
    values (v_pl, coalesce((r ->> 'moq')::int, 1), (r ->> 'lead_time_days')::int, (r ->> 'cbm_override')::numeric,
            coalesce((r ->> 'orderable')::boolean, true), r ->> 'note')
    on conflict (placement_id) do update set
      moq = coalesce((r ->> 'moq')::int, commerce.item_trade.moq),
      lead_time_days = coalesce((r ->> 'lead_time_days')::int, commerce.item_trade.lead_time_days),
      cbm_override = case when r ? 'cbm_override' then (r ->> 'cbm_override')::numeric else commerce.item_trade.cbm_override end,
      orderable = coalesce((r ->> 'orderable')::boolean, commerce.item_trade.orderable),
      note = coalesce(r ->> 'note', commerce.item_trade.note), updated_at = now();
    if r ? 'cartons' then
      delete from commerce.cartons where placement_id = v_pl;
      i := 0;
      for c in select * from jsonb_array_elements(r -> 'cartons') loop
        i := i + 1;
        insert into commerce.cartons (placement_id, carton_no, length_mm, width_mm, height_mm, gross_kg)
        values (v_pl, i, (c ->> 'l')::int, (c ->> 'w')::int, (c ->> 'h')::int, (c ->> 'kg')::numeric);
      end loop;
    end if;
    for pr in select * from jsonb_array_elements(coalesce(r -> 'prices', '[]')) loop
      insert into commerce.prices (placement_id, finish_id, tier, fob_usd, valid_from)
      values (v_pl, (select id from product.finishes where code = pr ->> 'finish'), coalesce(pr ->> 'tier', 'standard'),
              (pr ->> 'fob_usd')::numeric, coalesce((pr ->> 'valid_from')::date, current_date));
    end loop;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('saved', v_n, 'unknown_codes', v_missing);
end $$;

-- ===== Grants ===============================================================================================
revoke all on all functions in schema commerce from public, anon, authenticated;
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'ts\_staff\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
