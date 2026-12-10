-- ============================================================
-- FGT Billing — RUN-ME-55: row security back on for the last
-- three tables that have it off.
--
--   customer_prices      "Use last prices" / the customer's old price
--   customer_discounts   the old remembered order discount (unused since 2026-09-21)
--   push_tokens          not used by either app yet
--
-- Paste the whole file into Supabase -> SQL Editor (the BILLING
-- project, not Falcon) -> Run. Safe to run more than once. It
-- runs as one transaction: if any step fails, nothing changes.
--
-- WHY
--
-- On 10 Dec 2026 a pg_tables check showed these three with row
-- security OFF; every other public table has it on. Two were
-- switched off on purpose on 5 Sep 2026
-- (scratchpad/customer-prices-rls-fix.sql) because they had row
-- security on and NO policies, so every read came back empty and
-- "Use last prices" showed the list price. The fix then was to
-- turn the protection off; the fix now is to turn it on WITH the
-- policies the apps need.
--
-- How exposed they are today: the public (anon) key is already
-- refused on all three — RUN-ME-13 took anon's access to the
-- whole schema away, and `npm run test:tenancy` (10 Dec) shows
-- HTTP 401 for each. So this is not an open door. It is the
-- second lock: with row security off, the only thing between the
-- public key and these rows is that one revoke, and any signed-in
-- account — including a Supabase Auth account that has no staff
-- row in public.users — can read and rewrite every customer's
-- remembered price.
--
-- WHAT THE APPS DO WITH EACH (checked in both codebases)
--
-- customer_prices
--   read   web  NewOrderSheet.tsx, OrderDetail.tsx  (browser, signed in)
--          iOS  NewOrderView.swift, ManagerDashboardView.swift
--   write  web  /api/orders/approve — upsert as the SIGNED-IN caller
--               (supabaseCaller), not the service key
--          iOS  AppDataManager.saveCustomerPrices — upsert, signed in
--   delete never
--   Anyone on staff opens the new-order sheet, so anyone on staff
--   reads; the upsert needs SELECT + INSERT + UPDATE on the row.
--
-- customer_discounts
--   Neither app reads or writes it since 2026-09-21 (the order
--   discount stays on its own order). 0 rows when last checked.
--   Kept readable by staff so an old phone build that still reads
--   it gets "no discount" rather than an error; only a manager or
--   admin may write, which is who wrote it when it was used.
--
-- push_tokens
--   Nothing in either app or any server route touches it (push is
--   local notifications today). Each user may see and manage only
--   their own device tokens, which is what registration would need.
--   Whatever eventually SENDS pushes must use the service key on
--   the server, which is not subject to row security.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 0. Preflight: stop here unless this is the BILLING database.
--
-- The first run (10 Dec) stopped with "function
-- public.current_app_user_id() does not exist" and changed
-- nothing. That function is created by earlier billing RUN-MEs,
-- so the likeliest cause is this file being pasted into another
-- project's SQL editor (Falcon). This check names the problem
-- instead, and the file no longer leans on that function at all
-- (step 0b makes its own two helpers).
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.customer_prices') is null
     or to_regclass('public.customer_discounts') is null
     or to_regclass('public.push_tokens') is null
     or to_regclass('public.orders') is null
     or not exists (select 1 from information_schema.columns
                     where table_schema = 'public' and table_name = 'users'
                       and column_name = 'auth_user_id') then
    raise exception 'This is not the FGT Billing database (customer_prices / customer_discounts / push_tokens / orders / users.auth_user_id not all found). Nothing was changed. Open the billing project in Supabase and run this file there.';
  end if;
end
$$;


-- ------------------------------------------------------------
-- 0b. Two small helpers for the policies below.
--
-- Who is signed in, as this app knows them: the active row in
-- public.users whose auth_user_id is the login. security definer
-- so the lookup is not itself filtered by row security on users;
-- empty search_path so nobody can substitute their own `users`.
-- Only signed-in users may call them.
-- ------------------------------------------------------------
create or replace function public.billing_staff_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select u.id
    from public.users u
   where u.auth_user_id = auth.uid()
     and u.is_active
   limit 1
$$;

create or replace function public.billing_staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select lower(u.role)
    from public.users u
   where u.auth_user_id = auth.uid()
     and u.is_active
   limit 1
$$;

revoke all on function public.billing_staff_id()   from public, anon;
revoke all on function public.billing_staff_role() from public, anon;
grant execute on function public.billing_staff_id()   to authenticated;
grant execute on function public.billing_staff_role() to authenticated;


-- ------------------------------------------------------------
-- 1. Nobody without a login, whatever else changes later.
--    (Already true via RUN-ME-13; restated per table so this file
--    stands on its own.)
-- ------------------------------------------------------------
revoke all on public.customer_prices    from anon;
revoke all on public.customer_discounts from anon;
revoke all on public.push_tokens        from anon;

-- Signed-in users keep the table privileges they have today; the
-- policies below decide which rows. (Supabase grants these to
-- authenticated by default; stated so a missing grant cannot turn
-- into an empty "Use last prices".)
grant select, insert, update on public.customer_prices    to authenticated;
grant select, insert, update on public.customer_discounts to authenticated;
grant select, insert, update, delete on public.push_tokens to authenticated;


-- ------------------------------------------------------------
-- 2. customer_prices — staff read; staff remember a price when an
--    order is approved. No delete policy: the apps never delete.
--
-- "Staff" = the login has an active row in public.users. That is
-- how the web app and the phone both resolve who you are; a bare
-- Supabase Auth account with no staff row, or a deactivated
-- user, gets nothing.
-- ------------------------------------------------------------
alter table public.customer_prices enable row level security;
alter table public.customer_prices force row level security;

drop policy if exists "staff read old prices" on public.customer_prices;
create policy "staff read old prices" on public.customer_prices
  for select to authenticated
  using ((select public.billing_staff_id()) is not null);

drop policy if exists "staff remember prices" on public.customer_prices;
create policy "staff remember prices" on public.customer_prices
  for insert to authenticated
  with check ((select public.billing_staff_id()) is not null);

drop policy if exists "staff update remembered prices" on public.customer_prices;
create policy "staff update remembered prices" on public.customer_prices
  for update to authenticated
  using      ((select public.billing_staff_id()) is not null)
  with check ((select public.billing_staff_id()) is not null);


-- ------------------------------------------------------------
-- 3. customer_discounts — staff read; manager or admin writes.
-- ------------------------------------------------------------
alter table public.customer_discounts enable row level security;
alter table public.customer_discounts force row level security;

drop policy if exists "staff read customer discounts" on public.customer_discounts;
create policy "staff read customer discounts" on public.customer_discounts
  for select to authenticated
  using ((select public.billing_staff_id()) is not null);

drop policy if exists "managers set customer discounts" on public.customer_discounts;
create policy "managers set customer discounts" on public.customer_discounts
  for all to authenticated
  using      ((select public.billing_staff_role()) in ('manager', 'admin'))
  with check ((select public.billing_staff_role()) in ('manager', 'admin'));


-- ------------------------------------------------------------
-- 4. push_tokens — your own device tokens only.
--
-- user_id has no foreign key, so it is not settled whether it
-- would hold the login id (auth.uid()) or the staff row id
-- (public.users.id). Both count as "yours".
-- ------------------------------------------------------------
alter table public.push_tokens enable row level security;
alter table public.push_tokens force row level security;

drop policy if exists "own push tokens" on public.push_tokens;
create policy "own push tokens" on public.push_tokens
  for all to authenticated
  using (
    user_id = (select auth.uid())
    or user_id = (select public.billing_staff_id())
  )
  with check (
    user_id = (select auth.uid())
    or user_id = (select public.billing_staff_id())
  );

commit;


-- ------------------------------------------------------------
-- 5. Check it worked — run after the above.
--
-- (a) Every public table should now say true / true:
-- ------------------------------------------------------------
select c.relname as table_name,
       c.relrowsecurity      as row_security,
       c.relforcerowsecurity as forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public'
   and c.relkind = 'r'
 order by c.relrowsecurity, c.relforcerowsecurity, c.relname;

-- (b) The policies on the three tables:
select tablename, policyname, cmd, roles
  from pg_policies
 where schemaname = 'public'
   and tablename in ('customer_prices', 'customer_discounts', 'push_tokens')
 order by tablename, policyname;

-- (c) From a terminal, nothing but the public key (each should
--     answer 401 or 42501, never rows):
--       npm run test:tenancy
--
-- (d) In the apps: open New Order for a customer who has been
--     billed before, tap "Use last prices" — the old prices should
--     fill in as before. Approve one order and open a new one for
--     the same customer: the approved price should be remembered.
--
-- UNDO, if any screen misbehaves (and say which screen):
--   alter table public.customer_prices    disable row level security;
--   alter table public.customer_discounts disable row level security;
--   alter table public.push_tokens        disable row level security;
