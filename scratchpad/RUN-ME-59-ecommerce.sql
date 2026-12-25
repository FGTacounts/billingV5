-- ============================================================
-- FGT Billing — the E-commerce tab: Amazon and noon.
--
-- Owner, 2026-12-25: "Products go to amazon/noon seller and FBA.
-- the products billed here are removed from the stock. Sales are not
-- added until the end of the month or whenever the manager does it ...
-- the prices received changes almost every order. We are doing this
-- to be able to track stock and proper sales". Asked how the sales
-- should be recorded: "As an invoice". VAT: "No, add VAT on top".
--
-- One new table, ecommerce_lines: one row per product billed to
-- Amazon or noon (Seller, or fulfilled by them: FBA / FBN).
-- Managers and admins only. Nobody writes it directly; these do:
--
--   ecommerce_bill       bills products: the stock comes off the shelf
--                        at once. Nothing is a sale yet. Also takes the
--                        received amounts of an uploaded month sheet,
--                        in the same transaction.
--   ecommerce_put_back   pieces that came back, did not sell, or were
--                        billed by mistake go back on the shelf.
--   ecommerce_add_sales  turns lines with a received amount into ONE
--                        approved, numbered invoice. The stock is not
--                        taken again. Fewer sold than billed: the rest
--                        stays waiting.
--   ecommerce_undo_sales takes such an invoice back: it goes to the
--                        Trash and its lines wait again. No stock moves.
--   ecommerce_months     what each month holds, for the month list.
--
-- "received" is the whole line's amount after the marketplace's cuts,
-- before VAT. The invoice adds the customer's VAT rate on top.
--
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once. Changes no existing row.
-- ============================================================

begin;

do $$
begin
  if to_regprocedure('public.current_user_is_admin()') is null
     or to_regprocedure('public.current_app_user_id()') is null
     or to_regprocedure('public.assign_invoice_number(uuid)') is null
     or to_regclass('public.zone_countries') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'orders'
                       and column_name = 'billed_at_manual')
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'order_items'
                       and column_name = 'price_before_discount')
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'products'
                       and column_name = 'stock_group_id') then
    raise exception 'Wrong database, or an earlier RUN-ME is missing. Check the address bar says isdeheipdfmwzmmnnidr.';
  end if;
end;
$$;

-- ------------------------------------------------------------
-- 1. The table
-- ------------------------------------------------------------
create table if not exists public.ecommerce_lines (
  id          uuid primary key default gen_random_uuid(),
  -- The number on the exported sheet that brings a received amount
  -- back to its line.
  line_no     bigint generated always as identity unique,
  marketplace text not null check (marketplace in ('amazon', 'noon')),
  channel     text not null check (channel in ('seller', 'fulfilled')),
  billed_on   date not null,
  product_id  uuid references public.products(id) on delete set null,
  sku         text not null,
  description text not null,
  qty         integer not null check (qty > 0),
  order_ref   text,
  note        text,
  received    numeric(12,2) check (received >= 0),
  sold_qty    integer check (sold_qty > 0 and sold_qty <= qty),
  unit_cost   numeric,
  order_id    uuid references public.orders(id) on delete set null,
  sold_at     timestamptz,
  removed_at  timestamptz,
  removed_by  uuid references public.users(id),
  billed_by   uuid references public.users(id),
  created_at  timestamptz not null default now()
);

comment on table public.ecommerce_lines is
  'Products billed to Amazon / noon. Stock leaves when the row is made; the sale is the invoice in order_id. Waiting = sold_at and removed_at both null. Written only by the ecommerce_* functions.';
comment on column public.ecommerce_lines.received is
  'What the marketplace paid for the whole line, after its cuts, before VAT.';
comment on column public.ecommerce_lines.sold_qty is
  'Pieces sold, when fewer than qty. Null = all of them.';
comment on column public.ecommerce_lines.unit_cost is
  'products.cost on the day the stock left.';

create index if not exists ecommerce_lines_month_idx
  on public.ecommerce_lines (marketplace, channel, billed_on);
create index if not exists ecommerce_lines_order_idx
  on public.ecommerce_lines (order_id) where order_id is not null;
create index if not exists ecommerce_lines_product_idx
  on public.ecommerce_lines (product_id);

alter table public.ecommerce_lines enable row level security;
alter table public.ecommerce_lines force row level security;

revoke all on public.ecommerce_lines from public, anon, authenticated;
grant select on public.ecommerce_lines to authenticated;
grant all on public.ecommerce_lines to service_role;

drop policy if exists "managers read ecommerce lines" on public.ecommerce_lines;
create policy "managers read ecommerce lines"
  on public.ecommerce_lines for select to authenticated
  using ((select public.current_role_is('manager')) or (select public.current_user_is_admin()));

-- ------------------------------------------------------------
-- 2. Inside helpers. Nobody calls these directly.
-- ------------------------------------------------------------
create or replace function public.ecommerce_manager_only()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.current_role_is('manager') or public.current_user_is_admin()) then
    raise exception 'Only a manager can use the E-commerce tab.' using errcode = '42501';
  end if;
end;
$$;

revoke all on function public.ecommerce_manager_only() from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. Billing
--
-- p_rows:     [{"product_id","qty","billed_on","order_ref","note","received"}, ...]
-- p_received: [{"id","received","sold_qty"}, ...]  lines already billed
--
-- The shelf rules are approve_order_take_stock's (RUN-ME-35):
-- products sharing a shelf draw from one figure; a shelf with no
-- count is neither checked nor written; billing anyway takes a short
-- shelf to zero. All of it happens, or none of it.
-- ------------------------------------------------------------
create or replace function public.ecommerce_bill(
  p_marketplace text,
  p_channel     text,
  p_rows        jsonb,
  p_received    jsonb default '[]'::jsonb,
  p_allow_short boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user  uuid := public.current_app_user_id();
  v_today date := (now() at time zone 'Asia/Dubai')::date;
  v_rows  jsonb := coalesce(p_rows, '[]'::jsonb);
  v_short jsonb;
  v_n     integer;
  v_set   integer := 0;
  r       record;
begin
  perform public.ecommerce_manager_only();

  if exists (select 1 from jsonb_array_elements(v_rows) e(v)
              where coalesce((e.v->>'qty')::integer, 0) < 1) then
    raise exception 'Quantity must be 1 or more.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_rows) e(v)
              where (e.v->>'billed_on') is null or (e.v->>'billed_on')::date > v_today) then
    raise exception 'The date must be today or earlier.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(v_rows) e(v)
              where not exists (select 1 from public.products p where p.id = (e.v->>'product_id')::uuid)) then
    raise exception 'Product not found.' using errcode = 'P0002';
  end if;

  -- Every shelf this draws on, locked in one fixed order.
  perform 1
  from public.products p
  where coalesce(p.stock_group_id, p.id) in (
    select coalesce(q.stock_group_id, q.id)
    from jsonb_array_elements(v_rows) e(v)
    join public.products q on q.id = (e.v->>'product_id')::uuid
  )
  order by p.id
  for update of p;

  select coalesce(jsonb_agg(jsonb_build_object('sku', n.sku, 'need', n.need, 'have', n.have)
                            order by n.sku), '[]'::jsonb)
    into v_short
  from (
    select min(p.sku) as sku,
           sum((e.v->>'qty')::integer)::integer as need,
           greatest(0, max(p.stock_on_hand)) as have
    from jsonb_array_elements(v_rows) e(v)
    join public.products p on p.id = (e.v->>'product_id')::uuid
    group by coalesce(p.stock_group_id, p.id)
    having max(p.stock_on_hand) is not null
  ) n
  where n.need > n.have;

  if jsonb_array_length(v_short) > 0 and not coalesce(p_allow_short, false) then
    return jsonb_build_object('result', 'short', 'short', v_short);
  end if;

  insert into public.ecommerce_lines
    (marketplace, channel, billed_on, product_id, sku, description, qty,
     order_ref, note, received, unit_cost, billed_by)
  select p_marketplace, p_channel, (e.v->>'billed_on')::date, p.id, p.sku,
         coalesce(p.description, p.sku), (e.v->>'qty')::integer,
         nullif(btrim(e.v->>'order_ref'), ''), nullif(btrim(e.v->>'note'), ''),
         (e.v->>'received')::numeric, nullif(greatest(p.cost, 0), 0), v_user
  from jsonb_array_elements(v_rows) with ordinality e(v, ord)
  join public.products p on p.id = (e.v->>'product_id')::uuid
  order by e.ord;
  get diagnostics v_n = row_count;

  -- One write per shelf; the shared-stock and combo triggers do the rest.
  update public.products p
     set stock_on_hand = greatest(0, p.stock_on_hand - n.need)
    from (
      select min(q.id::text)::uuid as product_id,
             sum((e.v->>'qty')::integer)::integer as need
      from jsonb_array_elements(v_rows) e(v)
      join public.products q on q.id = (e.v->>'product_id')::uuid
      group by coalesce(q.stock_group_id, q.id)
    ) n
   where p.id = n.product_id
     and p.stock_on_hand is not null;

  for r in
    select (e.v->>'id')::uuid as id, (e.v->>'received')::numeric as received,
           (e.v->>'sold_qty')::integer as sold_qty
    from jsonb_array_elements(coalesce(p_received, '[]'::jsonb)) e(v)
    order by 1
  loop
    if r.received < 0 then
      raise exception 'A received amount cannot be negative.' using errcode = '22023';
    end if;
    update public.ecommerce_lines l
       set received = r.received,
           -- All of them is stored as null, so putting pieces back
           -- later cannot leave a stale count behind.
           sold_qty = nullif(r.sold_qty, l.qty)
     where l.id = r.id
       and l.marketplace = p_marketplace and l.channel = p_channel
       and l.sold_at is null and l.removed_at is null;
    if not found then
      raise exception 'A line is no longer waiting. Refresh and try again.' using errcode = 'P0001';
    end if;
    v_set := v_set + 1;
  end loop;

  return jsonb_build_object('result', 'ok', 'billed', v_n, 'received', v_set);
end;
$$;

revoke all on function public.ecommerce_bill(text, text, jsonb, jsonb, boolean) from public, anon;
grant execute on function public.ecommerce_bill(text, text, jsonb, jsonb, boolean) to authenticated;

-- ------------------------------------------------------------
-- 4. Back on the shelf: returned, not sold, or billed by mistake
-- ------------------------------------------------------------
create or replace function public.ecommerce_put_back(p_line uuid, p_qty integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line public.ecommerce_lines%rowtype;
begin
  perform public.ecommerce_manager_only();

  select * into v_line from public.ecommerce_lines where id = p_line for update;
  if not found or v_line.sold_at is not null or v_line.removed_at is not null then
    raise exception 'A line is no longer waiting. Refresh and try again.' using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty < 1 or p_qty > v_line.qty then
    raise exception 'Enter a quantity from 1 to %.', v_line.qty using errcode = '22023';
  end if;

  if p_qty = v_line.qty then
    update public.ecommerce_lines
       set removed_at = now(), removed_by = public.current_app_user_id()
     where id = p_line;
  else
    update public.ecommerce_lines
       set qty = qty - p_qty,
           sold_qty = case when sold_qty < qty - p_qty then sold_qty end
     where id = p_line;
  end if;

  update public.products
     set stock_on_hand = stock_on_hand + p_qty
   where id = v_line.product_id and stock_on_hand is not null;

  return jsonb_build_object('left', v_line.qty - p_qty);
end;
$$;

revoke all on function public.ecommerce_put_back(uuid, integer) from public, anon;
grant execute on function public.ecommerce_put_back(uuid, integer) to authenticated;

-- ------------------------------------------------------------
-- 5. Add sales: one approved, numbered invoice
-- ------------------------------------------------------------
create or replace function public.ecommerce_add_sales(
  p_lines    uuid[],
  p_customer uuid,
  p_salesman uuid,
  p_date     date,
  p_note     text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user      uuid := public.current_app_user_id();
  v_today     date := (now() at time zone 'Asia/Dubai')::date;
  v_ids       uuid[];
  v_order     uuid;
  v_country   text;
  v_rate      numeric;
  v_sub_fils  bigint;
  v_vat_fils  bigint;
  v_number    text;
begin
  perform public.ecommerce_manager_only();

  if p_date is null or p_date > v_today then
    raise exception 'The date must be today or earlier.' using errcode = '22023';
  end if;
  select c.country_code into v_country from public.customers c where c.id = p_customer;
  if not found then
    raise exception 'Pick the customer the invoice is for.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.users u where u.id = p_salesman) then
    raise exception 'Pick the salesperson the sales belong to.' using errcode = '22023';
  end if;

  select array_agg(distinct x) into v_ids from unnest(p_lines) x;
  if v_ids is null then
    raise exception 'There is nothing to add.' using errcode = '22023';
  end if;
  perform 1 from public.ecommerce_lines l where l.id = any(v_ids) order by l.id for update;

  -- A second press, or another manager, finds them already sold.
  if (select count(*) from public.ecommerce_lines l
       where l.id = any(v_ids) and l.sold_at is null and l.removed_at is null
         and l.received is not null) <> cardinality(v_ids) then
    raise exception 'A line is no longer waiting. Refresh and try again.' using errcode = 'P0001';
  end if;
  if (select count(distinct (l.marketplace, l.channel)) from public.ecommerce_lines l
       where l.id = any(v_ids)) > 1 then
    raise exception 'One invoice holds one marketplace and one channel.' using errcode = '22023';
  end if;

  -- Fewer sold than billed: the rest becomes a waiting line of its own.
  -- Its stock has already left, so none moves.
  insert into public.ecommerce_lines
    (marketplace, channel, billed_on, product_id, sku, description, qty,
     order_ref, note, unit_cost, billed_by)
  select l.marketplace, l.channel, l.billed_on, l.product_id, l.sku, l.description,
         l.qty - l.sold_qty, l.order_ref, l.note, l.unit_cost, l.billed_by
  from public.ecommerce_lines l
  where l.id = any(v_ids) and l.sold_qty < l.qty
  order by l.line_no;
  update public.ecommerce_lines l
     set qty = l.sold_qty, sold_qty = null
   where l.id = any(v_ids) and l.sold_qty < l.qty;

  -- VAT on top, at the customer's rate: the same order of choice as
  -- manager_edit_order and lib/orders-server.ts.
  select z.vat_rate into v_rate
  from public.zone_countries zc join public.zones z on z.id = zc.zone_id
  where zc.country_code = v_country limit 1;
  if v_rate is null then
    select z.vat_rate into v_rate from public.zones z order by z.is_default desc limit 1;
  end if;
  if v_rate is null then
    select s.vat_rate into v_rate from public.app_settings s limit 1;
  end if;
  v_rate := coalesce(v_rate, 0.05);

  select sum(round(l.received * 100))::bigint into v_sub_fils
  from public.ecommerce_lines l where l.id = any(v_ids);
  v_vat_fils := round(v_sub_fils * v_rate)::bigint;

  -- Born approved. A date set by hand sticks (RUN-ME-27).
  insert into public.orders
    (status, customer_id, salesman_id, manager_note, subtotal, vat_amount, total,
     billed_at, billed_at_manual)
  values
    ('approved', p_customer, p_salesman, nullif(btrim(p_note), ''),
     v_sub_fils / 100.0, v_vat_fils / 100.0, (v_sub_fils + v_vat_fils) / 100.0,
     case when p_date = v_today then now()
          else (p_date + time '12:00') at time zone 'Asia/Dubai' end,
     true)
  returning id into v_order;

  -- One invoice line per product. A unit price is whole fils, and the
  -- amount rarely divides evenly, so the pieces that carry the odd fil
  -- are a second line: 177.70 for 6 = 4 at 29.62 + 2 at 29.61. The lines
  -- add up to exactly what was received.
  with g as (
    select l.product_id, l.sku, min(l.description) as description,
           sum(l.qty)::integer as qty,
           sum(round(l.received * 100))::bigint as fils,
           sum(l.unit_cost * l.qty) / nullif(sum(l.qty) filter (where l.unit_cost is not null), 0) as unit_cost
    from public.ecommerce_lines l
    where l.id = any(v_ids)
    group by l.product_id, l.sku
  ), s as (
    select g.*, g.fils / g.qty as base, (g.fils % g.qty)::integer as odd from g
  ), t as (
    select product_id, sku, description, unit_cost, odd as qty, base + 1 as price_fils from s where odd > 0
    union all
    select product_id, sku, description, unit_cost, qty - odd, base from s
  )
  insert into public.order_items
    (order_id, product_id, sku, description, ordered_qty, picked_qty,
     unit_price, price_before_discount, unit_cost)
  select v_order, t.product_id, t.sku, t.description, t.qty, t.qty,
         t.price_fils / 100.0, t.price_fils / 100.0, round(t.unit_cost, 2)
  from t
  order by t.sku, t.price_fils desc;

  update public.ecommerce_lines
     set order_id = v_order, sold_at = now()
   where id = any(v_ids);

  insert into public.order_status_log (order_id, changed_by, changed_at)
  values (v_order, v_user, now());

  v_number := public.assign_invoice_number(v_order);

  return jsonb_build_object(
    'order_id', v_order, 'invoice_number', v_number,
    'subtotal', v_sub_fils / 100.0, 'vat_amount', v_vat_fils / 100.0,
    'total', (v_sub_fils + v_vat_fils) / 100.0);
end;
$$;

revoke all on function public.ecommerce_add_sales(uuid[], uuid, uuid, date, text) from public, anon;
grant execute on function public.ecommerce_add_sales(uuid[], uuid, uuid, date, text) to authenticated;

-- ------------------------------------------------------------
-- 6. Undo: the invoice to the Trash, its lines waiting again
--
-- Deleting the invoice in Orders instead puts its stock back on the
-- shelf, as deleting any invoice does. Here the pieces are still with
-- the marketplace, so no stock moves. The order is trashed as a
-- pending one: restoring it later cannot take the stock a second time.
-- ------------------------------------------------------------
create or replace function public.ecommerce_undo_sales(p_order uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status  text;
  v_deleted timestamptz;
  v_n       integer;
begin
  perform public.ecommerce_manager_only();

  select o.status::text, o.deleted_at into v_status, v_deleted
  from public.orders o where o.id = p_order for update;
  if not exists (select 1 from public.ecommerce_lines l where l.order_id = p_order) then
    raise exception 'This invoice did not come from the E-commerce tab.' using errcode = 'P0002';
  end if;
  if v_status <> 'approved' or v_deleted is not null then
    raise exception 'This invoice was changed in Orders, so it cannot be undone here.' using errcode = 'P0001';
  end if;
  -- An edit in Orders that changed a quantity has already moved stock.
  if exists (
    select 1
    from (select l.sku, sum(l.qty) as qty from public.ecommerce_lines l
           where l.order_id = p_order group by l.sku) a
    full join (select i.sku, sum(coalesce(i.picked_qty, i.ordered_qty, 0)) as qty
                 from public.order_items i where i.order_id = p_order group by i.sku) b
      on b.sku = a.sku
    where a.qty is distinct from b.qty
  ) then
    raise exception 'The quantities on this invoice were changed in Orders, so it cannot be undone here.'
      using errcode = 'P0001';
  end if;

  delete from public.payment_orders where order_id = p_order;

  update public.orders
     set status = 'cancelled', deleted_at = now(),
         deleted_by = public.current_app_user_id(), deleted_from_status = 'pending'
   where id = p_order;

  update public.ecommerce_lines
     set order_id = null, sold_at = null
   where order_id = p_order;
  get diagnostics v_n = row_count;

  return jsonb_build_object('lines', v_n);
end;
$$;

revoke all on function public.ecommerce_undo_sales(uuid) from public, anon;
grant execute on function public.ecommerce_undo_sales(uuid) to authenticated;

-- ------------------------------------------------------------
-- 7. The month list. Runs as the caller, so the table's own rule applies.
-- ------------------------------------------------------------
create or replace function public.ecommerce_months()
returns table (marketplace text, channel text, month text, lines integer, waiting integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.marketplace, l.channel, to_char(l.billed_on, 'YYYY-MM'),
         count(*)::integer, (count(*) filter (where l.sold_at is null))::integer
  from public.ecommerce_lines l
  where l.removed_at is null
  group by 1, 2, 3
  order by 3 desc;
$$;

revoke all on function public.ecommerce_months() from public, anon;
grant execute on function public.ecommerce_months() to authenticated;

commit;

-- Tell the API about the new table and functions straight away.
notify pgrst, 'reload schema';

-- ------------------------------------------------------------
-- Check it worked. Every row should say OK.
-- ------------------------------------------------------------
select 'ecommerce_lines, forced row security' as item,
       case when exists (select 1 from pg_class
                          where oid = 'public.ecommerce_lines'::regclass
                            and relrowsecurity and relforcerowsecurity)
            then 'OK' else 'MISSING' end as status
union all
select 'nobody writes it directly',
       case when not has_table_privilege('authenticated', 'public.ecommerce_lines', 'INSERT, UPDATE, DELETE')
             and not has_table_privilege('anon', 'public.ecommerce_lines', 'SELECT')
            then 'OK' else 'STILL OPEN' end
union all
select f.name,
       case when exists (select 1 from pg_proc where proname = f.name) then 'OK' else 'MISSING' end
  from (values ('ecommerce_bill'), ('ecommerce_put_back'), ('ecommerce_add_sales'),
               ('ecommerce_undo_sales'), ('ecommerce_months')) f(name);
