import { NextRequest, NextResponse } from "next/server";
import { t } from "@/lib/i18n";
import { supabaseCaller } from "@/lib/supabase/server";
import { dbError, ecommerceManager, monthLines, notSetUp, refused } from "@/lib/ecommerce-server";
import { isChannel, isMarketplace, isMonthKey } from "@/lib/ecommerce";

export const runtime = "nodejs";

// The E-commerce tab (owner, 2026-12-25). One month of one marketplace and
// channel, and what every month holds. `ready: false` until RUN-ME-59.
export async function GET(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const q = req.nextUrl.searchParams;
  const [marketplace, channel, month] = [q.get("marketplace"), q.get("channel"), q.get("month")];
  if (!isMarketplace(marketplace) || !isChannel(channel) || !isMonthKey(month)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  const supabase = supabaseCaller();
  const months = await supabase.rpc("ecommerce_months");
  if (months.error) {
    if (notSetUp(months.error)) return NextResponse.json({ ready: false, months: [], lines: [] });
    return dbError(months.error);
  }
  try {
    const lines = await monthLines(supabase, marketplace, channel, month);
    return NextResponse.json({ ready: true, months: months.data ?? [], lines });
  } catch (e) {
    return dbError(e as { code?: string; message: string });
  }
}

interface BillBody {
  action: "bill";
  marketplace?: unknown;
  channel?: unknown;
  rows?: { product_id?: string; qty?: number; billed_on?: string; order_ref?: string | null }[];
  allowShort?: boolean;
}
interface ReceivedBody {
  action: "received";
  marketplace?: unknown;
  channel?: unknown;
  id?: string;
  received?: number | null;
  sold_qty?: number | null;
}
interface PutBackBody {
  action: "put_back";
  id?: string;
  qty?: number;
}

// bill      products leave the shelf; nothing is a sale yet
// received  what came in for a line, and how many of it sold
// put_back  pieces back on the shelf
export async function POST(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const body = (await req.json().catch(() => ({}))) as BillBody | ReceivedBody | PutBackBody;
  const supabase = supabaseCaller();

  if (body.action === "put_back") {
    if (!body.id) return NextResponse.json({ error: t("common.idRequired") }, { status: 400 });
    const { data, error } = await supabase.rpc("ecommerce_put_back", { p_line: body.id, p_qty: body.qty });
    return error ? dbError(error) : NextResponse.json({ ok: true, ...(data as { left: number }) });
  }

  if ((body.action !== "bill" && body.action !== "received") || !isMarketplace(body.marketplace) || !isChannel(body.channel)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  const bill = body.action === "bill";
  if (bill ? !body.rows?.length : !body.id) {
    return NextResponse.json({ error: t("ecommerce.nothingToBill") }, { status: 400 });
  }
  const { data, error } = await supabase.rpc("ecommerce_bill", {
    p_marketplace: body.marketplace,
    p_channel: body.channel,
    p_rows: bill ? body.rows : [],
    p_received: bill ? [] : [{ id: body.id, received: body.received ?? null, sold_qty: body.sold_qty ?? null }],
    p_allow_short: bill && body.allowShort === true,
  });
  if (error) return dbError(error);
  const r = data as { result: "ok" | "short"; short?: unknown; billed?: number };
  // Not an error: the page shows what is short and asks whether to go on.
  if (r.result === "short") return NextResponse.json({ short: r.short }, { status: 409 });
  return NextResponse.json({ ok: true, billed: r.billed });
}
