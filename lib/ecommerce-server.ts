import "server-only";
import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getAppUser } from "@/lib/auth";
import { fetchAllPages } from "@/lib/paging";
import { t } from "@/lib/i18n";
import { monthDays, type Channel, type EcommerceLine, type Marketplace } from "@/lib/ecommerce";
import type { AppUser } from "@/lib/types/db";

// Shared by the app/api/ecommerce routes. Everything runs as the caller: the
// table and its functions (RUN-ME-59) check for a manager themselves.

export async function ecommerceManager(): Promise<AppUser | null> {
  const user = await getAppUser();
  return user && (user.role === "manager" || user.role === "admin") ? user : null;
}

export function refused() {
  return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
}

interface DbError {
  code?: string;
  message: string;
}

/** The table or a function is not there: RUN-ME-59 has not been run. */
export function notSetUp(error: DbError): boolean {
  return ["42P01", "PGRST205", "PGRST202"].includes(error.code ?? "");
}

export function dbError(error: DbError) {
  return NextResponse.json(
    { error: notSetUp(error) ? t("ecommerce.notEnabled") : error.message },
    { status: 400 }
  );
}

// No unit_cost: nothing on the page shows it.
const LINE_COLUMNS =
  "id, line_no, billed_on, product_id, sku, description, qty, order_ref, note, received, sold_qty, sold_at, " +
  "order:orders(id, invoice_number, status, deleted_at, billed_at, subtotal, vat_amount, total)";

/** Every line of one month still billed there, newest first. Throws the database's error. */
export async function monthLines(
  supabase: SupabaseClient,
  marketplace: Marketplace,
  channel: Channel,
  month: string
): Promise<EcommerceLine[]> {
  const { from, to } = monthDays(month);
  return fetchAllPages<EcommerceLine>(
    (a, b) =>
      supabase
        .from("ecommerce_lines")
        .select(LINE_COLUMNS)
        .eq("marketplace", marketplace)
        .eq("channel", channel)
        .gte("billed_on", from)
        .lte("billed_on", to)
        .is("removed_at", null)
        .order("billed_on", { ascending: false })
        .order("line_no", { ascending: false })
        .range(a, b) as never,
    { keyOf: (l) => l.id }
  );
}
