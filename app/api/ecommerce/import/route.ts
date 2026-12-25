import { NextRequest, NextResponse } from "next/server";
import { t } from "@/lib/i18n";
import { supabaseCaller } from "@/lib/supabase/server";
import { fetchAllForIds, fetchAllPages } from "@/lib/paging";
import { ECOMMERCE_ALIASES, remapHeaders } from "@/lib/importAliases";
import { parseSheetDate, parseSheetNumber } from "@/lib/sheetValues";
import { dbError, ecommerceManager, refused } from "@/lib/ecommerce-server";
import { dubaiToday, isChannel, isMarketplace } from "@/lib/ecommerce";
import { pageName } from "@/lib/ecommerce-names";
import {
  lineNumbersIn,
  planSheet,
  repeatedRows,
  type BillRow,
  type KnownLine,
  type SheetProblem,
} from "@/lib/ecommerce-sheet";

export const runtime = "nodejs";
export const maxDuration = 60;

const TOOLS = { number: parseSheetNumber, date: parseSheetDate };
const PROBLEMS_SHOWN = 8;

function say(p: SheetProblem): string {
  const { row } = p;
  switch (p.kind) {
    case "article_missing":
      return t("ecommerce.problem.articleMissing", { row });
    case "article_unknown":
      return t("ecommerce.problem.articleUnknown", { row, sku: p.sku });
    case "quantity":
      return t("ecommerce.problem.quantity", { row, value: p.value });
    case "date":
      return t("ecommerce.problem.date", { row, value: p.value });
    case "date_ahead":
      return t("ecommerce.problem.dateAhead", { row, value: p.value });
    case "received":
      return t("ecommerce.problem.received", { row, value: p.value });
    case "sold":
      return t("ecommerce.problem.sold", { row, value: p.value, qty: p.qty });
    case "line_unknown":
      return t("ecommerce.problem.lineUnknown", { row, value: p.value });
    case "line_twice":
      return t("ecommerce.problem.lineTwice", { row, value: p.value });
    case "quantity_changed":
      return t("ecommerce.problem.quantityChanged", { row, line: p.line, qty: p.qty });
  }
}

// An uploaded sheet: the daily products, the large-orders sheet, or a month's
// export coming back with its received amounts. All of it is written, or none.
//
// Two questions can come back as a 409, and the same rows are sent again with
// the answer: `repeats` (rows that look billed already) and `short` (a shelf
// with fewer pieces than the sheet takes).
export async function POST(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const body = (await req.json().catch(() => ({}))) as {
    marketplace?: unknown;
    channel?: unknown;
    rows?: Record<string, string>[];
    repeats?: "skip" | "bill";
    allowShort?: boolean;
  };
  const { marketplace, channel } = body;
  if (!isMarketplace(marketplace) || !isChannel(channel)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  if (!body.rows?.length) return NextResponse.json({ error: t("ui.noRowsInFile") }, { status: 400 });

  const rows = remapHeaders(body.rows, ECOMMERCE_ALIASES);
  const supabase = supabaseCaller();
  const today = dubaiToday();

  try {
    const [products, lines] = await Promise.all([
      // Articles match whatever their capitals, as every import here does, so
      // the catalogue is read whole rather than asked for by name.
      rows.some((r) => r.sku && !r.line_no)
        ? fetchAllPages<{ id: string; sku: string }>(
            (a, b) => supabase.from("products").select("id, sku").order("id").range(a, b) as never
          )
        : [],
      fetchAllForIds<KnownLine & { sold_at: string | null; removed_at: string | null }>(
        lineNumbersIn(rows, TOOLS).map(String),
        (chunk, a, b) =>
          supabase
            .from("ecommerce_lines")
            .select("id, line_no, qty, sku, received, sold_qty, sold_at, removed_at")
            .eq("marketplace", marketplace)
            .eq("channel", channel)
            .in("line_no", chunk)
            .order("line_no")
            .range(a, b) as never
      ),
    ]);

    const plan = planSheet(
      rows,
      {
        products: new Map(products.map((p) => [p.sku.trim().toLowerCase(), p.id])),
        lines: new Map(lines.map((l) => [l.line_no, { ...l, closed: Boolean(l.sold_at || l.removed_at) }])),
        today,
      },
      TOOLS
    );
    if (plan.problems.length > 0) {
      const shown = plan.problems.slice(0, PROBLEMS_SHOWN).map(say);
      const more = plan.problems.length - shown.length;
      if (more > 0) shown.push(t("ecommerce.problem.more", { count: more }));
      return NextResponse.json(
        {
          error: t("ecommerce.importRefused", { page: pageName({ marketplace, channel }) }),
          problems: shown,
        },
        { status: 400 }
      );
    }

    let bill = plan.bill;
    let skipped = 0;
    if (bill.length > 0 && body.repeats !== "bill") {
      const dates = bill.map((r) => r.billed_on).sort();
      const refs = [...new Set(bill.flatMap((r) => (r.order_ref ? [r.order_ref] : [])))];
      const seen = (a: number, b: number) =>
        supabase
          .from("ecommerce_lines")
          .select("id, product_id, qty, billed_on, order_ref")
          .eq("marketplace", marketplace)
          .eq("channel", channel)
          .is("removed_at", null)
          .order("id")
          .range(a, b);
      type Billed = Pick<BillRow, "product_id" | "qty" | "billed_on" | "order_ref">;
      const [sameDays, sameOrders] = await Promise.all([
        fetchAllPages<Billed>(
          (a, b) => seen(a, b).gte("billed_on", dates[0]).lte("billed_on", dates[dates.length - 1]) as never
        ),
        fetchAllForIds<Billed>(refs, (chunk, a, b) => seen(a, b).in("order_ref", chunk) as never),
      ]);
      const again = new Set(repeatedRows(bill, [...sameDays, ...sameOrders]));
      if (again.size > 0 && body.repeats !== "skip") {
        return NextResponse.json({ repeats: again.size, rows: bill.length }, { status: 409 });
      }
      skipped = again.size;
      bill = bill.filter((_, i) => !again.has(i));
    }

    if (bill.length > 0 || plan.received.length > 0) {
      const { data, error } = await supabase.rpc("ecommerce_bill", {
        p_marketplace: marketplace,
        p_channel: channel,
        p_rows: bill,
        p_received: plan.received,
        p_allow_short: body.allowShort === true,
      });
      if (error) return dbError(error);
      const r = data as { result: "ok" | "short"; short?: unknown };
      if (r.result === "short") return NextResponse.json({ short: r.short }, { status: 409 });
    }
    return NextResponse.json({
      ok: true,
      billed: bill.length,
      received: plan.received.length,
      skipped,
      closed: plan.closed,
      // The month the page should show: the newest one the sheet billed into.
      month: bill.map((r) => r.billed_on.slice(0, 7)).sort().pop() ?? null,
    });
  } catch (e) {
    return dbError(e as { code?: string; message: string });
  }
}
