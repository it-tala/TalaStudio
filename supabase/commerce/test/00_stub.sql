-- LOCAL TEST ONLY. A bare Postgres made to look enough like the Talastudio Supabase project for 001-003 to run.
-- Never apply this to Supabase.
create extension if not exists pgcrypto;
do $$ begin
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
exception when duplicate_object then null; end $$;

create schema auth;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create function auth.uid() returns uuid language sql stable as
$$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to anon, authenticated;

create schema product;
create table product.collections (id uuid primary key default gen_random_uuid(), slug text, name text, sort smallint default 0);
create table product.designs (id uuid primary key default gen_random_uuid(), name text, width_mm int, depth_mm int, height_mm int);
create table product.placements (id uuid primary key default gen_random_uuid(), design_id uuid references product.designs,
  collection_id uuid references product.collections, code text, status text default 'published', published boolean default true, sort smallint default 0);
create table product.finishes (id uuid primary key default gen_random_uuid(), code text, name text, kind text);
create table product.placement_finishes (placement_id uuid, finish_id uuid, slot smallint, is_default boolean, show_on_web boolean default true);

create schema talastudio_visitor_tracker;
create table talastudio_visitor_tracker.contacts (id uuid primary key default gen_random_uuid(), email text);

-- Real rows from Supabase (Doheny, 15 Dec 2026)
insert into product.collections (id, slug, name) values ('642f76ca-8d3c-45c3-8aa5-bbc1ad097666', 'doheny', 'Doheny');
insert into product.designs (id, name, width_mm, depth_mm, height_mm) values
  ('996cdf6d-95ae-460b-8b0a-413e71367340', '6 Drawer Dresser', 1400, 570, 700),
  ('332bc83d-c746-4bdf-b72a-02586fe39b56', 'Console Table', 1250, 400, 800),
  ('9a2bf04c-6340-4487-9253-8dfaa8b72171', 'Arm Chair', 900, 800, 900);
insert into product.placements (id, design_id, collection_id, code, sort) values
  ('e39effb5-cc84-4972-b552-179922e0a1af', '996cdf6d-95ae-460b-8b0a-413e71367340', '642f76ca-8d3c-45c3-8aa5-bbc1ad097666', 'DH-104', 1),
  ('01e1a42d-5f63-4895-93f3-5ec6a28d0418', '332bc83d-c746-4bdf-b72a-02586fe39b56', '642f76ca-8d3c-45c3-8aa5-bbc1ad097666', 'DH-211', 2),
  ('80f4844d-bbe4-4dd5-be12-139623352dab', '9a2bf04c-6340-4487-9253-8dfaa8b72171', '642f76ca-8d3c-45c3-8aa5-bbc1ad097666', 'DH-205', 3);
insert into product.finishes (id, code, name, kind) values
  ('7bdba1a8-3a51-4311-b7b3-dc881bbd116a', 'SO', 'Smoked Oak', 'wood'),
  ('5e626b57-178f-479b-99da-b853ccbff88f', 'PS', 'Pacific Sand', 'wood');
insert into product.placement_finishes values
  ('e39effb5-cc84-4972-b552-179922e0a1af', '7bdba1a8-3a51-4311-b7b3-dc881bbd116a', 1, true, true),
  ('e39effb5-cc84-4972-b552-179922e0a1af', '5e626b57-178f-479b-99da-b853ccbff88f', 2, false, true);

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'buyer@test.example'),
  ('00000000-0000-0000-0000-00000000000b', 'colleague@test.example'),
  ('00000000-0000-0000-0000-00000000000c', 'staff@test.example'),
  ('00000000-0000-0000-0000-00000000000d', 'stranger@test.example');
insert into talastudio_visitor_tracker.contacts (email) values ('Buyer@test.example');
