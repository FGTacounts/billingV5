-- ============================================================
-- FGT Billing — a manager's quantity change, and stock never
-- below zero.
--
-- Owner, 2026-11-30:
--  1. "Bug for manager: when he changes qty, the item is marked as
--     picked. And when unchecked, the old qty comes back."
--  2. "If a product is at 10pcs stock and 12pcs qty is picked, then
--     make that item = 0."
--
-- Replaces manager_edit_order (last written by RUN-ME-42) with two
-- changes, everything else word for word:
--  • A quantity change on an existing line always writes the line's
--    ordered quantity. A picked line also keeps its pick at the new
--    quantity (it stays picked); a line not picked stays unpicked.
--    Before, a picked line only had its pick changed, so unticking
--    it brought the old ordered quantity back.
--  • After approval, a raise bigger than the shelf no longer refuses
--    ("Only 10 of X left ...") — the shelf goes to 0. UAE stock and
--    overseas warehouse stock (RUN-ME-42) alike; shared shelves and
--    combos are handled exactly as before.
--
-- Approval itself (approve_order_take_stock) already takes a short
-- shelf to 0 when approved anyway, and the RUN-ME-8 trigger floors
-- products.stock_on_hand at 0, so neither needs changing.
--
-- Giving stock back (lowering a line, unapprove, delete): the full
-- quantity the order billed goes back, as unapprove always has. With
-- 10 on the shelf and 12 picked, the shelf goes to 0; take the line
-- back off and the shelf shows 12 — the 12 pieces that were in the
-- box come back to it.
--
-- Needs RUN-ME-42 underneath it. Changes no existing row.
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once.
-- ============================================================

do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'orders'
                   and column_name = 'stock_warehouse_id') then
    raise exception 'Run RUN-ME-42-orders-from-another-country.sql first.';
  end if;
end;
$$;

create or replace function public.manager_edit_order(
  p_order_id uuid,
  p_changes  jsonb,
  p_discount numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user        uuid := public.current_app_user_id();
  v_status      text;
  v_customer    uuid;
  v_deducted    boolean;
  v_past_pick   boolean;
  c             jsonb;
  v_line        public.order_items%rowtype;
  v_product     record;
  v_qty         integer;
  v_short       record;
  v_lines_fils  bigint;
  v_disc_fils   bigint;
  v_sub_fils    bigint;
  v_vat_fils    bigint;
  v_rate        numeric;
  v_country     text;
  v_before      jsonb;
  v_wh          uuid;     -- RUN-ME-42: the overseas warehouse, null = UAE
  v_move        record;
  v_have        integer;
begin
  if not (public.current_role_is('manager') or public.current_user_is_admin()) then
    raise exception 'Only a manager can change this order.' using errcode = '42501';
  end if;

  -- Locked, so two edits to one order cannot both move the same stock.
  select o.status::text, o.customer_id, o.stock_warehouse_id into v_status, v_customer, v_wh
  from public.orders o
  where o.id = p_order_id
  for update;

  if v_status is null then
    raise exception 'Order not found.' using errcode = 'P0002';
  end if;
  if v_status = 'cancelled' then
    raise exception 'This order is in the trash. Restore it before changing it.' using errcode = 'P0001';
  end if;

  -- Statuses whose stock approval has already taken off the shelf.
  v_deducted  := v_status in ('approved', 'edit_requested', 'delivering', 'delivered');
  v_past_pick := v_status in ('packed', 'approved', 'edit_requested', 'delivering', 'delivered');

  -- What this order has taken of each product before the edit.
  -- Held in a variable, not a temporary table: this function runs
  -- with raised rights, and a temporary table's name can be claimed
  -- by the caller before it is called.
  select coalesce(jsonb_object_agg(t.product_id, t.qty), '{}'::jsonb) into v_before
  from (
    select i.product_id, sum(coalesce(i.picked_qty, i.ordered_qty, 0))::integer as qty
    from public.order_items i
    where i.order_id = p_order_id and i.product_id is not null
    group by i.product_id
  ) t;

  for c in select * from jsonb_array_elements(coalesce(p_changes, '[]'::jsonb))
  loop
    if c->>'op' = 'remove' then
      delete from public.order_items
       where id = (c->>'id')::uuid and order_id = p_order_id;

    elsif c->>'op' = 'pick' then
      if jsonb_typeof(c->'qty') = 'number' and (c->>'qty')::integer < 0 then
        raise exception 'A quantity cannot be negative.' using errcode = '22023';
      end if;
      update public.order_items
         set picked_qty   = case when jsonb_typeof(c->'qty') = 'number' then (c->>'qty')::integer end,
             picked_by_id = case when jsonb_typeof(c->'qty') = 'number' then v_user end,
             picked_at    = case when jsonb_typeof(c->'qty') = 'number' then now() end
       where id = (c->>'id')::uuid and order_id = p_order_id;
      if not found then
        raise exception 'That line is no longer on this order.' using errcode = 'P0002';
      end if;

    elsif c->>'op' = 'arrange' then
      update public.orders
         set line_order = array(select (x #>> '{}')::uuid from jsonb_array_elements(c->'ids') x)
       where id = p_order_id;

    elsif c->>'op' = 'set' and c ? 'id' and c->>'id' is not null then
      select * into v_line from public.order_items
       where id = (c->>'id')::uuid and order_id = p_order_id;
      if not found then
        raise exception 'That line is no longer on this order.' using errcode = 'P0002';
      end if;
      if c ? 'qty' and (c->>'qty')::integer < 0 then
        raise exception 'A quantity cannot be negative.' using errcode = '22023';
      end if;
      if c ? 'unit_price' and (c->>'unit_price')::numeric < 0 then
        raise exception 'A price cannot be negative.' using errcode = '22023';
      end if;
      if c ? 'price_before_discount' and (c->>'price_before_discount')::numeric < 0 then
        raise exception 'A price cannot be negative.' using errcode = '22023';
      end if;
      -- A change to what the line charges that does not say what the
      -- price before discount is (a percentage off every line, a round
      -- subtotal, a margin) keeps the price the line had before its
      -- discount, and the difference shows as discount. A line written
      -- before this column has none stored: it is the list price when
      -- the line charged less, else what it charged — what the order
      -- screen and the invoice showed for it until now.
      update public.order_items
         -- RUN-ME-54: the quantity is the line's ordered quantity. A
         -- picked line stays picked, at the new quantity; a line not
         -- picked stays not picked. Unticking it later bills the new
         -- quantity, not the one it had before the edit.
         set picked_qty  = case when c ? 'qty' and v_line.picked_qty is not null
                                then (c->>'qty')::integer else picked_qty end,
             ordered_qty = case when c ? 'qty'
                                then (c->>'qty')::integer else ordered_qty end,
             unit_price  = case when c ? 'unit_price'
                                then (c->>'unit_price')::numeric else unit_price end,
             price_before_discount = case
               when c ? 'price_before_discount'
                 then (c->>'price_before_discount')::numeric
               when c ? 'unit_price'
                 then coalesce(v_line.price_before_discount,
                               greatest(v_line.unit_price,
                                        coalesce((select p.price from public.products p
                                                   where p.id = v_line.product_id), 0)))
               else price_before_discount end
       where id = v_line.id;

    elsif c->>'op' = 'set' then
      select p.id, p.sku, p.description, p.price, p.cost into v_product
      from public.products p
      where p.id = (c->>'product_id')::uuid;
      if not found then
        raise exception 'That product no longer exists.' using errcode = 'P0002';
      end if;
      -- RUN-ME-42: combos sell from the UAE only.
      if v_wh is not null then
        perform public.warehouse_stock_refuse_combo(v_product.id);
      end if;
      v_qty := coalesce((c->>'qty')::integer, 1);
      if v_qty <= 0 then
        raise exception 'A new line needs a quantity of at least 1.' using errcode = '22023';
      end if;
      if c ? 'price_before_discount' and (c->>'price_before_discount')::numeric < 0 then
        raise exception 'A price cannot be negative.' using errcode = '22023';
      end if;
      insert into public.order_items
        (order_id, product_id, sku, description, ordered_qty, picked_qty, unit_price, unit_cost,
         price_before_discount)
      values
        (p_order_id, v_product.id, v_product.sku, coalesce(v_product.description, v_product.sku),
         v_qty, case when v_past_pick then v_qty end,
         coalesce((c->>'unit_price')::numeric, v_product.price, 0), v_product.cost,
         (c->>'price_before_discount')::numeric);

    else
      raise exception 'Unknown change: %', c using errcode = '22023';
    end if;
  end loop;

  -- The shelf moves by the difference, but only once approval has
  -- taken the order's stock. Products sharing a shelf (RUN-ME-18)
  -- are one pool: checked together, written once, and the shared-
  -- stock trigger copies the figure to the rest of the group.
  if v_deducted and v_wh is not null then
    -- RUN-ME-42: an overseas order moves its warehouse's stock by the
    -- difference instead, shelf by shelf, refusing a raise the
    -- warehouse cannot cover.
    perform 1
    from public.products p
    where coalesce(p.stock_group_id, p.id) in (
      select coalesce(q.stock_group_id, q.id)
      from public.products q
      where q.id in (
        select i.product_id from public.order_items i where i.order_id = p_order_id
        union
        select b.key::uuid from jsonb_each_text(v_before) b
      )
    )
    order by p.id
    for update of p;

    for v_move in
      with d as (
        select a.product_id, sum(a.qty)::integer as delta
        from (
          select i.product_id, coalesce(i.picked_qty, i.ordered_qty, 0) as qty
            from public.order_items i
           where i.order_id = p_order_id and i.product_id is not null
          union all
          select b.key::uuid, -(b.value::integer) from jsonb_each_text(v_before) b
        ) a
        group by a.product_id
      )
      select min(p.id::text)::uuid as product_id, min(p.sku) as sku, sum(d.delta)::integer as need
      from d join public.products p on p.id = d.product_id
      where d.delta <> 0
      group by coalesce(p.stock_group_id, p.id)
    loop
      continue when v_move.need = 0;
      v_have := public.warehouse_shelf_qty(v_move.product_id, v_wh);
      -- RUN-ME-54: more than the warehouse holds empties it (0)
      -- instead of refusing the change.
      perform public.warehouse_shelf_write(v_move.product_id, v_wh, greatest(0, v_have - v_move.need));
    end loop;

  elsif v_deducted then
    -- RUN-ME-54: a raise the shelf cannot cover takes the shelf to 0
    -- instead of refusing (owner: 10 on the shelf, 12 picked -> 0).
    with d as (
      select a.product_id, sum(a.qty)::integer as delta
      from (
        select i.product_id, coalesce(i.picked_qty, i.ordered_qty, 0) as qty
          from public.order_items i
         where i.order_id = p_order_id and i.product_id is not null
        union all
        select b.key::uuid, -(b.value::integer) from jsonb_each_text(v_before) b
      ) a
      group by a.product_id
    ), m as (
      select min(p.id::text)::uuid as product_id, sum(d.delta) as need
      from d join public.products p on p.id = d.product_id
      where d.delta <> 0
      group by coalesce(p.stock_group_id, p.id)
    )
    update public.products p
       set stock_on_hand = greatest(0, p.stock_on_hand - m.need)
      from m
     where p.id = m.product_id
       and m.need <> 0
       and p.stock_on_hand is not null;
  end if;

  -- The totals, counted in fils and rounded once each, as
  -- lib/money.ts and Money.swift do: every line rounded, the lines
  -- added, the discount taken off, VAT rounded once on what is left.
  select coalesce(sum(round(i.unit_price * 100 * coalesce(i.picked_qty, i.ordered_qty, 0))), 0)::bigint
    into v_lines_fils
  from public.order_items i
  where i.order_id = p_order_id;

  if p_discount is not null then
    if p_discount < 0 then
      raise exception 'A discount cannot be negative.' using errcode = '22023';
    end if;
    v_disc_fils := round(p_discount * 100)::bigint;
  else
    select round(o.discount_amount * 100)::bigint into v_disc_fils
    from public.orders o where o.id = p_order_id;
  end if;
  if v_disc_fils > v_lines_fils then
    raise exception 'The discount (%) is more than the order is worth (%).',
      v_disc_fils / 100.0, v_lines_fils / 100.0
      using errcode = 'P0001';
  end if;

  -- The rate a manager set on this order (RUN-ME-38), else the
  -- customer's zone rate, else the default zone's, else the
  -- app-wide rate — orderVatRate in lib/orders-server.ts.
  select o.vat_rate_override into v_rate from public.orders o where o.id = p_order_id;
  if v_rate is null then
    select c.country_code into v_country from public.customers c where c.id = v_customer;
    select z.vat_rate into v_rate
    from public.zone_countries zc
    join public.zones z on z.id = zc.zone_id
    where zc.country_code = v_country
    limit 1;
    if v_rate is null then
      select z.vat_rate into v_rate from public.zones z order by z.is_default desc limit 1;
    end if;
    if v_rate is null then
      select s.vat_rate into v_rate from public.app_settings s limit 1;
    end if;
  end if;
  v_rate := coalesce(v_rate, 0.05);

  v_sub_fils := v_lines_fils - v_disc_fils;
  v_vat_fils := round(v_sub_fils * v_rate)::bigint;

  update public.orders
     set discount_amount = v_disc_fils / 100.0,
         subtotal        = v_sub_fils / 100.0,
         vat_amount      = v_vat_fils / 100.0,
         total           = (v_sub_fils + v_vat_fils) / 100.0,
         edited_at       = now(),
         edited_by_id    = v_user
   where id = p_order_id;
end;
$$;

revoke all on function public.manager_edit_order(uuid, jsonb, numeric) from public, anon;
grant execute on function public.manager_edit_order(uuid, jsonb, numeric) to authenticated;
