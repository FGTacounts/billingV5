// Reading an uploaded E-commerce sheet: which rows bill products, which bring
// the amounts received back to lines already billed, and what is wrong with
// the rest. Decides only; app/api/ecommerce/import does the reading and
// writing. No imports at run time, so `npm run test:ecommerce` loads it as is.
//
// A row with a Line No is a line from the month export coming back. A row
// without one is new. A sheet with any mistake changes nothing.

export interface SheetTools {
  number: (v: unknown) => number | null;
  date: (v: unknown) => string | null;
}

export interface KnownLine {
  id: string;
  line_no: number;
  qty: number;
  sku: string;
  received: number | null;
  sold_qty: number | null;
  /** On an invoice already, or put back on the shelf. */
  closed: boolean;
}

export interface BillRow {
  product_id: string;
  qty: number;
  billed_on: string;
  order_ref: string | null;
  note: string | null;
  received: number | null;
}

export interface ReceivedRow {
  id: string;
  received: number | null;
  sold_qty: number | null;
}

export type SheetProblem =
  | { row: number; kind: "article_missing" }
  | { row: number; kind: "article_unknown"; sku: string }
  | { row: number; kind: "quantity"; value: string }
  | { row: number; kind: "date"; value: string }
  | { row: number; kind: "date_ahead"; value: string }
  | { row: number; kind: "received"; value: string }
  | { row: number; kind: "sold"; value: string; qty: number }
  | { row: number; kind: "line_unknown"; value: string }
  | { row: number; kind: "line_twice"; value: string }
  | { row: number; kind: "quantity_changed"; line: number; qty: number };

export interface SheetPlan {
  bill: BillRow[];
  received: ReceivedRow[];
  /** Rows of lines already on an invoice: left as they are. */
  closed: number;
  problems: SheetProblem[];
}

/** The whole number a cell holds, or null when it is anything else. */
function whole(v: number | null): number | null {
  return v !== null && Number.isInteger(v) ? v : null;
}

export function lineNumbersIn(rows: Record<string, string>[], tools: SheetTools): number[] {
  const out = new Set<number>();
  for (const r of rows) {
    const n = whole(tools.number(r.line_no));
    if (n !== null && n > 0) out.add(n);
  }
  return [...out];
}

export function planSheet(
  rows: Record<string, string>[],
  known: { products: Map<string, string>; lines: Map<number, KnownLine>; today: string },
  tools: SheetTools
): SheetPlan {
  const plan: SheetPlan = { bill: [], received: [], closed: 0, problems: [] };
  const seen = new Set<number>();

  rows.forEach((r, i) => {
    const row = i + 2; // row 1 is the headings
    const text = (key: string) => (r[key] ?? "").trim();

    // A blank amount means "not known yet"; anything unreadable is a mistake,
    // never a zero.
    let received: number | null = null;
    if (text("received")) {
      const n = tools.number(text("received"));
      if (n === null || n < 0) {
        plan.problems.push({ row, kind: "received", value: text("received") });
        return;
      }
      received = Math.round(n * 100) / 100;
    }

    if (text("line_no")) {
      const no = whole(tools.number(text("line_no")));
      const line = no === null ? undefined : known.lines.get(no);
      if (!line) return void plan.problems.push({ row, kind: "line_unknown", value: text("line_no") });
      if (seen.has(line.line_no)) return void plan.problems.push({ row, kind: "line_twice", value: text("line_no") });
      seen.add(line.line_no);
      if (line.closed) return void plan.closed++;
      // The stock has moved for the quantity billed. Changing it here would
      // look saved while the shelf stayed wrong.
      if (text("qty") && tools.number(text("qty")) !== line.qty) {
        return void plan.problems.push({ row, kind: "quantity_changed", line: line.line_no, qty: line.qty });
      }
      let sold: number | null = line.sold_qty;
      if (text("sold_qty")) {
        const n = whole(tools.number(text("sold_qty")));
        if (n === null || n < 1 || n > line.qty) {
          return void plan.problems.push({ row, kind: "sold", value: text("sold_qty"), qty: line.qty });
        }
        sold = n === line.qty ? null : n;
      }
      const amount = received ?? line.received;
      if (amount !== line.received || sold !== line.sold_qty) {
        plan.received.push({ id: line.id, received: amount, sold_qty: sold });
      }
      return;
    }

    const sku = text("sku");
    if (!sku) return void plan.problems.push({ row, kind: "article_missing" });
    const product = known.products.get(sku.toLowerCase());
    if (!product) return void plan.problems.push({ row, kind: "article_unknown", sku });
    const qty = whole(tools.number(text("qty")));
    if (qty === null || qty < 1) return void plan.problems.push({ row, kind: "quantity", value: text("qty") });
    let date = known.today;
    if (text("date")) {
      const d = tools.date(text("date"));
      if (!d) return void plan.problems.push({ row, kind: "date", value: text("date") });
      if (d > known.today) return void plan.problems.push({ row, kind: "date_ahead", value: text("date") });
      date = d;
    }
    plan.bill.push({
      product_id: product,
      qty,
      billed_on: date,
      order_ref: text("order_ref") || null,
      note: text("note") || null,
      received,
    });
  });
  return plan;
}

type Billed = Pick<BillRow, "product_id" | "qty" | "billed_on" | "order_ref">;

// The same order number and product, or for a row with no order number the
// same day, product and quantity.
function repeatKey(r: Billed): string {
  return r.order_ref
    ? `ref|${r.order_ref.toLowerCase()}|${r.product_id}`
    : `day|${r.billed_on}|${r.product_id}|${r.qty}`;
}

/** Positions in `rows` that look billed already, so the same sheet sent twice does not take the stock twice. */
export function repeatedRows(rows: Billed[], billed: Billed[]): number[] {
  const have = new Set(billed.map(repeatKey));
  return rows.flatMap((r, i) => (have.has(repeatKey(r)) ? [i] : []));
}
