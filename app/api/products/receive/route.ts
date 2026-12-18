import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { supabaseCaller } from "@/lib/supabase/server";

export const runtime = "nodejs";

// Receive stock (RUN-ME-56 receive_stock): the stock goes up, a purchase
// (GRN) is recorded, and the cost becomes the weighted average of what was
// on the shelf and what arrived — one database call, the product row locked.
// Owner, 2026-12-18: "make it automatic average".
//
// Run as the caller, so the function's own manager check applies, exactly
// as it does for the phone.
export async function POST(req: NextRequest) {
  const user = await getAppUser();
  if (!user || (user.role !== "manager" && user.role !== "admin")) {
    return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
  }
  const { productId, qty, unitCost, grnDate } = (await req.json()) as {
    productId?: string;
    qty?: number;
    unitCost?: number;
    grnDate?: string;
  };
  if (!productId) return NextResponse.json({ error: t("products.productIdRequired") }, { status: 400 });
  const q = Number(qty);
  if (!Number.isInteger(q) || q < 1) {
    return NextResponse.json({ error: t("receiveStock.qtyInvalid") }, { status: 400 });
  }
  const c = Number(unitCost);
  if (!Number.isFinite(c) || c <= 0) {
    return NextResponse.json({ error: t("receiveStock.costInvalid") }, { status: 400 });
  }
  const date = typeof grnDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(grnDate) ? grnDate : null;

  const { data, error } = await supabaseCaller().rpc("receive_stock", {
    p_product: productId,
    p_qty: q,
    p_unit_cost: c,
    p_grn_date: date,
  });
  if (error) {
    const missing = error.code === "PGRST202" || error.message.includes("receive_stock(");
    return NextResponse.json({ error: missing ? t("receiveStock.notEnabled") : error.message }, { status: 400 });
  }
  const r = data as { new_qty: number; new_cost: number };
  return NextResponse.json({ ok: true, stockOnHand: r.new_qty, cost: Number(r.new_cost) });
}
