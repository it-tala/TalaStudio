-- TalaStudio website v2: buyer accounts, container builder, proforma invoice, orders, payments, shipments.
-- Own schema `commerce` in the Talastudio Supabase project (sobinutyzhldustwwmmw). Guide: docs/buyer-backend.md
--
-- Flow (revised 15 Dec 2026):
--   buyer registers (no team approval) -> builds a container -> submits
--   -> the system makes the Proforma Invoice (PI) from the price list straight away
--      (the team only reviews when something is missing: no price, no packing, custom item, LCL, not FOB)
--   -> buyer accepts PI -> deposit invoice -> production + QC -> balance invoice -> loading -> shipment tracking
--   -> reorder makes a new draft container.
--
-- Like the visitor tracker, the schema is not exposed in the Data API and has no RLS policies:
-- the website and the staff dashboard reach it only through the public.ts_* functions (002, 003),
-- which check who is signed in.

create schema if not exists commerce;
comment on schema commerce is 'TalaStudio buyer portal: companies, containers, proforma invoices, orders, payments, shipments.';
revoke all on schema commerce from public, anon, authenticated;

-- 0. Settings (one row). Business decisions still open live here, so they change without a migration. ------
create table commerce.settings (
  id boolean primary key default true check (id),
  auto_pi boolean not null default true,          -- false: every submitted container waits for team review
  deposit_pct numeric(5,2) not null default 30,   -- OPEN DECISION: 30 or 50
  deposit_due_days int not null default 7,
  balance_due_days int not null default 7,
  pi_valid_days int not null default 14,
  default_incoterm text not null default 'FOB',   -- OPEN DECISION: FOB only, or CIF/DDP too
  port_of_loading text not null default 'Semarang (Tanjung Emas)',
  default_tier text not null default 'standard',
  currency text not null default 'USD',
  updated_at timestamptz not null default now()
);
insert into commerce.settings default values;

-- 1. Reference: container types, price tiers ---------------------------------------------------------------
create table commerce.container_types (
  code text primary key,
  name text not null,
  usable_cbm numeric(6,2),                         -- null = LCL (no fixed box)
  max_kg numeric(8,0),
  sort smallint not null default 0
);
-- Usable (not internal) volume for cartoned furniture; edit when logistics gives real numbers.
insert into commerce.container_types (code, name, usable_cbm, max_kg, sort) values
  ('20GP', '20 ft standard', 28, 21600, 1),
  ('40GP', '40 ft standard', 58, 26500, 2),
  ('40HQ', '40 ft high cube', 68, 26500, 3),
  ('LCL',  'Less than container load', null, null, 4);

create table commerce.price_tiers (
  code text primary key,
  name text not null,
  note text
);
insert into commerce.price_tiers (code, name) values ('standard', 'Standard trade');

-- 2. Trade data per item: packing (cartons), MOQ, lead time, prices ----------------------------------------
-- Keyed to product.placements (one item in one collection, with its STANDARD CODE).
create table commerce.item_trade (
  placement_id uuid primary key references product.placements (id) on delete cascade,
  orderable boolean not null default true,
  cbm_override numeric(8,4),                       -- use instead of the carton sum (e.g. nested/knock-down)
  moq int not null default 1 check (moq >= 1),
  lead_time_days int,
  stackable boolean not null default true,
  note text,
  updated_at timestamptz not null default now()
);

create table commerce.cartons (
  placement_id uuid not null references product.placements (id) on delete cascade,
  carton_no smallint not null default 1,
  length_mm int not null check (length_mm > 0),
  width_mm int not null check (width_mm > 0),
  height_mm int not null check (height_mm > 0),
  gross_kg numeric(8,2) check (gross_kg >= 0),
  primary key (placement_id, carton_no)
);

create table commerce.prices (
  id uuid primary key default gen_random_uuid(),
  placement_id uuid not null references product.placements (id) on delete cascade,
  finish_id uuid references product.finishes (id),  -- null = same price for every finish
  tier text not null references commerce.price_tiers (code) default 'standard',
  fob_usd numeric(12,2) not null check (fob_usd >= 0),
  valid_from date not null default current_date,
  valid_to date,
  created_at timestamptz not null default now()
);
create index prices_lookup_idx on commerce.prices (placement_id, tier, finish_id, valid_from desc);

-- 3. Buyers ------------------------------------------------------------------------------------------------
create table commerce.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 200),
  country text not null,
  business_type text check (business_type in ('retailer', 'importer', 'distributor', 'buying_group', 'hospitality', 'designer', 'other')),
  website text,
  vat_no text,
  address text,
  dest_port text,
  price_tier text not null references commerce.price_tiers (code) default 'standard',
  incoterm text not null default 'FOB',
  -- No approval step: a company is active as soon as it registers. Staff can suspend afterwards.
  status text not null default 'active' check (status in ('active', 'suspended')),
  tracker_contact_id uuid,                         -- talastudio_visitor_tracker.contacts, matched by email
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table commerce.company_users (
  user_id uuid primary key references auth.users (id) on delete cascade,   -- one company per login
  company_id uuid not null references commerce.companies (id) on delete cascade,
  role text not null default 'buyer' check (role in ('owner', 'buyer', 'finance')),
  full_name text,
  created_at timestamptz not null default now()
);
create index company_users_company_idx on commerce.company_users (company_id);

create table commerce.invites (
  company_id uuid not null references commerce.companies (id) on delete cascade,
  email text not null,
  role text not null default 'buyer' check (role in ('owner', 'buyer', 'finance')),
  invited_by uuid,
  created_at timestamptz not null default now(),
  primary key (company_id, email)
);
create unique index invites_email_key on commerce.invites (lower(email));

-- Team members who run quotes, payments, production stages and shipments.
create table commerce.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  role text not null default 'sales' check (role in ('admin', 'sales', 'finance', 'logistics'))
);

-- 4. Container builder -------------------------------------------------------------------------------------
create table commerce.containers (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references commerce.companies (id) on delete cascade,
  name text not null default 'Container',
  container_type text not null references commerce.container_types (code) default '40HQ',
  status text not null default 'draft' check (status in ('draft', 'submitted', 'archived')),
  reorder_of uuid,                                  -- the order it was copied from
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submitted_at timestamptz
);
create index containers_company_idx on commerce.containers (company_id, status, updated_at desc);

create table commerce.container_items (
  id uuid primary key default gen_random_uuid(),
  container_id uuid not null references commerce.containers (id) on delete cascade,
  placement_id uuid not null references product.placements (id),
  finish_id uuid references product.finishes (id),     -- wood/metal
  fabric_id uuid references product.finishes (id),     -- upholstered items
  qty int not null check (qty > 0),
  custom boolean not null default false,                -- custom request: always sent to team review
  note text check (char_length(note) <= 1000),
  created_at timestamptz not null default now(),
  constraint container_items_line unique nulls not distinct (container_id, placement_id, finish_id, fabric_id)
);

-- 5. Proforma invoice (made by the system on submit; replaces quote request + manual PI) ------------------
create table commerce.counters (
  prefix text not null,
  year int not null,
  last int not null default 0,
  primary key (prefix, year)
);

create table commerce.proforma_invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,                     -- PI-2026-0001
  container_id uuid not null references commerce.containers (id),
  company_id uuid not null references commerce.companies (id),
  status text not null check (status in ('pending_review', 'issued', 'accepted', 'expired', 'cancelled')),
  review_reasons text[] not null default '{}',     -- why the system could not issue it alone
  container_type text not null,
  container_count int,
  total_cbm numeric(10,3),
  total_kg numeric(10,1),
  incoterm text not null,
  port_of_loading text not null,
  dest_port text,
  currency text not null,
  subtotal numeric(14,2),
  freight numeric(14,2) not null default 0,
  total numeric(14,2),
  deposit_pct numeric(5,2) not null,
  deposit_amount numeric(14,2),
  lead_time_days int,
  valid_until date,
  note text,                                       -- shown to the buyer
  created_at timestamptz not null default now(),
  issued_at timestamptz,
  issued_by uuid,                                  -- null = issued by the system
  accepted_at timestamptz,
  accepted_by uuid
);
create index pi_company_idx on commerce.proforma_invoices (company_id, created_at desc);
create unique index pi_one_open_per_container on commerce.proforma_invoices (container_id)
  where status in ('pending_review', 'issued', 'accepted');

create table commerce.pi_items (
  pi_id uuid not null references commerce.proforma_invoices (id) on delete cascade,
  line smallint not null,
  placement_id uuid not null,
  code text,
  name text,
  finish_id uuid,
  finish_name text,
  fabric_id uuid,
  fabric_name text,
  qty int not null,
  unit_price numeric(12,2),                        -- null until the team prices it
  amount numeric(14,2),
  unit_cbm numeric(8,4),
  unit_kg numeric(8,2),
  custom boolean not null default false,
  note text,
  primary key (pi_id, line)
);

-- 6. Orders, invoices, payments ----------------------------------------------------------------------------
create table commerce.orders (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,                     -- TS-2026-0001
  pi_id uuid unique not null references commerce.proforma_invoices (id),
  company_id uuid not null references commerce.companies (id),
  stage text not null default 'awaiting_deposit' check (stage in (
    'awaiting_deposit', 'confirmed', 'in_production', 'inspection', 'ready_to_load', 'loaded', 'shipped', 'arrived', 'closed', 'cancelled')),
  target_ship_date date,
  job_order_ref text,                               -- production.job_orders link, kept loose for now
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index orders_company_idx on commerce.orders (company_id, created_at desc);

create table commerce.order_items (
  order_id uuid not null references commerce.orders (id) on delete cascade,
  line smallint not null,
  placement_id uuid not null,
  code text, name text, finish_name text, fabric_name text,
  qty int not null,
  unit_price numeric(12,2),
  status text not null default 'pending',          -- pending / in_production / qc_passed / qc_failed / packed
  qc_note text,
  jo_item_ref text,                                 -- production.jo_items link
  primary key (order_id, line)
);

create table commerce.invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,                     -- INV-2026-0001
  order_id uuid not null references commerce.orders (id) on delete cascade,
  kind text not null check (kind in ('deposit', 'balance')),
  amount numeric(14,2) not null check (amount >= 0),
  currency text not null,
  paid_amount numeric(14,2) not null default 0,
  status text not null default 'unpaid' check (status in ('unpaid', 'partially_paid', 'paid', 'void')),
  due_date date,
  created_at timestamptz not null default now(),
  unique (order_id, kind)
);

create table commerce.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references commerce.invoices (id),
  method text not null check (method in ('wire', 'gateway')),
  gateway text,                                    -- xendit / midtrans / stripe (phase 2)
  reference text,
  amount numeric(14,2) not null check (amount > 0),
  fee numeric(12,2) not null default 0,
  received_at timestamptz not null default now(),
  confirmed_by uuid,
  raw jsonb,                                       -- gateway webhook body
  unique (method, reference)
);

-- 7. Shipment tracking and documents -----------------------------------------------------------------------
create table commerce.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references commerce.orders (id) on delete cascade,
  container_no text,
  seal_no text,
  bl_no text,
  shipping_line text,
  vessel text,
  voyage text,
  pol text,
  pod text,
  etd date,
  eta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table commerce.shipment_events (
  id uuid primary key default gen_random_uuid(),
  shipment_id uuid not null references commerce.shipments (id) on delete cascade,
  at timestamptz not null,
  kind text not null check (kind in ('gate_in', 'loaded', 'departed', 'transshipment', 'arrived', 'discharged', 'released', 'eta_changed', 'other')),
  location text,
  note text,
  source text not null default 'manual' check (source in ('manual', 'api')),
  created_at timestamptz not null default now()
);
create index shipment_events_idx on commerce.shipment_events (shipment_id, at);

create table commerce.documents (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references commerce.orders (id) on delete cascade,
  shipment_id uuid references commerce.shipments (id) on delete set null,
  kind text not null check (kind in ('pi', 'commercial_invoice', 'packing_list', 'bl', 'coo', 'svlk', 'qc_report', 'qc_photo', 'loading_photo', 'other')),
  title text,
  storage_path text not null,                      -- Supabase Storage bucket `commerce-docs` (private)
  visible_to_buyer boolean not null default true,
  created_at timestamptz not null default now()
);

-- 8. Activity log + notification outbox (a worker emails buyer/staff and sets notified_at) -----------------
create table commerce.activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  company_id uuid,
  entity text not null,                            -- company / container / pi / order / invoice / shipment
  entity_id uuid,
  action text not null,
  actor uuid,
  data jsonb,
  notify text check (notify in ('buyer', 'staff', 'both')),
  notified_at timestamptz
);
create index activity_outbox_idx on commerce.activity (at) where notify is not null and notified_at is null;
create index activity_company_idx on commerce.activity (company_id, at desc);

-- RLS on with no policies: only security-definer functions and the service role get in.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'commerce' loop
    execute format('alter table commerce.%I enable row level security', t);
  end loop;
end $$;
