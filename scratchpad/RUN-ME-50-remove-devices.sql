-- ============================================================
-- FGT Billing — admins can remove a device from Planning → Devices.
--
-- Owner, 2026-11-30: "remove devices in the devices viewer."
--
-- Needs RUN-ME-48 (already run) underneath it.
--
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once.
--
-- What removing does:
--   - the device's row in tracked_devices goes, so it leaves the
--     list and the map;
--   - the route it recorded (location_points) is NOT touched —
--     routes are kept forever;
--   - if the app is opened on that device again, it reports in
--     and comes back on the list by itself.
--
-- Admins only, like reading. Nobody else can remove a device,
-- and no one who is not signed in can do anything at all.
-- ============================================================

alter table public.tracked_devices enable row level security;
alter table public.tracked_devices force row level security;

drop policy if exists "admins remove devices" on public.tracked_devices;
create policy "admins remove devices"
  on public.tracked_devices for delete to authenticated
  using (public.current_user_is_admin());

revoke all on public.tracked_devices from anon;
grant delete on public.tracked_devices to authenticated;


-- ------------------------------------------------------------
-- Check it worked. Every row should say OK.
-- ------------------------------------------------------------
select 'admins can remove a device' as item,
       case when exists (select 1 from pg_policies
                          where tablename = 'tracked_devices'
                            and policyname = 'admins remove devices'
                            and cmd = 'DELETE')
             and has_table_privilege('authenticated', 'public.tracked_devices', 'delete')
            then 'OK' else 'NOT SET UP' end as status
union all
select 'still nobody writes devices directly',
       case when not has_table_privilege('authenticated', 'public.tracked_devices', 'insert')
             and not has_table_privilege('authenticated', 'public.tracked_devices', 'update')
            then 'OK' else 'WRITABLE' end
union all
select 'signed-out callers get nothing',
       case when not has_table_privilege('anon', 'public.tracked_devices', 'select')
             and not has_table_privilege('anon', 'public.tracked_devices', 'delete')
            then 'OK' else 'OPEN' end
union all
select 'RLS forced',
       case when (select relrowsecurity and relforcerowsecurity from pg_class
                   where oid = 'public.tracked_devices'::regclass)
            then 'OK' else 'OFF' end;
