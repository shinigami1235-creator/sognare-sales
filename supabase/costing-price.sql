-- Sognare Sales: a selling price changed in Sognare Costing reaches the scanner by itself.
-- Run once in the Sognare project's SQL editor, after supabase/sales.sql and the costing app's supabase/costing.sql.
-- Only the price crosses over. Costs stay in cs_products, which sales devices can't read. Safe to run again.

-- When a product's price last changed, from its history. Null when it never changed.
create or replace function public.sl_price_at(history jsonb) returns timestamptz
language sql stable set search_path = '' as $$
  select max((h->>'at')::timestamptz) from jsonb_array_elements(history) h
$$;
revoke execute on function public.sl_price_at(jsonb) from public, anon;
grant execute on function public.sl_price_at(jsonb) to authenticated;

-- A newer copy of a product (a new name, or the app's starting list) doesn't undo a newer price.
-- Named to run before sl_products_touch.
create or replace function public.sl_products_price() returns trigger
language plpgsql set search_path = '' as $$
declare
  mine timestamptz := public.sl_price_at(old.history);
begin
  if new.client_updated_at >= old.client_updated_at and mine > coalesce(public.sl_price_at(new.history), '-infinity') then
    new.price := old.price;
    new.history := old.history;
    new.client_updated_at := new.client_updated_at + interval '1 millisecond'; -- so the device that sent it takes the price back
  end if;
  return new;
end;
$$;
drop trigger if exists sl_products_price on public.sl_products;
create trigger sl_products_price before update on public.sl_products for each row execute function public.sl_products_price();

-- Runs as the owner: a costing device writes no sales rows itself.
create or replace function public.cs_price_to_sales() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  typed text := btrim(coalesce(new.data->>'price', ''));
  centavos integer;
begin
  if new.deleted then return null; end if;
  if tg_op = 'UPDATE' and typed = btrim(coalesce(old.data->>'price', '')) then return null; end if; -- only costs changed
  if typed !~ '^[0-9]{1,7}(\.[0-9]+)?$' then return null; end if; -- blank or half typed: the scanner keeps its price
  centavos := round(typed::numeric * 100);
  if centavos <= 0 then return null; end if;
  update public.sl_products s set
    price = centavos,
    history = s.history || jsonb_build_array(jsonb_build_object(
      'at', to_char(new.client_updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'from', s.price, 'to', centavos)),
    client_updated_at = greatest(new.client_updated_at, s.client_updated_at + interval '1 millisecond')
  where s.id = case new.id when 'adxi483d65' then 'p-truffles' else new.id end -- Truffles has its own id in the costing
    and s.price is distinct from centavos
    and new.client_updated_at > coalesce(public.sl_price_at(s.history), '-infinity'); -- a later price typed on a tablet stays
  return null;
end;
$$;
revoke execute on function public.cs_price_to_sales() from public, anon, authenticated;
drop trigger if exists cs_price_to_sales on public.cs_products;
create trigger cs_price_to_sales after insert or update on public.cs_products for each row execute function public.cs_price_to_sales();

