import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { supabaseCaller } from "@/lib/supabase/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { t } from "@/lib/i18n";
import { moveOverseasOrderStock, orderStockWarehouse } from "@/lib/orders-server";

export const runtime = "nodejs";

// Deleting an order is not throwing the row away. It moves to the Trash in
// Orders, keeps its invoice number and its history, and stops counting
// anywhere — sales, statements, receivables — because it goes to
// `cancelled`, which no report counts.
//
// Two things have to be undone with it, or the books stay wrong:
//   • stock deducted at approval goes back on the shelf;
//   • any payment applied to it is released, so the money returns to the
//     customer's unapplied balance instead of vanishing with the invoice.
//
// A Manager may delete any order. A Salesman may delete their own, but only
// while it is still a draft or pending — after that it has been through
// somebody else's hands.
// edit_requested is an approved order waiting on an edit: its stock is
// still off the shelf (grant-edit is what puts it back).
const STOCK_DEDUCTED = ["approved", "edit_requested", "delivering", "delivered"];

export async function POST(req: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: t("common.notSignedIn") }, { status: 403 });

  const { orderId } = (await req.json()) as { orderId?: string };
  if (!orderId) return NextResponse.json({ error: t("orders.orderIdRequired") }, { status: 400 });

  const supabase = supabaseCaller();

  const { data: order, error: orderErr } = await supabase
    .from("orders")
    .select("id, status, salesman_id, invoice_number, deleted_at")
    .eq("id", orderId)
    .maybeSingle();
  if (orderErr) {
    // The columns arrive with RUN-ME-12; say so rather than failing oddly.
    if (orderErr.code === "42703") {
      return NextResponse.json(
        { error: t("orders.deleteNeedsMigration") },
        { status: 501 }
      );
    }
    return NextResponse.json({ error: orderErr.message }, { status: 400 });
  }
  if (!order) return NextResponse.json({ error: t("orders.orderNotFound") }, { status: 404 });
  if (order.deleted_at) return NextResponse.json({ error: t("orders.alreadyInTrash") }, { status: 409 });

  const isManager = user.role === "manager" || user.role === "admin";
  const ownDraft = order.salesman_id === user.id && ["draft", "pending"].includes(order.status);
  if (!isManager && !ownDraft) {
    return NextResponse.json(
      { error: t("orders.onlyManagerCanDeleteAfterHandoff") },
      { status: 403 }
    );
  }

  // 1. Stock back on the shelf, if approval ever took it off.
  let stockRestored = 0;
  // An order from another country (RUN-ME-42) gives its stock back to that
  // warehouse, in the database; the UAE stock is not touched.
  const overseas = STOCK_DEDUCTED.includes(order.status) ? await orderStockWarehouse(supabase, orderId) : null;
  if (overseas) {
    try {
      stockRestored = await moveOverseasOrderStock(supabase, orderId, true);
    } catch (e) {
      return NextResponse.json({ error: (e as Error).message }, { status: 500 });
    }
  } else if (STOCK_DEDUCTED.includes(order.status)) {
    const { data: items } = await supabase
      .from("order_items")
      .select("product_id, ordered_qty, picked_qty")
      .eq("order_id", orderId);
    const qtyByProduct = new Map<string, number>();
    for (const it of items ?? []) {
      const qty = it.picked_qty ?? it.ordered_qty ?? 0;
      if (!it.product_id || qty <= 0) continue;
      qtyByProduct.set(it.product_id, (qtyByProduct.get(it.product_id) ?? 0) + qty);
    }
    // Shelf counts are written with the server key, as on every other stock
    // route (products/stock, link-stock): the database refuses a manager's
    // own session a write to products, which made deleting an approved
    // invoice fail with "You don't have permission to do that." Only a
    // manager or admin reaches this point with stock to move.
    const stockDb = supabaseAdmin();
    for (const [productId, qty] of qtyByProduct) {
      const { data: product } = await stockDb
        .from("products")
        .select("stock_on_hand")
        .eq("id", productId)
        .maybeSingle();
      // No count kept for this article: approval took nothing off, so there
      // is nothing to put back (and writing one would invent a count).
      if (!product || product.stock_on_hand == null) continue;
      const { error: stockErr } = await stockDb
        .from("products")
        .update({ stock_on_hand: product.stock_on_hand + qty })
        .eq("id", productId);
      if (stockErr) return NextResponse.json({ error: stockErr.message }, { status: 500 });
      stockRestored += qty;
    }
  }

  // 2. Release any payment applied to it. The payment itself stays — only
  //    its claim on this invoice goes, so the customer keeps the credit.
  const { data: released } = await supabase
    .from("payment_orders")
    .delete()
    .eq("order_id", orderId)
    .select("payment_id");
  const paymentsReleased = released?.length ?? 0;

  const { error: updateErr } = await supabase
    .from("orders")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id,
      deleted_from_status: order.status,
      status: "cancelled",
    })
    .eq("id", orderId);
  if (updateErr) return NextResponse.json({ error: updateErr.message }, { status: 400 });

  return NextResponse.json({
    ok: true,
    invoiceNumber: order.invoice_number,
    stockRestored,
    paymentsReleased,
  });
}
