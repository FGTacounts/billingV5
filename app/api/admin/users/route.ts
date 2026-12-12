import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { t } from "@/lib/i18n";

export const runtime = "nodejs";

// Manager/Admin-only: create a Salesman/Warehouse/Manager/Admin account.
// Supabase Auth needs an email internally, so we map username -> a
// synthetic address (§4) and never surface "email" in the UI.
//
// The Admin role is above Manager (§Global: "The admin is the user who is
// in control of everything... the manager can not control the admin") — a
// Manager can create/manage Salesman/Warehouse/Manager accounts, but only
// an existing Admin can grant Admin access to anyone, including themselves.
export async function POST(req: NextRequest) {
  const caller = await getAppUser();
  if (!caller || (caller.role !== "manager" && caller.role !== "admin")) {
    return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
  }

  const { username, name, password, role, phone } = await req.json();
  if (!username || !name || !password || !role) {
    return NextResponse.json({ error: t("settings.userFieldsRequired") }, { status: 400 });
  }
  if (!["salesman", "manager", "warehouse", "admin"].includes(role)) {
    return NextResponse.json({ error: t("settings.invalidRole") }, { status: 400 });
  }
  if (role === "admin" && caller.role !== "admin") {
    return NextResponse.json({ error: t("settings.onlyAdminCanGrantAdmin") }, { status: 403 });
  }

  let admin;
  try {
    admin = supabaseAdmin();
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 501 });
  }

  const email = `${username}@fgtbilling.internal`;
  const { data: authUser, error: authErr } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (authErr || !authUser.user) {
    return NextResponse.json({ error: authErr?.message ?? t("settings.failedToCreateAccount") }, { status: 400 });
  }

  const { data: row, error: rowErr } = await admin
    .from("users")
    .insert({
      auth_user_id: authUser.user.id,
      username,
      full_name: name,
      role,
      is_active: true,
      email,
    })
    .select("id, username, full_name, role, is_active")
    .single();

  if (rowErr) {
    await admin.auth.admin.deleteUser(authUser.user.id);
    return NextResponse.json({ error: rowErr.message }, { status: 400 });
  }

  // Saved after the account exists, so a database without the phone column
  // still creates the user; the number can be added once it has the column.
  if (typeof phone === "string" && phone.trim()) {
    const { error: phoneErr } = await admin.from("users").update({ phone: phone.trim() }).eq("id", row.id);
    if (phoneErr) {
      return NextResponse.json({ user: row, warning: t("settings.phoneColumnMissing") });
    }
  }

  return NextResponse.json({ user: row });
}
