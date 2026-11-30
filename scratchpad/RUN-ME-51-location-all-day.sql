-- ============================================================
-- FGT Billing — device locations all day, and which devices are
-- allowed to record in the background.
--
-- Owner, 2026-11-30: "the location only tracks if the app is
-- open, make it background location detection … Like find my,
-- but we see their path. And change the timing to always
-- instead of 5am to 12pm."
--
-- 1. The window becomes the whole day (0 to 24). Every device
--    picks it up the next time it reports in. No app update needed
--    for that part.
-- 2. tracked_devices gets a location_access column. The new app
--    build sends the device's location permission with every batch
--    ("always", "when_in_use", "denied", "restricted",
--    "not_determined", plus "+reduced" when Precise Location is
--    off). Planning → Devices then shows which devices iOS stops
--    recording on when the app is closed. Only "always" keeps
--    recording after the phone is locked, put away or restarted.
--
-- Needs RUN-ME-48 (already run) underneath it. Nothing is
-- deleted. RLS is unchanged: admins read, nobody writes the
-- tables directly, and anybody who is not signed in gets nothing.
--
-- Paste the whole thing into Supabase -> SQL Editor -> Run.
-- Check the address bar says isdeheipdfmwzmmnnidr first.
-- Safe to run more than once.
-- ============================================================


-- ------------------------------------------------------------
-- 1. All day
-- ------------------------------------------------------------
create or replace function public.location_tracking_hours()
returns table (start_hour int, end_hour int)
language sql
stable
security invoker
set search_path = public
as $$
  -- 0 to 24 = the whole day. The app still records only while
  -- somebody is signed in.
  select 0, 24;
$$;

revoke all on function public.location_tracking_hours() from public, anon;
grant execute on function public.location_tracking_hours() to authenticated;


-- ------------------------------------------------------------
-- 2. Which permission each device has
-- ------------------------------------------------------------
alter table public.tracked_devices add column if not exists location_access text;

comment on column public.tracked_devices.location_access is
  'The location permission the app last reported: always | when_in_use | denied | restricted | not_determined, with +reduced when Precise Location is off. Only always records in the background.';

alter table public.tracked_devices enable row level security;
alter table public.tracked_devices force row level security;


-- ------------------------------------------------------------
-- 3. log_location_points stores it
--
-- RUN-ME-48's function with one more field. The old app build
-- does not send location_access. It stays null for those devices
-- and the rest works as before.
-- ------------------------------------------------------------
create or replace function public.log_location_points(p_points jsonb, p_device jsonb default null)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  me     uuid := public.current_app_user_id();
  dev    uuid;
  added  int := 0;
  latest record;
begin
  if me is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if p_points is null or jsonb_typeof(p_points) <> 'array' then
    raise exception 'p_points must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_points) > 1000 then
    raise exception 'At most 1,000 points per call' using errcode = '22023';
  end if;

  if p_device is not null and jsonb_typeof(p_device) = 'object' then
    begin
      dev := (p_device->>'id')::uuid;
    exception when others then
      dev := null;
    end;
  end if;

  insert into public.location_points (user_id, recorded_at, latitude, longitude, accuracy_m, speed_mps, device_id)
  select me,
         (p->>'recorded_at')::timestamptz,
         (p->>'latitude')::double precision,
         (p->>'longitude')::double precision,
         nullif(p->>'accuracy_m', '')::real,
         nullif(p->>'speed_mps', '')::real,
         dev
    from jsonb_array_elements(p_points) as p
   where (p->>'recorded_at')::timestamptz <= now() + interval '10 minutes'
     and (p->>'latitude')::double precision  between -90  and 90
     and (p->>'longitude')::double precision between -180 and 180
  on conflict (user_id, recorded_at) do nothing;
  get diagnostics added = row_count;

  if dev is not null then
    select (p->>'recorded_at')::timestamptz        as at,
           (p->>'latitude')::double precision      as lat,
           (p->>'longitude')::double precision     as lon,
           nullif(p->>'accuracy_m', '')::real      as acc
      into latest
      from jsonb_array_elements(p_points) as p
     where (p->>'recorded_at')::timestamptz <= now() + interval '10 minutes'
     order by (p->>'recorded_at')::timestamptz desc
     limit 1;

    insert into public.tracked_devices as d
           (device_id, user_id, platform, model, device_name, app_version, location_access,
            last_seen_at, last_fix_at, last_latitude, last_longitude, last_accuracy_m)
    values (dev, me,
            left(p_device->>'platform', 20), left(p_device->>'model', 40),
            left(p_device->>'name', 80), left(p_device->>'app_version', 20),
            left(p_device->>'location_access', 30), now(),
            latest.at, latest.lat, latest.lon, latest.acc)
    on conflict (device_id) do update
       set user_id         = excluded.user_id,
           platform        = coalesce(excluded.platform, d.platform),
           model           = coalesce(excluded.model, d.model),
           device_name     = coalesce(excluded.device_name, d.device_name),
           app_version     = coalesce(excluded.app_version, d.app_version),
           -- An older build sends nothing. That says nothing about the
           -- permission, so the last known value is kept.
           location_access = coalesce(excluded.location_access, d.location_access),
           last_seen_at    = now(),
           -- Only ever moves forward: a late, older batch does not
           -- put the device back where it was an hour ago.
           last_fix_at     = case when excluded.last_fix_at is not null and (d.last_fix_at is null or excluded.last_fix_at > d.last_fix_at) then excluded.last_fix_at     else d.last_fix_at     end,
           last_latitude   = case when excluded.last_fix_at is not null and (d.last_fix_at is null or excluded.last_fix_at > d.last_fix_at) then excluded.last_latitude   else d.last_latitude   end,
           last_longitude  = case when excluded.last_fix_at is not null and (d.last_fix_at is null or excluded.last_fix_at > d.last_fix_at) then excluded.last_longitude  else d.last_longitude  end,
           last_accuracy_m = case when excluded.last_fix_at is not null and (d.last_fix_at is null or excluded.last_fix_at > d.last_fix_at) then excluded.last_accuracy_m else d.last_accuracy_m end;
  end if;

  return added;
end;
$$;

revoke all on function public.log_location_points(jsonb, jsonb) from public, anon;
grant execute on function public.log_location_points(jsonb, jsonb) to authenticated;


-- ------------------------------------------------------------
-- Check it worked. Every row should say OK.
-- ------------------------------------------------------------
select 'hours are all day' as item,
       case when (select start_hour = 0 and end_hour = 24 from public.location_tracking_hours())
            then 'OK' else 'NOT YET' end as status
union all
select 'tracked_devices has location_access',
       case when exists (select 1 from information_schema.columns
                          where table_schema = 'public' and table_name = 'tracked_devices'
                            and column_name = 'location_access')
            then 'OK' else 'MISSING' end
union all
select 'log_location_points stores it',
       case when pg_get_functiondef('public.log_location_points(jsonb, jsonb)'::regprocedure) like '%location_access%'
            then 'OK' else 'OLD VERSION' end
union all
select 'tracked_devices still admins only (RLS forced)',
       case when (select relrowsecurity and relforcerowsecurity from pg_class
                   where oid = 'public.tracked_devices'::regclass)
             and not has_table_privilege('anon', 'public.tracked_devices', 'select')
             and not has_table_privilege('authenticated', 'public.tracked_devices', 'insert')
            then 'OK' else 'CHECK' end;
