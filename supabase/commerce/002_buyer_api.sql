-- TalaStudio buyer portal: internal helpers (commerce.*) and the buyer-facing functions (public.ts_*).
-- Every public function is security definer, checks auth.uid(), and only ever touches the caller's own company.

-- ===== Internal helpers ====================================================================================

create function commerce.log(p_company uuid, p_entity text, p_id uuid, p_action text, p_data jsonb default null, p_notify text default null)
returns void language sql security definer set search_path = '' as $$
  insert into commerce.activity (company_id, entity, entity_id, action, actor, data, notify)
  values (p_company, p_entity, p_id, p_action, auth.uid(), p_data, p_notify);
$$;

create function commerce.next_number(p_prefix text)
returns text language plpgsql security definer set search_path = '' as $$
declare v_year int := extract(year from now()); v_n int;
begin
  insert into commerce.counters (prefix, year, last) values (p_prefix, v_year, 1)
  on conflict (prefix, year) do update set last = commerce.counters.last + 1
  returning last into v_n;
  return p_prefix || '-' || v_year || '-' || lpad(v_n::text, 4, '0');
end $$;

-- The signed-in buyer's company. p_write: owner/buyer only (finance can read and see invoices).
create function commerce.member(p_write boolean default false)
returns commerce.company_users language plpgsql stable security definer set search_path = '' as $$
declare v commerce.company_users; v_status text;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  select * into v from commerce.company_users where user_id = auth.uid();
  if not found then raise exception 'not_registered' using errcode = 'P0002'; end if;
  select status into v_status from commerce.companies where id = v.company_id;
  if v_status <> 'active' then raise exception 'company_suspended' using errcode = '42501'; end if;
  if p_write and v.role = 'finance' then raise exception 'read_only_role' using errcode = '42501'; end if;
  return v;
end $$;

-- m3 and kg for ONE unit of an item: override, else the sum of its cartons. Null = packing not entered yet.
create function commerce.unit_load(p_placement uuid, out cbm numeric, out kg numeric)
language sql stable security definer set search_path = '' as $$
  select coalesce(t.cbm_override, c.cbm), c.kg
  from (select 1) one
  left join commerce.item_trade t on t.placement_id = p_placement
  left join (select sum(length_mm::numeric * width_mm * height_mm) / 1e9 as cbm,
                    case when count(gross_kg) = count(*) then sum(gross_kg) end as kg
             from commerce.cartons where placement_id = p_placement having count(*) > 0) c on true;
$$;

-- FOB price for a tier today: finish-specific first, then "any finish", then the default tier.
create function commerce.unit_price(p_placement uuid, p_finish uuid, p_tier text)
returns numeric language sql stable security definer set search_path = '' as $$
  select p.fob_usd from commerce.prices p
  where p.placement_id = p_placement
    and (p.finish_id = p_finish or p.finish_id is null)
    and p.tier in (p_tier, (select default_tier from commerce.settings))
    and p.valid_from <= current_date and (p.valid_to is null or p.valid_to >= current_date)
  order by (p.tier = p_tier) desc, (p.finish_id is not null) desc, p.valid_from desc
  limit 1;
$$;

-- How full the container is. The builder shows this after every change.
create function commerce.fill(p_container uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_type commerce.container_types;
  v_cbm numeric; v_kg numeric; v_units int; v_missing int; v_n int; v_last numeric; v_pct numeric;
begin
  select t.* into v_type from commerce.containers c join commerce.container_types t on t.code = c.container_type where c.id = p_container;
  select coalesce(sum(i.qty * u.cbm), 0), coalesce(sum(i.qty * u.kg), 0), coalesce(sum(i.qty), 0),
         count(*) filter (where u.cbm is null)
    into v_cbm, v_kg, v_units, v_missing
  from commerce.container_items i cross join lateral commerce.unit_load(i.placement_id) u
  where i.container_id = p_container;

  if v_type.usable_cbm is null then  -- LCL: no box to fill
    return jsonb_build_object('type', v_type.code, 'lcl', true, 'units', v_units, 'cbm', round(v_cbm, 3),
                              'kg', round(v_kg, 1), 'items_missing_packing', v_missing);
  end if;

  -- Volume almost always binds for wooden furniture; weight is checked too.
  v_n := greatest(1, ceil(v_cbm / v_type.usable_cbm)::int, ceil(v_kg / v_type.max_kg)::int);
  v_last := v_cbm - (v_n - 1) * v_type.usable_cbm;          -- m3 in the last container
  v_pct := round(100 * v_last / v_type.usable_cbm, 1);
  return jsonb_build_object(
    'type', v_type.code, 'lcl', false,
    'usable_cbm', v_type.usable_cbm, 'max_kg', v_type.max_kg,
    'units', v_units, 'cbm', round(v_cbm, 3), 'kg', round(v_kg, 1),
    'containers', v_n,
    'last_fill_pct', v_pct,
    'last_free_cbm', round(v_type.usable_cbm - v_last, 3),
    'last_free_kg', round(v_n * v_type.max_kg - v_kg, 1),
    -- grey <80 (room left), green 80-98 (efficient), red >98 (move to next box or bigger type)
    'band', case when v_cbm = 0 then 'empty' when v_pct < 80 then 'room' when v_pct <= 98 then 'efficient' else 'full' end,
    'to_fill_last_cbm', round(v_type.usable_cbm - v_last, 3),
    'items_missing_packing', v_missing);
end $$;

create function commerce.container_json(p_container uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'type', c.container_type, 'status', c.status,
    'updated_at', c.updated_at, 'submitted_at', c.submitted_at,
    'fill', commerce.fill(c.id),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'placement_id', i.placement_id, 'code', p.code, 'name', d.name,
        'finish_id', i.finish_id, 'finish', f.name, 'fabric_id', i.fabric_id, 'fabric', fb.name,
        'qty', i.qty, 'custom', i.custom, 'note', i.note,
        'unit_cbm', round(u.cbm, 4), 'line_cbm', round(i.qty * u.cbm, 3),
        'unit_price', commerce.unit_price(i.placement_id, i.finish_id, co.price_tier),
        'line_price', i.qty * commerce.unit_price(i.placement_id, i.finish_id, co.price_tier),
        'moq', coalesce(t.moq, 1),
        -- how many more of this item still fit in the last container's free space
        'more_fit', case when u.cbm > 0 and (commerce.fill(c.id) ->> 'lcl') = 'false'
                         then floor(((commerce.fill(c.id) ->> 'last_free_cbm')::numeric) / u.cbm) end
      ) order by i.created_at)
      from commerce.container_items i
      join product.placements p on p.id = i.placement_id
      join product.designs d on d.id = p.design_id
      left join product.finishes f on f.id = i.finish_id
      left join product.finishes fb on fb.id = i.fabric_id
      left join commerce.item_trade t on t.placement_id = i.placement_id
      cross join lateral commerce.unit_load(i.placement_id) u
      where i.container_id = c.id), '[]'::jsonb),
    'subtotal', (select sum(i.qty * commerce.unit_price(i.placement_id, i.finish_id, co.price_tier))
                 from commerce.container_items i where i.container_id = c.id),
    'currency', (select currency from commerce.settings))
  from commerce.containers c join commerce.companies co on co.id = c.company_id
  where c.id = p_container;
$$;

-- Snapshot a container into a PI and decide: issue now, or send to team review.
create function commerce.build_pi(p_container uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  s commerce.settings; c commerce.containers; co commerce.companies;
  v_pi uuid; v_fill jsonb; v_reasons text[] := '{}'; v_sub numeric; v_lead int;
begin
  select * into s from commerce.settings;
  select * into c from commerce.containers where id = p_container;
  select * into co from commerce.companies where id = c.company_id;
  v_fill := commerce.fill(p_container);

  insert into commerce.proforma_invoices (number, container_id, company_id, status, container_type, container_count,
    total_cbm, total_kg, incoterm, port_of_loading, dest_port, currency, deposit_pct)
  values (commerce.next_number('PI'), c.id, c.company_id, 'pending_review', c.container_type,
    (v_fill ->> 'containers')::int, (v_fill ->> 'cbm')::numeric, (v_fill ->> 'kg')::numeric,
    co.incoterm, s.port_of_loading, co.dest_port, s.currency, s.deposit_pct)
  returning id into v_pi;

  insert into commerce.pi_items (pi_id, line, placement_id, code, name, finish_id, finish_name, fabric_id, fabric_name,
                                 qty, unit_price, amount, unit_cbm, unit_kg, custom, note)
  select v_pi, row_number() over (order by i.created_at), i.placement_id, p.code, d.name,
         i.finish_id, f.name, i.fabric_id, fb.name, i.qty,
         case when not i.custom then pr.price end,
         case when not i.custom then pr.price * i.qty end,
         u.cbm, u.kg, i.custom, i.note
  from commerce.container_items i
  join product.placements p on p.id = i.placement_id
  join product.designs d on d.id = p.design_id
  left join product.finishes f on f.id = i.finish_id
  left join product.finishes fb on fb.id = i.fabric_id
  cross join lateral commerce.unit_load(i.placement_id) u
  cross join lateral (select commerce.unit_price(i.placement_id, i.finish_id, co.price_tier) as price) pr
  where i.container_id = p_container;

  -- Reasons the system cannot issue the PI alone.
  if not s.auto_pi then v_reasons := array_append(v_reasons, 'manual_review_setting'); end if;
  if exists (select 1 from commerce.pi_items where pi_id = v_pi and custom) then v_reasons := array_append(v_reasons, 'custom_item'); end if;
  if exists (select 1 from commerce.pi_items where pi_id = v_pi and not custom and unit_price is null) then v_reasons := array_append(v_reasons, 'missing_price'); end if;
  if exists (select 1 from commerce.pi_items where pi_id = v_pi and unit_cbm is null) then v_reasons := array_append(v_reasons, 'missing_packing'); end if;
  if exists (select 1 from commerce.pi_items x left join commerce.item_trade t on t.placement_id = x.placement_id
             where x.pi_id = v_pi group by x.placement_id, t.moq having sum(x.qty) < coalesce(t.moq, 1))
    then v_reasons := array_append(v_reasons, 'below_moq'); end if;
  if (v_fill ->> 'lcl')::boolean then v_reasons := array_append(v_reasons, 'lcl'); end if;
  if co.incoterm <> 'FOB' then v_reasons := array_append(v_reasons, 'freight_needed'); end if;

  select sum(amount) into v_sub from commerce.pi_items where pi_id = v_pi;
  select max(t.lead_time_days) into v_lead from commerce.pi_items x join commerce.item_trade t on t.placement_id = x.placement_id where x.pi_id = v_pi;

  update commerce.proforma_invoices set
    review_reasons = v_reasons, subtotal = v_sub, total = v_sub + freight,
    deposit_amount = round((v_sub + freight) * deposit_pct / 100, 2),
    lead_time_days = v_lead,
    status = case when cardinality(v_reasons) = 0 then 'issued' else 'pending_review' end,
    issued_at = case when cardinality(v_reasons) = 0 then now() end,
    valid_until = case when cardinality(v_reasons) = 0 then current_date + s.pi_valid_days end
  where id = v_pi;

  perform commerce.log(c.company_id, 'pi', v_pi,
    case when cardinality(v_reasons) = 0 then 'issued_auto' else 'needs_review' end,
    jsonb_build_object('reasons', v_reasons, 'total', v_sub + 0),
    case when cardinality(v_reasons) = 0 then 'both' else 'staff' end);
  return v_pi;
end $$;

create function commerce.pi_json(p_pi uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(pi) - 'issued_by' - 'accepted_by'
    || jsonb_build_object('items', (select jsonb_agg(to_jsonb(x) - 'pi_id' order by x.line) from commerce.pi_items x where x.pi_id = pi.id),
                          'order_id', (select id from commerce.orders o where o.pi_id = pi.id))
  from commerce.proforma_invoices pi where pi.id = p_pi;
$$;

create function commerce.order_json(p_order uuid, p_for_buyer boolean default true)
returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(o) || jsonb_build_object(
    'pi_number', (select number from commerce.proforma_invoices where id = o.pi_id),
    'items', (select jsonb_agg(to_jsonb(x) - 'order_id' order by x.line) from commerce.order_items x where x.order_id = o.id),
    'invoices', (select jsonb_agg(to_jsonb(i) order by i.created_at) from commerce.invoices i where i.order_id = o.id),
    'shipments', (select jsonb_agg(to_jsonb(s) || jsonb_build_object('events',
                    (select jsonb_agg(to_jsonb(e) - 'shipment_id' order by e.at) from commerce.shipment_events e where e.shipment_id = s.id))
                  order by s.created_at) from commerce.shipments s where s.order_id = o.id),
    'documents', (select jsonb_agg(to_jsonb(d) order by d.created_at) from commerce.documents d
                  where d.order_id = o.id and (d.visible_to_buyer or not p_for_buyer)))
  from commerce.orders o where o.id = p_order;
$$;

-- ===== Buyer functions ======================================================================================

-- 1. Register: no team approval. The caller (signed in with Supabase Auth, magic link) creates the company
--    and becomes its owner. If someone invited this email, they join that company instead.
create function public.ts_buyer_register(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_email text; v_inv commerce.invites; v_company uuid; v_contact uuid;
begin
  if auth.uid() is null then raise exception 'not_signed_in' using errcode = '28000'; end if;
  if exists (select 1 from commerce.company_users where user_id = auth.uid()) then
    raise exception 'already_registered' using errcode = '23505';
  end if;
  select email into v_email from auth.users where id = auth.uid();

  select * into v_inv from commerce.invites where lower(email) = lower(v_email);
  if found then
    insert into commerce.company_users (user_id, company_id, role, full_name)
    values (auth.uid(), v_inv.company_id, v_inv.role, nullif(trim(p ->> 'full_name'), ''));
    delete from commerce.invites where company_id = v_inv.company_id and lower(email) = lower(v_email);
    perform commerce.log(v_inv.company_id, 'company', v_inv.company_id, 'member_joined', jsonb_build_object('email', v_email), null);
    return public.ts_buyer_me();
  end if;

  if coalesce(trim(p ->> 'company'), '') = '' or coalesce(trim(p ->> 'country'), '') = '' then
    raise exception 'company_and_country_required' using errcode = '22023';
  end if;

  -- Tie the account to the visitor tracker contact with the same email, so visit history carries over.
  begin
    execute 'select id from talastudio_visitor_tracker.contacts where lower(email) = lower($1) limit 1' into v_contact using v_email;
  exception when undefined_table or invalid_schema_name then v_contact := null;
  end;

  insert into commerce.companies (name, country, business_type, website, vat_no, address, dest_port, price_tier, incoterm, tracker_contact_id)
  values (left(trim(p ->> 'company'), 200), left(trim(p ->> 'country'), 80), nullif(p ->> 'business_type', ''),
          left(nullif(trim(p ->> 'website'), ''), 300), left(nullif(trim(p ->> 'vat_no'), ''), 60),
          left(nullif(trim(p ->> 'address'), ''), 1000), left(nullif(trim(p ->> 'dest_port'), ''), 120),
          (select default_tier from commerce.settings), (select default_incoterm from commerce.settings), v_contact)
  returning id into v_company;
  insert into commerce.company_users (user_id, company_id, role, full_name)
  values (auth.uid(), v_company, 'owner', nullif(trim(p ->> 'full_name'), ''));

  perform commerce.log(v_company, 'company', v_company, 'registered',
    jsonb_build_object('email', v_email, 'company', p ->> 'company', 'country', p ->> 'country'), 'staff');
  return public.ts_buyer_me();
end $$;

create function public.ts_buyer_me()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users;
begin
  if auth.uid() is null then return jsonb_build_object('signed_in', false); end if;
  select * into m from commerce.company_users where user_id = auth.uid();
  if not found then return jsonb_build_object('signed_in', true, 'registered', false); end if;
  return jsonb_build_object('signed_in', true, 'registered', true, 'role', m.role, 'full_name', m.full_name,
    'company', (select to_jsonb(c) - 'tracker_contact_id' from commerce.companies c where c.id = m.company_id),
    'members', (select jsonb_agg(jsonb_build_object('full_name', u.full_name, 'role', u.role, 'email', au.email))
                from commerce.company_users u join auth.users au on au.id = u.user_id where u.company_id = m.company_id),
    'invites', (select jsonb_agg(jsonb_build_object('email', i.email, 'role', i.role)) from commerce.invites i where i.company_id = m.company_id));
end $$;

create function public.ts_buyer_update_company(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(true);
begin
  if m.role <> 'owner' then raise exception 'owner_only' using errcode = '42501'; end if;
  update commerce.companies set
    name = coalesce(left(nullif(trim(p ->> 'company'), ''), 200), name),
    country = coalesce(left(nullif(trim(p ->> 'country'), ''), 80), country),
    business_type = coalesce(nullif(p ->> 'business_type', ''), business_type),
    website = coalesce(left(nullif(trim(p ->> 'website'), ''), 300), website),
    vat_no = coalesce(left(nullif(trim(p ->> 'vat_no'), ''), 60), vat_no),
    address = coalesce(left(nullif(trim(p ->> 'address'), ''), 1000), address),
    dest_port = coalesce(left(nullif(trim(p ->> 'dest_port'), ''), 120), dest_port),
    updated_at = now()
  where id = m.company_id;
  return public.ts_buyer_me();
end $$;

create function public.ts_buyer_invite(p_email text, p_role text default 'buyer')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(true);
begin
  if m.role <> 'owner' then raise exception 'owner_only' using errcode = '42501'; end if;
  if p_email !~ '^\S+@\S+\.\S+$' then raise exception 'bad_email' using errcode = '22023'; end if;
  insert into commerce.invites (company_id, email, role, invited_by) values (m.company_id, lower(trim(p_email)), p_role, auth.uid())
  on conflict (company_id, email) do update set role = excluded.role;
  perform commerce.log(m.company_id, 'company', m.company_id, 'invited', jsonb_build_object('email', p_email, 'role', p_role), 'buyer');
  return public.ts_buyer_me();
end $$;

-- 2. Trade catalog: published items with packing, MOQ, lead time and this company's prices.
create function public.ts_buyer_catalog()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(false); v_tier text;
begin
  select price_tier into v_tier from commerce.companies where id = m.company_id;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'placement_id', p.id, 'code', p.code, 'name', d.name, 'collection', c.name, 'collection_slug', c.slug,
      'width_mm', d.width_mm, 'depth_mm', d.depth_mm, 'height_mm', d.height_mm,
      'unit_cbm', round(u.cbm, 4), 'unit_kg', u.kg,
      'moq', coalesce(t.moq, 1), 'lead_time_days', t.lead_time_days,
      'price', commerce.unit_price(p.id, null, v_tier),
      'finishes', (select jsonb_agg(jsonb_build_object('id', f.id, 'code', f.code, 'name', f.name, 'kind', f.kind,
                                     'default', pf.is_default, 'price', commerce.unit_price(p.id, f.id, v_tier)) order by pf.slot)
                   from product.placement_finishes pf join product.finishes f on f.id = pf.finish_id
                   where pf.placement_id = p.id and pf.show_on_web)
    ) order by c.sort, p.sort)
    from product.placements p
    join product.designs d on d.id = p.design_id
    join product.collections c on c.id = p.collection_id
    left join commerce.item_trade t on t.placement_id = p.id
    cross join lateral commerce.unit_load(p.id) u
    where p.published and coalesce(t.orderable, true)), '[]'::jsonb);
end $$;

-- 3. Container builder ----------------------------------------------------------------------------------
create function public.ts_container_create(p_name text default null, p_type text default '40HQ')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(true); v uuid;
begin
  insert into commerce.containers (company_id, name, container_type, created_by)
  values (m.company_id, coalesce(left(nullif(trim(p_name), ''), 120),
          'Container ' || (select count(*) + 1 from commerce.containers where company_id = m.company_id)),
          coalesce(p_type, '40HQ'), auth.uid())
  returning id into v;
  return commerce.container_json(v);
end $$;

-- The caller's own draft container, or an error.
create function commerce.own_draft(p_container uuid)
returns commerce.containers language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(true); c commerce.containers;
begin
  select * into c from commerce.containers where id = p_container and company_id = m.company_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if c.status <> 'draft' then raise exception 'container_not_draft' using errcode = '55000'; end if;
  return c;
end $$;

create function public.ts_container_update(p_id uuid, p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c commerce.containers := commerce.own_draft(p_id);
begin
  update commerce.containers set
    name = coalesce(left(nullif(trim(p ->> 'name'), ''), 120), name),
    container_type = coalesce(nullif(p ->> 'type', ''), container_type),
    updated_at = now()
  where id = c.id;
  return commerce.container_json(c.id);
end $$;

-- Set the quantity of one line (item + finish + fabric). qty 0 removes it.
create function public.ts_container_set_item(
  p_container uuid, p_placement uuid, p_qty int,
  p_finish uuid default null, p_fabric uuid default null, p_custom boolean default false, p_note text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c commerce.containers := commerce.own_draft(p_container);
begin
  if p_qty < 0 or p_qty > 100000 then raise exception 'bad_qty' using errcode = '22023'; end if;
  if not exists (select 1 from product.placements p left join commerce.item_trade t on t.placement_id = p.id
                 where p.id = p_placement and p.published and coalesce(t.orderable, true)) then
    raise exception 'item_not_orderable' using errcode = '22023';
  end if;
  if p_qty = 0 then
    delete from commerce.container_items
    where container_id = c.id and placement_id = p_placement
      and finish_id is not distinct from p_finish and fabric_id is not distinct from p_fabric;
  else
    insert into commerce.container_items (container_id, placement_id, finish_id, fabric_id, qty, custom, note)
    values (c.id, p_placement, p_finish, p_fabric, p_qty, coalesce(p_custom, false), left(p_note, 1000))
    on conflict on constraint container_items_line do update
      set qty = excluded.qty, custom = excluded.custom, note = coalesce(excluded.note, commerce.container_items.note);
  end if;
  update commerce.containers set updated_at = now() where id = c.id;
  return commerce.container_json(c.id);
end $$;

create function public.ts_container_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(false);
begin
  if not exists (select 1 from commerce.containers where id = p_id and company_id = m.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return commerce.container_json(p_id) || jsonb_build_object('pi', (
    select commerce.pi_json(id) from commerce.proforma_invoices where container_id = p_id order by created_at desc limit 1));
end $$;

create function public.ts_container_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(false);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'type', c.container_type,
      'status', c.status, 'updated_at', c.updated_at, 'fill', commerce.fill(c.id),
      'pi', (select jsonb_build_object('id', pi.id, 'number', pi.number, 'status', pi.status, 'total', pi.total)
             from commerce.proforma_invoices pi where pi.container_id = c.id order by pi.created_at desc limit 1))
    order by c.updated_at desc)
    from commerce.containers c where c.company_id = m.company_id and c.status <> 'archived'), '[]'::jsonb);
end $$;

create function public.ts_container_archive(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare c commerce.containers := commerce.own_draft(p_id);
begin
  update commerce.containers set status = 'archived', updated_at = now() where id = c.id;
end $$;

-- 4. Submit: locks the draft and makes the PI straight away (issued, or pending_review with reasons).
create function public.ts_container_submit(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c commerce.containers := commerce.own_draft(p_id); v_pi uuid;
begin
  if not exists (select 1 from commerce.container_items where container_id = c.id) then
    raise exception 'container_empty' using errcode = '22023';
  end if;
  update commerce.containers set status = 'submitted', submitted_at = now(), updated_at = now() where id = c.id;
  v_pi := commerce.build_pi(c.id);
  return commerce.pi_json(v_pi);
end $$;

-- 5. Proforma invoice -------------------------------------------------------------------------------------
create function commerce.own_pi(p_pi uuid, p_write boolean)
returns commerce.proforma_invoices language plpgsql security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(p_write); pi commerce.proforma_invoices;
begin
  select * into pi from commerce.proforma_invoices where id = p_pi and company_id = m.company_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  -- An issued PI past its date expires the first time anyone looks at it.
  if pi.status = 'issued' and pi.valid_until < current_date then
    update commerce.proforma_invoices set status = 'expired' where id = pi.id;
    pi.status := 'expired';
  end if;
  return pi;
end $$;

create function public.ts_pi_get(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pi commerce.proforma_invoices := commerce.own_pi(p_id, false);
begin
  return commerce.pi_json(pi.id);
end $$;

-- Buyer accepts the PI: order + deposit invoice.
create function public.ts_pi_accept(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pi commerce.proforma_invoices := commerce.own_pi(p_id, true); s commerce.settings; v_order uuid;
begin
  if pi.status <> 'issued' then raise exception 'pi_not_issued:%', pi.status using errcode = '55000'; end if;
  select * into s from commerce.settings;

  update commerce.proforma_invoices set status = 'accepted', accepted_at = now(), accepted_by = auth.uid() where id = pi.id;
  insert into commerce.orders (number, pi_id, company_id,
    target_ship_date)
  values (commerce.next_number('TS'), pi.id, pi.company_id,
    case when pi.lead_time_days is not null then current_date + pi.lead_time_days end)
  returning id into v_order;
  insert into commerce.order_items (order_id, line, placement_id, code, name, finish_name, fabric_name, qty, unit_price)
  select v_order, line, placement_id, code, name, finish_name, fabric_name, qty, unit_price from commerce.pi_items where pi_id = pi.id;
  insert into commerce.invoices (number, order_id, kind, amount, currency, due_date)
  values (commerce.next_number('INV'), v_order, 'deposit', pi.deposit_amount, pi.currency, current_date + s.deposit_due_days);

  perform commerce.log(pi.company_id, 'order', v_order, 'created_from_pi', jsonb_build_object('pi', pi.number, 'total', pi.total), 'both');
  return commerce.order_json(v_order);
end $$;

-- Buyer wants changes before accepting: PI cancelled, container back to draft.
create function public.ts_pi_revise(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pi commerce.proforma_invoices := commerce.own_pi(p_id, true);
begin
  if pi.status not in ('issued', 'pending_review', 'expired') then raise exception 'pi_locked:%', pi.status using errcode = '55000'; end if;
  update commerce.proforma_invoices set status = 'cancelled' where id = pi.id;
  update commerce.containers set status = 'draft', submitted_at = null, updated_at = now() where id = pi.container_id;
  perform commerce.log(pi.company_id, 'pi', pi.id, 'revised_by_buyer', null, 'staff');
  return commerce.container_json(pi.container_id);
end $$;

-- 6. Orders (buyer dashboard) ------------------------------------------------------------------------------
create function public.ts_order_list()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(false);
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'number', o.number, 'stage', o.stage,
      'created_at', o.created_at, 'target_ship_date', o.target_ship_date,
      'total', (select total from commerce.proforma_invoices where id = o.pi_id),
      'unpaid', (select sum(amount - paid_amount) from commerce.invoices where order_id = o.id and status in ('unpaid', 'partially_paid')),
      'eta', (select max(eta) from commerce.shipments where order_id = o.id))
    order by o.created_at desc)
    from commerce.orders o where o.company_id = m.company_id), '[]'::jsonb);
end $$;

create function public.ts_order_get(p_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(false);
begin
  if not exists (select 1 from commerce.orders where id = p_id and company_id = m.company_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return commerce.order_json(p_id, true);
end $$;

-- Reorder: the order's lines become a new draft container (prices recalculated on submit).
create function public.ts_order_reorder(p_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m commerce.company_users := commerce.member(true); o commerce.orders; pi commerce.proforma_invoices; v uuid;
begin
  select * into o from commerce.orders where id = p_id and company_id = m.company_id;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  select * into pi from commerce.proforma_invoices where id = o.pi_id;
  insert into commerce.containers (company_id, name, container_type, reorder_of, created_by)
  values (m.company_id, 'Reorder ' || o.number, pi.container_type, o.id, auth.uid()) returning id into v;
  insert into commerce.container_items (container_id, placement_id, finish_id, fabric_id, qty, custom, note)
  select v, x.placement_id, x.finish_id, x.fabric_id, sum(x.qty), bool_or(x.custom), null
  from commerce.pi_items x
  join product.placements p on p.id = x.placement_id and p.published
  where x.pi_id = pi.id group by x.placement_id, x.finish_id, x.fabric_id;
  return commerce.container_json(v);
end $$;

-- ===== Grants ===============================================================================================
-- Internal helpers: nobody calls them directly.
revoke all on all functions in schema commerce from public, anon, authenticated;

do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'ts\_buyer\_%' or p.proname like 'ts\_container\_%'
                 or p.proname like 'ts\_pi\_%' or p.proname like 'ts\_order\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
