-- LOCAL TEST ONLY: the whole buyer flow, run as the `authenticated` role with different signed-in users.
-- Run: see supabase/commerce/test/run.sh. Every check raises (and stops the run) if it fails.
\set ON_ERROR_STOP 1
create schema if not exists test;
create or replace function test.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), false); end $$;
create or replace function test.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm ~ p_pattern then raise notice 'ok (refused: %)', sqlerrm; return; end if;
    raise exception 'wrong error for %: % (wanted %)', p_sql, sqlerrm, p_pattern;
  end;
  raise exception 'expected error % from: %', p_pattern, p_sql;
end $$;
create or replace function test.ok(p boolean, p_what text) returns void language plpgsql as $$
begin if p is not true then raise exception 'FAILED: %', p_what; end if; raise notice 'ok: %', p_what; end $$;
grant usage on schema test to authenticated, anon; grant execute on all functions in schema test to authenticated, anon;

insert into commerce.staff (user_id, name, role) values ('00000000-0000-0000-0000-00000000000c', 'Test Staff', 'admin');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated;

set role authenticated;

-- 1. Not registered yet / anonymous ----------------------------------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000a');
select test.expect_error('select public.ts_buyer_catalog()', 'not_registered');
select test.ok((public.ts_buyer_me() ->> 'registered')::boolean = false, 'me before register');

-- 2. Register: active straight away, no approval; tracker contact linked by email --------------------------
select test.ok(public.ts_buyer_register('{"company":"Acme Home","country":"US","business_type":"retailer","dest_port":"Savannah","full_name":"Pat"}')
  #>> '{company,status}' = 'active', 'register -> active immediately');
reset role;
select test.ok((select tracker_contact_id is not null from commerce.companies where name = 'Acme Home'), 'tracker contact linked');
set role authenticated;
select test.expect_error($$select public.ts_buyer_register('{"company":"Again","country":"US"}')$$, 'already_registered');

-- 3. Staff loads trade data (packing + prices). DH-205 gets packing but no price. --------------------------
select test.as_user('00000000-0000-0000-0000-00000000000c');
select test.ok(public.ts_staff_trade_upsert('[
  {"code":"DH-104","moq":10,"lead_time_days":75,"cartons":[{"l":1460,"w":620,"h":760,"kg":68}],
   "prices":[{"fob_usd":400},{"fob_usd":420,"finish":"SO"}]},
  {"code":"DH-211","moq":5,"lead_time_days":60,"cartons":[{"l":1310,"w":460,"h":860,"kg":38}],"prices":[{"fob_usd":260}]},
  {"code":"DH-205","cartons":[{"l":960,"w":860,"h":960,"kg":30}]},
  {"code":"XX-999"}]') -> 'unknown_codes' = '["XX-999"]', 'trade upsert, unknown code reported');

-- buyers cannot call staff functions
select test.as_user('00000000-0000-0000-0000-00000000000a');
select test.expect_error($$select public.ts_staff_inbox()$$, 'staff_only');

-- 4. Catalog shows CBM and this company's prices ----------------------------------------------------------
select test.ok((select (x ->> 'price')::numeric = 400 and (x ->> 'unit_cbm')::numeric = 0.6880
  from jsonb_array_elements(public.ts_buyer_catalog()) x where x ->> 'code' = 'DH-104'), 'catalog DH-104: price 400, 0.688 m3');
select test.ok((select (f ->> 'price')::numeric = 420 from jsonb_array_elements(public.ts_buyer_catalog()) x,
  jsonb_array_elements(x -> 'finishes') f where x ->> 'code' = 'DH-104' and f ->> 'code' = 'SO'), 'finish price SO = 420');

-- 5. Container builder ------------------------------------------------------------------------------------
insert into ids select 'c1', (public.ts_container_create('Spring order', '40HQ') ->> 'id')::uuid;
select public.ts_container_set_item((select v from ids where k = 'c1'), 'e39effb5-cc84-4972-b552-179922e0a1af', 60, '7bdba1a8-3a51-4311-b7b3-dc881bbd116a');
select test.ok((public.ts_container_set_item((select v from ids where k = 'c1'), '01e1a42d-5f63-4895-93f3-5ec6a28d0418', 30) -> 'fill' ->> 'containers')::int = 1,
  '60 dressers + 30 consoles = 1 x 40HQ');
\echo fill after 2 lines:
select jsonb_pretty(public.ts_container_get((select v from ids where k = 'c1')) -> 'fill');
-- the same line again sets the qty (not a second line)
select test.ok(jsonb_array_length(public.ts_container_set_item((select v from ids where k = 'c1'), '01e1a42d-5f63-4895-93f3-5ec6a28d0418', 40) -> 'items') = 2, 'qty update keeps 2 lines');
-- overfill check: 100 dressers = 68.8 m3 -> 2 containers
select test.ok((public.ts_container_set_item((select v from ids where k = 'c1'), 'e39effb5-cc84-4972-b552-179922e0a1af', 100, '7bdba1a8-3a51-4311-b7b3-dc881bbd116a') -> 'fill' ->> 'containers')::int = 2,
  'over 68 m3 -> 2 containers');
select public.ts_container_set_item((select v from ids where k = 'c1'), 'e39effb5-cc84-4972-b552-179922e0a1af', 60, '7bdba1a8-3a51-4311-b7b3-dc881bbd116a');

-- 6. Submit -> PI issued by the system right away -------------------------------------------------------
insert into ids select 'pi1', (public.ts_container_submit((select v from ids where k = 'c1')) ->> 'id')::uuid;
select test.ok(public.ts_pi_get((select v from ids where k = 'pi1')) ->> 'status' = 'issued', 'PI issued automatically');
select test.ok((public.ts_pi_get((select v from ids where k = 'pi1')) ->> 'total')::numeric = 60*420 + 40*260, 'PI total 35,600');
select test.ok((public.ts_pi_get((select v from ids where k = 'pi1')) ->> 'deposit_amount')::numeric = 10680, 'deposit 30% = 10,680');
select test.expect_error($$select public.ts_container_set_item((select v from ids where k = 'c1'), '01e1a42d-5f63-4895-93f3-5ec6a28d0418', 1)$$, 'container_not_draft');
\echo PI:
select public.ts_pi_get((select v from ids where k = 'pi1')) - 'items' as pi;

-- 7. Another company cannot see it ---------------------------------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000d');
select public.ts_buyer_register('{"company":"Other Co","country":"UK"}');
select test.expect_error($$select public.ts_pi_get((select v from ids where k = 'pi1'))$$, 'not_found');
select test.expect_error($$select public.ts_container_get((select v from ids where k = 'c1'))$$, 'not_found');
select test.ok(jsonb_array_length(public.ts_container_list()) = 0, 'other company sees no containers');

-- 8. Invite a finance colleague: can read, cannot accept ----------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000a');
select public.ts_buyer_invite('colleague@test.example', 'finance');
select test.as_user('00000000-0000-0000-0000-00000000000b');
select test.ok(public.ts_buyer_register('{"full_name":"Fin"}') ->> 'role' = 'finance', 'invited colleague joins as finance');
select test.ok(public.ts_pi_get((select v from ids where k = 'pi1')) ->> 'number' like 'PI-%', 'finance can read PI');
select test.expect_error($$select public.ts_pi_accept((select v from ids where k = 'pi1'))$$, 'read_only_role');

-- 9. Buyer accepts -> order + deposit invoice --------------------------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000a');
insert into ids select 'o1', (public.ts_pi_accept((select v from ids where k = 'pi1')) ->> 'id')::uuid;
select test.ok(public.ts_order_get((select v from ids where k = 'o1')) ->> 'stage' = 'awaiting_deposit', 'order awaiting deposit');
reset role; insert into ids select 'inv_dep', id from commerce.invoices where kind = 'deposit'; set role authenticated;
select test.expect_error($$select public.ts_pi_accept((select v from ids where k = 'pi1'))$$, 'pi_not_issued');

-- 10. Staff: deposit paid -> confirmed; production; QC; balance invoice; loading; shipping --------------
select test.as_user('00000000-0000-0000-0000-00000000000c');
select test.expect_error($$select public.ts_staff_order_stage((select v from ids where k = 'o1'), 'in_production')$$, 'deposit_not_paid');
select public.ts_staff_payment_record((select v from ids where k = 'inv_dep'), 10680, 'WIRE-001');
select test.ok(public.ts_staff_payment_record((select v from ids where k = 'inv_dep'), 10680, 'WIRE-001') ->> 'duplicate' = 'true', 'same wire reference twice = one payment');
reset role; select test.ok((select stage = 'confirmed' from commerce.orders), 'deposit paid -> confirmed'); set role authenticated;
select public.ts_staff_order_stage((select v from ids where k = 'o1'), 'in_production');
select public.ts_staff_order_item((select v from ids where k = 'o1'), 1, 'qc_passed', 'Photos in QC report');
select public.ts_staff_order_stage((select v from ids where k = 'o1'), 'inspection');
select test.ok((select (i ->> 'amount')::numeric = 24920 from jsonb_array_elements(
  public.ts_staff_order_stage((select v from ids where k = 'o1'), 'ready_to_load') -> 'invoices') i where i ->> 'kind' = 'balance'),
  'ready_to_load -> balance invoice 24,920');
select test.expect_error($$select public.ts_staff_order_stage((select v from ids where k = 'o1'), 'loaded')$$, 'balance_not_paid');
reset role; insert into ids select 'inv_bal', id from commerce.invoices where kind = 'balance'; set role authenticated;
select public.ts_staff_payment_record((select v from ids where k = 'inv_bal'), 24920, 'WIRE-002');
insert into ids select 'sh1', (public.ts_staff_shipment_save((select v from ids where k = 'o1'),
  '{"container_no":"MSKU1234567","bl_no":"BL-TEST-1","shipping_line":"Maersk","pod":"Savannah","etd":"2027-03-01","eta":"2027-04-05"}') #>> '{shipments,0,id}')::uuid;
select public.ts_staff_shipment_event((select v from ids where k = 'sh1'), 'loaded', now(), 'Semarang');
select public.ts_staff_shipment_event((select v from ids where k = 'sh1'), 'departed', now(), 'Semarang');
select public.ts_staff_shipment_event((select v from ids where k = 'sh1'), 'eta_changed', now(), null, 'Port congestion', '2027-04-09');
select public.ts_staff_document_add((select v from ids where k = 'o1'), 'bl', 'orders/TS-test/bl.pdf', 'Bill of lading');
select public.ts_staff_document_add((select v from ids where k = 'o1'), 'other', 'orders/TS-test/internal.pdf', 'Internal costing', false);

-- 11. Buyer dashboard sees it; hidden docs stay hidden --------------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000a');
select test.ok(public.ts_order_get((select v from ids where k = 'o1')) ->> 'stage' = 'shipped', 'buyer sees stage shipped');
select test.ok(public.ts_order_get((select v from ids where k = 'o1')) #>> '{shipments,0,eta}' = '2027-04-09', 'buyer sees moved ETA');
select test.ok(jsonb_array_length(public.ts_order_get((select v from ids where k = 'o1')) -> 'documents') = 1, 'internal document hidden from buyer');
\echo order list:
select public.ts_order_list();

-- 12. Reorder -> new draft with the same lines ----------------------------------------------------------
select test.ok(jsonb_array_length(public.ts_order_reorder((select v from ids where k = 'o1')) -> 'items') = 2, 'reorder copies 2 lines');

-- 13. A container the system cannot price alone -> team review ---------------------------------------
insert into ids select 'c2', (public.ts_container_create('Chairs') ->> 'id')::uuid;
select public.ts_container_set_item((select v from ids where k = 'c2'), '80f4844d-bbe4-4dd5-be12-139623352dab', 20);
select public.ts_container_set_item((select v from ids where k = 'c2'), '01e1a42d-5f63-4895-93f3-5ec6a28d0418', 2, null, null, true, 'Longer: 1500 mm');
insert into ids select 'pi2', (public.ts_container_submit((select v from ids where k = 'c2')) ->> 'id')::uuid;
select test.ok(public.ts_pi_get((select v from ids where k = 'pi2')) -> 'review_reasons' = '["custom_item","missing_price","below_moq"]', 'review reasons: custom, no price, below MOQ');
select test.expect_error($$select public.ts_pi_accept((select v from ids where k = 'pi2'))$$, 'pi_not_issued');
select test.as_user('00000000-0000-0000-0000-00000000000c');
select test.expect_error($$select public.ts_staff_pi_issue((select v from ids where k = 'pi2'))$$, 'lines_without_price');
select public.ts_staff_pi_update((select v from ids where k = 'pi2'), '{"lines":[{"line":1,"unit_price":310},{"line":2,"unit_price":340}],"lead_time_days":90,"note":"Custom console 1500 mm"}');
select test.ok(public.ts_staff_pi_issue((select v from ids where k = 'pi2')) ->> 'status' = 'issued', 'staff issues reviewed PI');
select test.ok((select count(*) = 1 from jsonb_array_elements(public.ts_staff_inbox() -> 'pi_issued')), 'inbox lists 1 open PI');
-- buyer wants changes instead: back to draft
select test.as_user('00000000-0000-0000-0000-00000000000a');
select test.ok(public.ts_pi_revise((select v from ids where k = 'pi2')) ->> 'status' = 'draft', 'buyer revise -> draft again');

-- 14. Manual mode switch, suspension, anon ------------------------------------------------------------
select test.as_user('00000000-0000-0000-0000-00000000000c');
select public.ts_staff_settings('{"auto_pi": false}');
select test.as_user('00000000-0000-0000-0000-00000000000a');
select public.ts_container_set_item((select v from ids where k = 'c2'), '01e1a42d-5f63-4895-93f3-5ec6a28d0418', 10, null, null, false);
select public.ts_container_set_item((select v from ids where k = 'c2'), '80f4844d-bbe4-4dd5-be12-139623352dab', 0);
select test.ok(public.ts_container_submit((select v from ids where k = 'c2')) -> 'review_reasons' = '["manual_review_setting"]', 'auto_pi off -> always review');
select test.as_user('00000000-0000-0000-0000-00000000000c');
select public.ts_staff_settings('{"auto_pi": true}');
reset role; select public.ts_staff_company_set((select id from commerce.companies where name = 'Other Co'), '{"status":"suspended"}') is null; set role authenticated;
select test.as_user('00000000-0000-0000-0000-00000000000d');
select test.expect_error($$select public.ts_container_list()$$, 'company_suspended|staff_only');
set role anon;
select test.expect_error($$select public.ts_buyer_me()$$, 'permission denied');
set role authenticated;
select test.expect_error($$select commerce.fill(gen_random_uuid())$$, 'permission denied');
select test.expect_error($$select * from commerce.companies$$, 'permission denied');

reset role;
\echo outbox (what a mail worker would send):
select action, notify, entity from commerce.activity where notify is not null order by id;
\echo ALL TESTS PASSED
