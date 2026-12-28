-- Sognare Sales: gives every product a starting row in the scanner's and the costing's tables, then tests the link.
-- Run after supabase/costing-price.sql. Prices of Dec 28 2026; rows already there keep theirs. Safe to run again.
begin;
select set_config('sognare.list', '[
  ["DARK80","80% Dark Chocolate 100g",300],
  ["DARK72","72% Dark Chocolate 100g",300],
  ["DARK65","65% Dark Chocolate 100g",300],
  ["MILK","Milk Chocolate 100g",300],
  ["WHITE","White Chocolate",400],
  ["BONBONBOX","Bonbons, box",700],
  ["BONBON","Bonbon, piece",120],
  ["BEANS1KG","Coffee Beans 1kg",1000],
  ["BEANS250","Coffee Beans 250g",300],
  ["GROUND250","Ground Coffee 250g",300],
  ["DRIPJUTE","Drip Coffee Jute Socks",350],
  ["DRIPSOLO","Drip Coffee, solo",35],
  ["TABLEA250","Tigbao Tablea 250g",400],
  ["MINI80","Chocolate Minis 80% Dark, pack",150],
  ["MINI72","Chocolate Minis 72% Dark, pack",150],
  ["MINI65","Chocolate Minis 65% Dark, pack",150],
  ["MINIMILK","Chocolate Minis Milk, pack",150],
  ["DRINKPOW100","Chocolate Drink Powder 100g",115],
  ["DRINKPOW500","Chocolate Drink Powder 500g",450],
  ["CACAO100","Unsweetened Cacao Powder 100g",145],
  ["CACAO500","Unsweetened Cacao Powder 500g",625],
  ["DRINKGINGER","Drink: Ginger Chocolate",260],
  ["DRINK80","Drink: 80% Dark Chocolate",220],
  ["DRINK72","Drink: 72% Dark Chocolate",220],
  ["DRINK65","Drink: 65% Dark Chocolate",220],
  ["DRINK100","Drink: 100% Dark Chocolate",280],
  ["DRINKMILK","Drink: Choco Milk",150],
  ["SALAMI","Chocolate Salami",395],
  ["TRUFFLES","Chocolate Truffles",380],
  ["TRIFECTA","Coffee Trifecta",325],
  ["TRIO","Cacao Trio",700],
  ["MATCHABEANS","Cacao Bean with Genmaicha w/ Matcha Golden Chocolate Dragee",530],
  ["PASSION","Passion Fruit Dragee",350],
  ["PISTACHIODRAGEE","Pistachio White Chocolate and Strawberry Powdered Dragee",450],
  ["CASHEWDRAGEE","Milk Chocolate Cashew Dragee",395],
  ["ORANGEDRAGEE","Dark Chocolate Coated Orange Dragees",900],
  ["GENMAISTRAW","Genmaicha with Strawberry and Pistachio",400],
  ["GENMAIMATCHA","Genmaicha with Matcha 100g",600],
  ["BROWNRICE","Brown Rice Chocolate 100g",600],
  ["UBE","Ube Chocolate with Almonds",745],
  ["GOLDEN","Golden Chocolate 100g",495]
]', true);

insert into public.sl_products (id, code, name, price, client_updated_at)
select 'p-' || lower(code), 'SOGNARE-' || code, name, price::numeric * 100, '2026-12-24T00:00:00Z'
from (select x->>0 code, x->>1 name, x->>2 price from jsonb_array_elements(current_setting('sognare.list')::jsonb) x) list
on conflict (id) do update set price = excluded.price, client_updated_at = sl_products.client_updated_at + interval '1 second'
where sl_products.price is null;

insert into public.cs_products (id, name, data, client_updated_at)
select 'p-' || lower(code), name, '{"notes":"","output":"","unitName":"piece","reject":"0","perBox":"","batchesMonth":"","kwhRate":"","priceUnit":"piece","feePct":"0","salesTaxPct":"0","otherPerPiece":"0","incomeTaxPct":"0","sellThrough":"100","targetPct":"40","targetType":"net","roiMonths":"12","ingredients":[{"name":"","buyQty":"","buyUnit":"kg","price":"","useQty":"","useUnit":"g"}],"packaging":[{"name":"","price":"","pcs":"1","use":"1","per":"piece"}],"labor":[{"name":"","people":"1","hours":"","rate":""}],"electricity":[{"name":"","watts":"","hours":""}],"overhead":[{"name":"","amount":"","per":"month"}],"investment":[{"name":"","amount":""}],"eventBatches":"","eventSell":"100","eventCosts":[{"name":"","amount":""}]}'::jsonb
  || jsonb_build_object('id', 'p-' || lower(code), 'name', name, 'price', price), '2026-12-24T00:00:01Z'
from (select x->>0 code, x->>1 name, x->>2 price from jsonb_array_elements(current_setting('sognare.list')::jsonb) x) list
where code <> 'TRUFFLES'
on conflict (id) do update set data = cs_products.data || jsonb_build_object('price', excluded.data->>'price'),
  client_updated_at = cs_products.client_updated_at + interval '1 second'
where coalesce(cs_products.data->>'price', '') = '' and not cs_products.deleted;

-- A costing price that already differs from the scanner's goes across now.
update public.sl_products s set price = c.centavos,
  history = s.history || jsonb_build_array(jsonb_build_object(
    'at', to_char(c.at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'from', s.price, 'to', c.centavos)),
  client_updated_at = greatest(c.at, s.client_updated_at + interval '1 millisecond')
from (select case id when 'adxi483d65' then 'p-truffles' else id end id, client_updated_at at,
    case when data->>'price' ~ '^[0-9]{1,7}(\.[0-9]+)?$' then round((data->>'price')::numeric * 100)::integer end centavos
  from public.cs_products where not deleted) c
where s.id = c.id and c.centavos > 0 and s.price is distinct from c.centavos
  and c.at > coalesce(public.sl_price_at(s.history), '-infinity');

-- Tries one price change, checks the scanner's copy, then undoes it.
do $$
declare got integer;
begin
  begin
    update public.cs_products set data = data || '{"price":"301.25"}', client_updated_at = now() + interval '1 day' where id = 'p-milk';
    select price into got from public.sl_products where id = 'p-milk';
    raise exception 'undo';
  exception when raise_exception then null;
  end;
  if got is distinct from 30125 then raise exception 'Link test failed, nothing was changed'; end if;
end $$;
commit;

select 'LINK IS ON. Scanner prices: ' || (select count(*) from public.sl_products where price > 0 and active)
  || '. Costing prices: ' || (select count(*) from public.cs_products where data->>'price' <> '' and not deleted)
  || '. Devices: ' || coalesce((select string_agg(code || ' ' || role || case when approved then '' else ' (not approved)' end, ', ' order by code) from public.lb_devices), 'none') as result;
