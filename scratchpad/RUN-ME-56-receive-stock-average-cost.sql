-- ============================================================
-- FGT Billing — Receive stock, and the cost becomes the average.
--
-- Owner, 2026-12-18: "when a product of cost 100aed is there, and
-- then new stock has arrived for 120aed. then which method will be
-- used to calculate the cost?" ... "make it automatic average" ...
-- "Add Receive stock".
--
-- receive_stock(product, qty, unit_cost, grn_date) does, in ONE
-- transaction with the product row locked:
--   1. new cost = (stock on the shelf × cost now + qty × unit cost)
--                 ÷ (stock on the shelf + qty), to 2 decimals.
--      Shelf empty (0, negative or uncounted) or no cost yet:
--      the new cost is simply the unit cost.
--   2. stock_on_hand goes up by qty (an uncounted shelf becomes qty).
--   3. a purchases (GRN) row is written: qty, grn_date,
--      landing_cost = unit cost, total_cost = qty × unit cost.
--
-- What already happens on its own when the cost or stock changes
-- (nothing here repeats it):
--   • SKUs sharing one shelf (RUN-ME-18/43) take the same stock and
--     the same cost;
--   • combos made from this shelf are costed again (RUN-ME-43).
-- Sales already made keep the cost they were sold at (RUN-ME-36
-- copies the cost onto each order line when it is made).
--
-- Refused: a combo (its stock and cost come from its parts),
-- qty below 1, unit cost not above 0, anyone but a manager/admin.
-- UAE stock only; overseas warehouses are not touched.
--
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once. Changes no existing row.
-- Undo:
--   drop function if exists public.receive_stock(uuid, integer, numeric, date);
-- ============================================================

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
declare
  v_stock    integer;
  v_cost     numeric;
  v_on_shelf integer;
  v_new_cost numeric;
  v_new_qty  integer;
  v_purchase uuid;
begin
  if not (public.current_role_is('manager') or public.current_user_is_admin()) then
    raise exception 'Only a manager can receive stock.' using errcode = '42501';
  end if;
  if p_qty is null or p_qty < 1 then
    raise exception 'Quantity must be 1 or more.' using errcode = '22023';
  end if;
  if p_unit_cost is null or p_unit_cost <= 0 then
    raise exception 'Cost per piece must be above 0.' using errcode = '22023';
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

  v_on_shelf := greatest(coalesce(v_stock, 0), 0);
  if v_on_shelf = 0 or v_cost is null or v_cost <= 0 then
    v_new_cost := round(p_unit_cost, 2);
  else
    v_new_cost := round((v_on_shelf * v_cost + p_qty * p_unit_cost) / (v_on_shelf + p_qty), 2);
  end if;
  v_new_qty := v_on_shelf + p_qty;

  update public.products
     set stock_on_hand = v_new_qty,
         cost = v_new_cost
   where id = p_product;

  insert into public.purchases (product_id, qty, grn_date, landing_cost, total_cost)
  values (p_product, p_qty, coalesce(p_grn_date, current_date),
          p_unit_cost, round(p_qty * p_unit_cost, 2))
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

revoke all on function public.receive_stock(uuid, integer, numeric, date) from public, anon;
grant execute on function public.receive_stock(uuid, integer, numeric, date) to authenticated;

-- What it shows when it has run: one row, receive_stock.
select proname from pg_proc where proname = 'receive_stock';
