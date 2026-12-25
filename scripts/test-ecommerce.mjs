#!/usr/bin/env node
/**
 * The E-commerce tab: what an uploaded sheet does, and what a line is.
 *
 *   npm run test:ecommerce
 *
 * No network, no database.
 */
import assert from "node:assert/strict";
const { planSheet, repeatedRows, lineNumbersIn } = await import("../lib/ecommerce-sheet.ts");
const { lineState, invoiceDateFor, monthDays, dubaiToday } = await import("../lib/ecommerce.ts");
const { parseSheetNumber, parseSheetDate } = await import("../lib/sheetValues.ts");
const { remapHeaders, ECOMMERCE_ALIASES } = await import("../lib/importAliases.ts");

const tools = { number: parseSheetNumber, date: parseSheetDate };
const line = (line_no, more = {}) => ({ id: `L${line_no}`, line_no, qty: 6, sku: "A", received: null, sold_qty: null, closed: false, ...more });
const known = {
  products: new Map([["a1", "P1"], ["b2", "P2"]]),
  lines: new Map([line(1), line(2, { received: 50 }), line(3, { closed: true }), line(4, { sold_qty: 2, received: 20 })].map((l) => [l.line_no, l])),
  today: "2026-12-25",
};
// As lib/spreadsheet.ts hands them over: headings in lower case, underscores.
const plan = (...rows) => planSheet(remapHeaders(rows, ECOMMERCE_ALIASES), known, tools);
const kinds = (p) => p.problems.map((x) => `${x.row}:${x.kind}`);

// New products.
let p = plan(
  { date: "05/12/2026", article: "A1", quantity: "2", received_total: "", note: "" },
  { order_no: "407-1", date: "", article: " b2 ", quantity: "3", received_total: "AED 1,119.505" }
);
assert.deepEqual(p.problems, []);
assert.deepEqual(p.bill, [
  { product_id: "P1", qty: 2, billed_on: "2026-12-05", order_ref: null, note: null, received: null },
  { product_id: "P2", qty: 3, billed_on: "2026-12-25", order_ref: "407-1", note: null, received: 1119.51 },
]);

// The month's export coming back.
p = plan(
  { line_no: "1", article: "A", quantity: "6", sold_qty: "6", received_total: "177.70" },
  { line_no: "2", article: "A", quantity: "6", sold_qty: "6", received_total: "" }, // blank keeps what is there
  { line_no: "3", article: "A", quantity: "9", received_total: "10" }, // on an invoice already
  { line_no: "4", article: "A", quantity: "6", sold_qty: "6", received_total: "20" } // all sold after all
);
assert.deepEqual(p.problems, []);
assert.deepEqual(p.received, [
  { id: "L1", received: 177.7, sold_qty: null },
  { id: "L4", received: 20, sold_qty: null },
]);
assert.equal(p.closed, 1);
assert.deepEqual(plan({ line_no: "1", sold_qty: "4", received_total: "0" }).received, [{ id: "L1", received: 0, sold_qty: 4 }]);

// Mistakes are named, never guessed at.
p = plan(
  { article: "", quantity: "1" },
  { article: "zz", quantity: "1" },
  { article: "A1", quantity: "1.5" },
  { article: "A1", quantity: "" },
  { article: "A1", quantity: "1", date: "31/02/2026" },
  { article: "A1", quantity: "1", date: "26/12/2026" },
  { article: "A1", quantity: "1", received_total: "tbc" },
  { article: "A1", quantity: "1", received_total: "-5" },
  { line_no: "99" },
  { line_no: "1", sold_qty: "7" },
  { line_no: "1" },
  { line_no: "2", quantity: "5" }
);
assert.deepEqual(kinds(p), [
  "2:article_missing", "3:article_unknown", "4:quantity", "5:quantity", "6:date", "7:date_ahead",
  "8:received", "9:received", "10:line_unknown", "11:sold", "12:line_twice", "13:quantity_changed",
]);
assert.deepEqual(p.bill, []);
assert.deepEqual(lineNumbersIn([{ line_no: "4" }, { line_no: "" }, { line_no: "4" }, {}, { line_no: "x" }], tools), [4]);

// The same sheet twice.
const row = (order_ref, billed_on = "2026-12-05", qty = 1) => ({ product_id: "P1", qty, billed_on, order_ref });
assert.deepEqual(repeatedRows([row("X-1"), row("x-2"), row(null), row(null, "2026-12-06"), row(null, "2026-12-05", 2)], [row("X-2", "2026-11-01", 9), row(null)]), [1, 2]);

// What a line is.
const order = (more) => ({ id: "o", status: "approved", deleted_at: null, ...more });
assert.equal(lineState({ sold_at: null, received: null, order: null }), "waiting");
assert.equal(lineState({ sold_at: null, received: 0, order: null }), "ready");
assert.equal(lineState({ sold_at: "x", received: 5, order: order() }), "sold");
assert.equal(lineState({ sold_at: "x", received: 5, order: order({ status: "pending" }) }), "returned");
assert.equal(lineState({ sold_at: "x", received: 5, order: order({ deleted_at: "x" }) }), "returned");
assert.equal(lineState({ sold_at: "x", received: 5, order: null }), "returned");

// Months and the invoice's date.
assert.deepEqual(monthDays("2028-02"), { from: "2028-02-01", to: "2028-02-29" });
assert.equal(invoiceDateFor("2026-11", "2026-12-25"), "2026-11-30");
assert.equal(invoiceDateFor("2026-12", "2026-12-25"), "2026-12-25");
assert.equal(dubaiToday(new Date("2026-12-31T20:30:00Z")), "2027-01-01");

console.log("ecommerce: all checks passed");
