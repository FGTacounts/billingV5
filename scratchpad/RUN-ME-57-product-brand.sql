-- ============================================================
-- FGT Billing — a brand name on each product.
--
-- Owner, 2026-12-23: "Add an option for brand name for the
-- products".
--
-- Adds products.brand (text, blank until someone fills it in),
-- lets signed-in staff read it, and adds it to products_safe,
-- the view the iPhone / iPad / Mac app reads its products from.
--
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once. Changes no existing row.
-- ============================================================

begin;

alter table public.products
  add column if not exists brand text;

comment on column public.products.brand is
  'Brand name, typed in the product editor or imported. Null = not set.';

-- RUN-ME-4 grants products column by column (cost is held back),
-- so a new column is unreadable until it is named here.
grant select (brand) on public.products to authenticated;

-- The view exactly as RUN-ME-7 made it, plus brand at the end.
-- If the live view has a column this list lacks, Postgres refuses
-- and the whole file is undone; nothing is lost.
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
  p.brand
from public.products p;

-- Read-only, signed-in staff only (RUN-ME-24).
revoke all privileges on public.products_safe from public, anon, authenticated;
grant select on public.products_safe to authenticated;

commit;

-- Tell the API about the new column straight away.
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Check it worked. Every row should say OK.
-- ------------------------------------------------------------
select 'products.brand' as item,
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'products'
                            and column_name = 'brand')
            then 'OK' else 'MISSING' end as status
union all
select 'products_safe.brand',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'products_safe'
                            and column_name = 'brand')
            then 'OK' else 'MISSING' end
union all
select 'staff can read brand',
       case when has_column_privilege('authenticated', 'public.products', 'brand', 'SELECT')
            then 'OK' else 'MISSING' end
union all
select 'staff can write brand',
       case when has_column_privilege('authenticated', 'public.products', 'brand', 'UPDATE')
            then 'OK' else 'MISSING' end
union all
select 'cost is still hidden',
       case when not has_column_privilege('authenticated', 'public.products', 'cost', 'SELECT')
            then 'OK' else 'STILL READABLE' end;
