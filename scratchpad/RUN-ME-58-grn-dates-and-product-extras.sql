-- ============================================================
-- FGT Billing — GRN dates by FIFO, and the product's Extra details.
--
-- Owner, 2026-12-25: "i want these options for products: GRN date.
-- (what happens if multiple stock GRN is being uploaded ... FIFO +
-- how is this multiple GRN recorded? Both the dates should be shown
-- and fixed to the equations)" and an Extra section: supplier name,
-- COO, RMB cost, ctn qty, CBM, weight, HS code.
--
-- 1. products gets supplier, country_of_origin, carton_qty,
--    carton_cbm, carton_weight_kg, hs_code. Managers/admins only,
--    like cost. (RMB cost is the VAC China column that is already
--    there: vac_china_override.)
-- 2. products_safe, which the iPhone / iPad / Mac app reads, shows
--    them to managers/admins.
-- 3. purchases gets received_at: when a GRN was entered through
--    Receive stock or an "add to stock" upload. Empty on GRNs that
--    came from outside the apps.
-- 4. receive_stock does exactly what it did (stock up, cost = the
--    weighted average, a GRN written) and stamps received_at.
-- 5. receive_stock_many: the same for an uploaded sheet, all rows
--    or none. A row with no cost comes in at the cost now held.
-- 6. Country of origin is filled in where it is empty: UAE for the
--    bottle cleansers, China for the rest (owner: "only the bottle
--    cleansers are made in UAE, rest all are from china").
--
-- Which GRN the stock on the shelf belongs to is worked out, not
-- stored: oldest sold first, so what is left is the newest GRNs.
--
-- Needs RUN-ME-56 and RUN-ME-57 (both are in).
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once. Changes no stock, cost or price.
-- ============================================================

begin;

do $$
begin
  if to_regprocedure('public.receive_stock(uuid, integer, numeric, date)') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'products_safe'
                       and column_name = 'brand') then
    raise exception 'Wrong database, or RUN-ME-56 / RUN-ME-57 not run yet. Check the address bar says isdeheipdfmwzmmnnidr.';
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 1. The product's extra details
-- ------------------------------------------------------------
alter table public.products
  add column if not exists supplier          text,
  add column if not exists country_of_origin text,
  add column if not exists carton_qty        integer check (carton_qty > 0),
  add column if not exists carton_cbm        numeric check (carton_cbm >= 0),
  add column if not exists carton_weight_kg  numeric check (carton_weight_kg >= 0),
  add column if not exists hs_code           text;

comment on column public.products.supplier          is 'Supplier name. Managers/admins only.';
comment on column public.products.country_of_origin is 'COO. Free text: China, UAE.';
comment on column public.products.carton_qty        is 'Pieces in one carton.';
comment on column public.products.carton_cbm        is 'Cubic metres of one carton.';
comment on column public.products.carton_weight_kg  is 'Weight of one carton, kg.';
comment on column public.products.hs_code           is 'Customs HS code, as text: leading zeros count.';

-- No SELECT grant on purpose. RUN-ME-4 grants products column by
-- column, so these stay unreadable except through products_safe below
-- (managers/admins) and the web server.

-- ------------------------------------------------------------
-- 2. The app's view: as RUN-ME-57 made it, plus the six at the end
-- ------------------------------------------------------------
create or replace view public.products_safe
with (security_invoker = false) as
select
  p.id, p.sku, p.description, p.price, p.stock_on_hand, p.default_qty,
  p.rack_location, p.barcode, p.is_active, p.created_at, p.updated_at,
  p."Product_category",
  case when public.viewer_sees_cost() then p.cost end                        as cost,
  case when public.viewer_sees_cost() then p.vac_override end                as vac_override,
  case when public.viewer_sees_cost() then p.vac_china_override end          as vac_china_override,
  case when public.viewer_sees_cost() then p.stock_arrival_date end          as stock_arrival_date,
  case when public.viewer_sees_cost() then p.stock_holding_days_override end as stock_holding_days_override,
  p.brand,
  case when public.viewer_sees_cost() then p.supplier end                    as supplier,
  case when public.viewer_sees_cost() then p.country_of_origin end           as country_of_origin,
  case when public.viewer_sees_cost() then p.carton_qty end                  as carton_qty,
  case when public.viewer_sees_cost() then p.carton_cbm end                  as carton_cbm,
  case when public.viewer_sees_cost() then p.carton_weight_kg end            as carton_weight_kg,
  case when public.viewer_sees_cost() then p.hs_code end                     as hs_code
from public.products p;

revoke all privileges on public.products_safe from public, anon, authenticated;
grant select on public.products_safe to authenticated;

-- ------------------------------------------------------------
-- 3. When a GRN was entered in the app
-- ------------------------------------------------------------
alter table public.purchases
  add column if not exists received_at timestamptz;

comment on column public.purchases.received_at is
  'Set by receive_stock / receive_stock_many, which also raise the stock. Null = the GRN came from outside the apps.';

-- ------------------------------------------------------------
-- 4 and 5. Receiving. One place does the work; nobody calls it directly.
-- ------------------------------------------------------------
create or replace function public.receive_stock_line(
  p_product   uuid,
  p_qty       integer,
  p_unit_cost numeric,   -- null: at the cost now held
  p_grn_date  date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stock     integer;
  v_cost      numeric;
  v_on_shelf  integer;
  v_unit_cost numeric;
  v_new_cost  numeric;
  v_new_qty   integer;
  v_purchase  uuid;
begin
  if p_qty is null or p_qty < 1 then
    raise exception 'Quantity must be 1 or more.' using errcode = '22023';
  end if;

  select p.stock_on_hand, p.cost into v_stock, v_cost
  from public.products p
  where p.id = p_product
  for update;
  if not found then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  if exists (
    select 1 from public.product_combo_parts c
    where c.combo_id in (select public.shelf_members(p_product))
  ) then
    raise exception 'A combo''s stock and cost come from its parts. Receive the parts instead.'
      using errcode = '22023';
  end if;

  v_on_shelf  := greatest(coalesce(v_stock, 0), 0);
  v_new_qty   := v_on_shelf + p_qty;
  v_unit_cost := coalesce(p_unit_cost, nullif(greatest(v_cost, 0), 0));

  if v_unit_cost is null or p_unit_cost is null then
    v_new_cost := v_cost;                      -- nothing new to average in
  elsif v_on_shelf = 0 or v_cost is null or v_cost <= 0 then
    v_new_cost := round(v_unit_cost, 2);
  else
    v_new_cost := round((v_on_shelf * v_cost + p_qty * v_unit_cost) / v_new_qty, 2);
  end if;

  update public.products
     set stock_on_hand = v_new_qty,
         cost = v_new_cost
   where id = p_product;

  insert into public.purchases (product_id, qty, grn_date, landing_cost, total_cost, received_at)
  values (p_product, p_qty, coalesce(p_grn_date, current_date),
          v_unit_cost, round(p_qty * v_unit_cost, 2), now())
  returning id into v_purchase;

  return jsonb_build_object(
    'purchase_id', v_purchase,
    'old_qty',     v_on_shelf,
    'old_cost',    v_cost,
    'new_qty',     v_new_qty,
    'new_cost',    v_new_cost
  );
end;
$$;

revoke all on function public.receive_stock_line(uuid, integer, numeric, date)
  from public, anon, authenticated;

create or replace function public.receive_stock(
  p_product   uuid,
  p_qty       integer,
  p_unit_cost numeric,
  p_grn_date  date default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.current_role_is('manager') or public.current_user_is_admin()) then
    raise exception 'Only a manager can receive stock.' using errcode = '42501';
  end if;
  if p_unit_cost is null or p_unit_cost <= 0 then
    raise exception 'Cost per piece must be above 0.' using errcode = '22023';
  end if;
  return public.receive_stock_line(p_product, p_qty, p_unit_cost, p_grn_date);
end;
$$;

revoke all on function public.receive_stock(uuid, integer, numeric, date) from public, anon;
grant execute on function public.receive_stock(uuid, integer, numeric, date) to authenticated;

-- p_rows: [{"product_id": "...", "qty": 40, "unit_cost": 120, "grn_date": "2026-12-05"}, ...]
-- One transaction: if any row is refused, none is received.
create or replace function public.receive_stock_many(p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       record;
  v_count integer := 0;
begin
  if not (public.current_role_is('manager') or public.current_user_is_admin()) then
    raise exception 'Only a manager can receive stock.' using errcode = '42501';
  end if;
  for r in
    select x.product_id, x.qty, x.unit_cost, x.grn_date
    from jsonb_to_recordset(coalesce(p_rows, '[]'::jsonb))
      as x(product_id uuid, qty integer, unit_cost numeric, grn_date date)
    order by x.grn_date nulls last, x.product_id
  loop
    if r.unit_cost is not null and r.unit_cost <= 0 then
      raise exception 'Cost per piece must be above 0.' using errcode = '22023';
    end if;
    perform public.receive_stock_line(r.product_id, r.qty, r.unit_cost, r.grn_date);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke all on function public.receive_stock_many(jsonb) from public, anon;
grant execute on function public.receive_stock_many(jsonb) to authenticated;

-- ------------------------------------------------------------
-- 6. Country of origin, only where nobody has typed one
-- ------------------------------------------------------------
update public.products
   set country_of_origin = case when description ~* 'cleanser' then 'UAE' else 'China' end
 where country_of_origin is null;

commit;

-- Tell the API about the new columns straight away.
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Check it worked. Every row should say OK; the last lists the
-- products marked UAE, so a wrong one can be corrected in the editor.
-- ------------------------------------------------------------
select 'products extra columns' as item,
       case when (select count(*) from information_schema.columns
                   where table_schema = 'public' and table_name = 'products'
                     and column_name in ('supplier','country_of_origin','carton_qty',
                                         'carton_cbm','carton_weight_kg','hs_code')) = 6
            then 'OK' else 'MISSING' end as status
union all
select 'products_safe extra columns',
       case when (select count(*) from information_schema.columns
                   where table_schema = 'public' and table_name = 'products_safe'
                     and column_name in ('supplier','country_of_origin','carton_qty',
                                         'carton_cbm','carton_weight_kg','hs_code')) = 6
            then 'OK' else 'MISSING' end
union all
select 'purchases.received_at',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'purchases'
                            and column_name = 'received_at')
            then 'OK' else 'MISSING' end
union all
select 'receive_stock_many',
       case when to_regprocedure('public.receive_stock_many(jsonb)') is not null
            then 'OK' else 'MISSING' end
union all
select 'supplier is hidden from staff',
       case when not has_column_privilege('authenticated', 'public.products', 'supplier', 'SELECT')
            then 'OK' else 'STILL READABLE' end
union all
select 'managers can write the extras',
       case when has_column_privilege('authenticated', 'public.products', 'supplier', 'UPDATE')
            then 'OK' else 'MISSING' end
union all
select 'marked UAE: ' || count(*)::text,
       coalesce(string_agg(sku, ', ' order by sku), 'none')
  from public.products where country_of_origin = 'UAE';
