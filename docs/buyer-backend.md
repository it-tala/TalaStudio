# Buyer portal backend (website v2)

Branch `feat/buyer-backend`. Database only: schema `commerce` in Supabase project **Talastudio**
(`sobinutyzhldustwwmmw`). No pages yet; the front end calls the `public.ts_*` functions with supabase-js `rpc()`.

Status: written and tested on a local Postgres (`supabase/commerce/test/run.sh`, 40 checks).
**Not applied to Supabase yet.**

## Flow (revised 15 Dec 2026)

Changes from the 10 Dec plan:

1. **No account approval.** A buyer signs in (Supabase Auth magic link), registers the company and can build a
   container and see prices immediately. Staff can only suspend a company afterwards (`ts_staff_company_set`).
2. **Quote request and PI merged.** Submitting a container makes the Proforma Invoice right away from the price list.
   The team only steps in when the system cannot price it alone. `review_reasons` then says why:

   | Reason | When |
   |---|---|
   | `missing_price` | an item has no price for the company's tier |
   | `missing_packing` | an item has no cartons / CBM |
   | `custom_item` | the buyer flagged a line as custom |
   | `below_moq` | quantity under the item's MOQ |
   | `lcl` | container type LCL |
   | `freight_needed` | company Incoterm is not FOB |
   | `manual_review_setting` | `settings.auto_pi` is off (every PI is then reviewed) |

```
Buyer                                   System / team
register (active at once)
build container (live m3 / kg fill)
submit  ─────────────────────────────►  PI issued automatically
                                        (or pending_review → staff prices it → issued)
accept PI  ──────────────────────────►  order + deposit invoice
pay deposit (wire now, gateway later) ► staff records payment → order confirmed
                                        in_production → inspection (QC per line)
                                        ready_to_load → balance invoice
pay balance  ────────────────────────►  loaded (blocked until paid, unless note says "against B/L")
track shipment, documents  ◄──────────  shipment + events (loaded, departed, eta_changed, arrived)
reorder → new draft container
```

The buyer can also `ts_pi_revise` (PI cancelled, container back to draft) before accepting.

## Functions

Buyer (signed in; `finance` members can read but not change):

| Function | Does |
|---|---|
| `ts_buyer_register(jsonb)` | company, country, business_type, website, vat_no, address, dest_port, full_name. Joins an inviting company instead when the email was invited. Links the visitor-tracker contact with the same email. |
| `ts_buyer_me()`, `ts_buyer_update_company(jsonb)`, `ts_buyer_invite(email, role)` | account |
| `ts_buyer_catalog()` | published items with CBM, kg, MOQ, lead time, price per finish |
| `ts_container_create/update/get/list/archive` | drafts |
| `ts_container_set_item(container, placement, qty, finish, fabric, custom, note)` | qty 0 removes the line; returns the container with `fill` |
| `ts_container_submit(id)` | returns the PI |
| `ts_pi_get`, `ts_pi_accept`, `ts_pi_revise` | PI |
| `ts_order_list`, `ts_order_get`, `ts_order_reorder` | dashboard: stage, items, invoices, shipments + events, documents |

`fill` (in every container result): `cbm`, `kg`, `containers`, `last_fill_pct`, `last_free_cbm`,
`band` (`room` < 80 %, `efficient` 80–98 %, `full` > 98 %), `items_missing_packing`; each item also has `more_fit`
(how many more of it fit in the last container).

Staff (user in `commerce.staff`, roles admin / sales / finance / logistics):
`ts_staff_inbox`, `ts_staff_pi_get/update/issue/return`, `ts_staff_payment_record`, `ts_staff_order_stage`,
`ts_staff_order_item`, `ts_staff_shipment_save`, `ts_staff_shipment_event`, `ts_staff_document_add`,
`ts_staff_companies`, `ts_staff_company_set`, `ts_staff_settings`, `ts_staff_trade_upsert` (cartons, MOQ, lead time,
prices by STANDARD CODE, many items at once).

Payment gateway webhook (phase 2) calls `commerce.record_payment(...)` with the service role; a repeated
reference is ignored.

`commerce.activity` is the log and notification outbox: rows with `notify` set and `notified_at` null are waiting
for a mail worker (not built yet).

## Settings (open business decisions, changeable without a migration)

`commerce.settings`: `auto_pi` (true), `deposit_pct` (30), `deposit_due_days` (7), `balance_due_days` (7),
`pi_valid_days` (14), `default_incoterm` (FOB), `port_of_loading` (Semarang), `default_tier` (standard).
Container capacities in `commerce.container_types` (20GP 28 m³, 40GP 58 m³, 40HQ 68 m³ usable) are placeholders
until logistics confirms them.

## Before it can go live

1. Packing (cartons) and FOB prices for the published items: `ts_staff_trade_upsert` or a sync from the line sheet.
   Supabase has none of this today.
2. Apply `001`–`003` to Supabase (`apply_migration`, names `commerce_001_schema`, `commerce_002_buyer_api`,
   `commerce_003_staff_api`). Do not expose `commerce` in the Data API.
3. Add staff: `insert into commerce.staff (user_id, name, role) select id, '<name>', 'sales' from auth.users where email = '...';`
4. Turn on Turnstile/CAPTCHA for Supabase Auth sign-up, since registration is now open.
5. Front end: register page, trade catalog, container builder, PI page, buyer dashboard (replacing the `/buyer-dashboard` demo).

## Test

    PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres bash supabase/commerce/test/run.sh

Needs Postgres 15+. `test/00_stub.sql` fakes the parts of Supabase used (auth, roles, `product.*`) with a few real
Doheny rows; never apply it to Supabase.
