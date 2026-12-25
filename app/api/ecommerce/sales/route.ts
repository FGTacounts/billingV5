import { NextRequest, NextResponse } from "next/server";
import { t } from "@/lib/i18n";
import { supabaseCaller } from "@/lib/supabase/server";
import { fetchAllPages } from "@/lib/paging";
import { fetchSellers } from "@/lib/queries/sales";
import { FALLBACK_VAT_RATE } from "@/lib/money";
import { dbError, ecommerceManager, refused } from "@/lib/ecommerce-server";
import { isChannel, isMarketplace, isMonthKey } from "@/lib/ecommerce";
import { pageName } from "@/lib/ecommerce-names";

export const runtime = "nodejs";

interface CustomerRow {
  id: string;
  name: string;
  code: string | null;
  country_code: string | null;
}

// What "Add sales" needs to ask: who the invoice is to and whose sale it is,
// both filled in with the last answer for this marketplace.
export async function GET(req: NextRequest) {
  const user = await ecommerceManager();
  if (!user) return refused();
  const marketplace = req.nextUrl.searchParams.get("marketplace");
  if (!isMarketplace(marketplace)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  const supabase = supabaseCaller();
  try {
    const [customers, sellers, zones, countries, settings, last] = await Promise.all([
      fetchAllPages<CustomerRow>(
        (a, b) =>
          supabase
            .from("customers")
            .select("id, name, code, country_code")
            .eq("is_active", true)
            .order("name")
            .order("id")
            .range(a, b) as never,
        { keyOf: (c) => c.id }
      ),
      fetchSellers(supabase),
      supabase.from("zones").select("id, vat_rate, is_default"),
      supabase.from("zone_countries").select("country_code, zone_id"),
      supabase.from("app_settings").select("vat_rate").limit(1).maybeSingle(),
      supabase
        .from("ecommerce_lines")
        .select("order:orders(customer_id, salesman_id)")
        .eq("marketplace", marketplace)
        .not("order_id", "is", null)
        .order("sold_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (last.error) return dbError(last.error);

    // The same order of choice as the invoice itself (ecommerce_add_sales).
    const zoneRows = zones.data ?? [];
    const zoneOf = new Map((countries.data ?? []).map((c) => [c.country_code, c.zone_id]));
    const usual =
      (zoneRows.find((z) => z.is_default) ?? zoneRows[0])?.vat_rate ?? settings.data?.vat_rate ?? FALLBACK_VAT_RATE;
    const rateFor = (country: string | null) =>
      Number(zoneRows.find((z) => country && z.id === zoneOf.get(country))?.vat_rate ?? usual);

    const before = (last.data as unknown as { order: { customer_id: string; salesman_id: string } | null } | null)?.order;
    const named = customers.filter((c) => c.name.toLowerCase().includes(marketplace));
    return NextResponse.json({
      customers: customers.map((c) => ({ id: c.id, name: c.name, code: c.code, vat_rate: rateFor(c.country_code) })),
      sellers: sellers.map((s) => ({ id: s.id, name: s.name })),
      customer_id:
        customers.find((c) => c.id === before?.customer_id)?.id ?? (named.length === 1 ? named[0].id : null),
      salesman_id: sellers.find((s) => s.id === before?.salesman_id)?.id ?? user.id,
    });
  } catch (e) {
    return dbError(e as { code?: string; message: string });
  }
}

// One approved, numbered invoice from lines whose amount is known. The stock
// left when they were billed, so none moves here.
export async function POST(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const b = (await req.json().catch(() => ({}))) as {
    marketplace?: unknown;
    channel?: unknown;
    month?: unknown;
    lines?: string[];
    customer_id?: string;
    salesman_id?: string;
    date?: string;
  };
  if (!isMarketplace(b.marketplace) || !isChannel(b.channel) || !isMonthKey(b.month)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  if (!b.lines?.length) return NextResponse.json({ error: t("ecommerce.nothingToAdd") }, { status: 400 });
  if (!b.customer_id) return NextResponse.json({ error: t("ecommerce.pickCustomer") }, { status: 400 });
  if (!b.salesman_id) return NextResponse.json({ error: t("ecommerce.pickSalesperson") }, { status: 400 });

  const page = pageName({ marketplace: b.marketplace, channel: b.channel });
  const { data, error } = await supabaseCaller().rpc("ecommerce_add_sales", {
    p_lines: b.lines,
    p_customer: b.customer_id,
    p_salesman: b.salesman_id,
    p_date: b.date,
    p_note: t("ecommerce.invoiceNote", { page, month: b.month }),
  });
  return error ? dbError(error) : NextResponse.json({ ok: true, ...(data as object) });
}

// Takes such an invoice back: to the Trash, its lines waiting again.
export async function DELETE(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const { order_id } = (await req.json().catch(() => ({}))) as { order_id?: string };
  if (!order_id) return NextResponse.json({ error: t("common.idRequired") }, { status: 400 });
  const { data, error } = await supabaseCaller().rpc("ecommerce_undo_sales", { p_order: order_id });
  return error ? dbError(error) : NextResponse.json({ ok: true, ...(data as object) });
}
