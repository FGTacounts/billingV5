import { NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { supabaseCaller } from "@/lib/supabase/server";
import { t } from "@/lib/i18n";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every iPhone, iPad and Mac the app runs on, who last used it, and where it
// last was (owner, 2026-11-27: "i should be able to check where the device
// is … give the data only to the admin and not the manager"). The app keeps
// public.tracked_devices up to date through log_location_points (RUN-ME-48);
// this only reads it.
//
// Admins only — and an admin who signed in through the Salesman or Warehouse
// door is that role for the session (lib/auth.ts), so gets a 403 here too.
// RLS says admins only as well.
//
// Until RUN-ME-48 has been run the table is not there: `available: false`,
// and the page leaves the section out.

interface DeviceRow {
  device_id: string;
  user_id: string | null;
  platform: string | null;
  model: string | null;
  device_name: string | null;
  app_version: string | null;
  last_seen_at: string;
  last_fix_at: string | null;
  last_latitude: number | null;
  last_longitude: number | null;
  last_accuracy_m: number | null;
  location_access?: string | null;
  users?: { full_name: string | null; role: string | null } | { full_name: string | null; role: string | null }[] | null;
}

function isMissingTable(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  if (error.code === "42P01" || error.code === "PGRST205" || error.code === "PGRST200") return true;
  return /tracked_devices/i.test(error.message ?? "") && /does not exist|schema cache/i.test(error.message ?? "");
}

export async function GET() {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: t("common.notSignedIn") }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: t("planning.devicesAdminOnly") }, { status: 403 });

  // A handful of devices — one read, no paging needed. Newest first.
  // location_access arrives with RUN-ME-51; until it is run, the same read
  // without it.
  const columns =
    "device_id, user_id, platform, model, device_name, app_version, last_seen_at, last_fix_at, last_latitude, last_longitude, last_accuracy_m, users(full_name, role)";
  const read = (select: string) =>
    supabaseCaller().from("tracked_devices").select(select).order("last_seen_at", { ascending: false }).limit(500);
  let { data, error } = await read(`${columns}, location_access`);
  if (error && (error.code === "42703" || /location_access/i.test(error.message ?? ""))) {
    ({ data, error } = await read(columns));
  }

  if (error) {
    if (isMissingTable(error)) return NextResponse.json({ available: false, devices: [] });
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  const devices = ((data ?? []) as unknown as DeviceRow[]).map((d) => {
    const person = Array.isArray(d.users) ? d.users[0] : d.users;
    return {
      deviceId: d.device_id,
      userId: d.user_id,
      userName: person?.full_name ?? null,
      userRole: person?.role ?? null,
      platform: d.platform,
      model: d.model,
      name: d.device_name,
      appVersion: d.app_version,
      lastSeenAt: d.last_seen_at,
      lastFixAt: d.last_fix_at,
      lat: d.last_latitude,
      lon: d.last_longitude,
      acc: d.last_accuracy_m,
      locationAccess: d.location_access ?? null,
    };
  });
  return NextResponse.json({ available: true, devices });
}

// Remove a device from the list (owner, 2026-11-30: "remove devices in the
// devices viewer"). Only its tracked_devices row goes: the route it recorded
// stays (routes are kept forever), and if the app is opened on it again it
// reports in and comes back by itself. Admins only, here and in RLS
// (RUN-ME-50). Until RUN-ME-50 is run the table refuses the delete (42501).
export async function DELETE(req: Request) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: t("common.notSignedIn") }, { status: 401 });
  if (user.role !== "admin") return NextResponse.json({ error: t("planning.devicesAdminOnly") }, { status: 403 });

  const deviceId = new URL(req.url).searchParams.get("deviceId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(deviceId)) {
    return NextResponse.json({ error: t("planning.devicesRemoveFailed") }, { status: 400 });
  }

  const { data, error } = await supabaseCaller()
    .from("tracked_devices")
    .delete()
    .eq("device_id", deviceId)
    .select("device_id");

  if (error) {
    if (error.code === "42501") {
      return NextResponse.json({ error: t("planning.devicesRemoveNotReady") }, { status: 403 });
    }
    return NextResponse.json({ error: error.message }, { status: 400 });
  }
  // Nothing removed and no error: RLS hid the row, or it was already gone.
  // Either way it is not on the list any more, which is what was asked.
  return NextResponse.json({ removed: (data ?? []).length });
}
