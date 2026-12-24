-- Sognare Sales: tables for syncing the shop tablet and phones.
-- Run once in the Sognare project's SQL editor, after supabase/logbook.sql.
-- Uses the Log Book's approved devices (lb_devices, lb_is_member) and its lb_touch trigger.
-- Changes nothing in the Log Book's own tables. Safe to run again.

create table if not exists public.sl_products (
  id text primary key,
  code text not null,
  name text not null,
  price integer check (price > 0),            -- centavos, null until a price is set
  needs_check boolean not null default false,
  active boolean not null default true,
  history jsonb not null default '[]',
  client_updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table if not exists public.sl_sales (
  id text primary key,
  no integer not null,
  day date not null,
  at timestamptz not null,
  device text not null,
  lines jsonb not null,
  gross integer not null check (gross >= 0),
  discount jsonb,
  total integer not null check (total >= 0 and total <= gross),
  void jsonb,
  client_updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create table if not exists public.sl_moves (
  id text primary key,
  day date not null,
  at timestamptz not null,
  device text not null,
  product_id text not null,
  type text not null check (type in ('start', 'add', 'remove', 'end')),
  qty integer not null check (qty >= 0),
  note text not null default '',
  client_updated_at timestamptz not null,
  synced_at timestamptz not null default now(),
  updated_by uuid default auth.uid()
);

create index if not exists sl_products_synced_at on public.sl_products (synced_at);
create index if not exists sl_sales_synced_at on public.sl_sales (synced_at);
create index if not exists sl_moves_synced_at on public.sl_moves (synced_at);

-- Products: the newest edit wins.
drop trigger if exists sl_products_touch on public.sl_products;
create trigger sl_products_touch before insert or update on public.sl_products for each row execute function public.lb_touch();

-- Sales: once saved, the only change allowed is voiding it, once. Anything else sent is ignored.
create or replace function public.sl_sales_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v jsonb := new.void;
  sent timestamptz := new.client_updated_at;
begin
  if tg_op = 'UPDATE' then
    if old.void is not null or v is null then return null; end if;
    new := old;
    new.void := v;
    new.client_updated_at := sent;
  end if;
  new.synced_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists sl_sales_guard on public.sl_sales;
create trigger sl_sales_guard before insert or update on public.sl_sales for each row execute function public.sl_sales_guard();

-- Stock entries: never changed after they are saved. A correction is a new entry.
create or replace function public.sl_moves_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then return null; end if;
  new.synced_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
drop trigger if exists sl_moves_guard on public.sl_moves;
create trigger sl_moves_guard before insert or update on public.sl_moves for each row execute function public.sl_moves_guard();

-- Only approved devices read or write, and no device can delete.
alter table public.sl_products enable row level security;
alter table public.sl_sales enable row level security;
alter table public.sl_moves enable row level security;
drop policy if exists "approved devices use products" on public.sl_products;
create policy "approved devices use products" on public.sl_products for all to authenticated using ((select public.lb_is_member())) with check ((select public.lb_is_member()));
drop policy if exists "approved devices use sales" on public.sl_sales;
create policy "approved devices use sales" on public.sl_sales for all to authenticated using ((select public.lb_is_member())) with check ((select public.lb_is_member()));
drop policy if exists "approved devices use moves" on public.sl_moves;
create policy "approved devices use moves" on public.sl_moves for all to authenticated using ((select public.lb_is_member())) with check ((select public.lb_is_member()));

revoke all on public.sl_products, public.sl_sales, public.sl_moves from anon, authenticated;
grant select, insert, update on public.sl_products, public.sl_sales, public.sl_moves to authenticated;
