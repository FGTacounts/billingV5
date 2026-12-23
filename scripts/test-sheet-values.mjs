#!/usr/bin/env node
/**
 * Reading dates and figures out of an imported sheet (lib/sheetValues.ts).
 *
 *   npm run test:sheets
 *
 * An Excel date used to arrive as US "11/15/26": refused, or 5 Nov saved as
 * 11 May. "1,234.50" and "AED 14.50" were not read as numbers. No network, no
 * database.
 */
import assert from "node:assert/strict";
const { parseSheetNumber: n, parseSheetDate: d, cellText: c } = await import("../lib/sheetValues.ts");

for (const [cell, want] of [
  ["14.5", 14.5], ["1,234.50", 1234.5], ["AED 14.50", 14.5], ["14.50 AED", 14.5], ["¥60", 60], ["0", 0],
  ["-3", -3], ["(5)", -5], [".5", 0.5], ["1,234,567", 1234567], [7, 7],
  ["", null], ["-", null], [undefined, null], ["n/a", null], ["14,50", null], ["12 pcs", null],
]) assert.equal(n(cell), want, `number ${cell}`);

for (const [cell, want] of [
  ["2026-11-05", "2026-11-05"], ["05/11/2026", "2026-11-05"], ["15/11/26", "2026-11-15"], ["15-11-2026", "2026-11-15"],
  ["15-Nov-26", "2026-11-15"], ["15 November 2026", "2026-11-15"], ["2026-11-15T00:00:00Z", "2026-11-15"],
  ["11/15/2026", null], ["31/02/2026", null], ["soon", null], ["", null],
]) assert.equal(d(cell), want, `date ${cell}`);

for (const [cell, date, want] of [
  [{ t: "n", v: 46341, w: "11/15/26" }, "2026-11-15", "2026-11-15"],
  [{ t: "n", v: 14.5, w: "15" }, null, "14.5"],
  [{ t: "n", v: 1234.5, w: "AED 1,234.50" }, null, "1234.5"],
  [{ t: "n", v: 0, w: " - " }, null, "0"],
  [{ t: "n", v: 6290000000000, w: "6.29E+12" }, null, "6290000000000"],
  [{ t: "n", v: 123, w: "00123" }, null, "00123"],
  [{ t: "n", v: 0.4, w: "40%" }, null, "40%"],
  [{ t: "n", v: 123456, w: "123-456" }, null, "123-456"],
  [{ t: "s", v: " TTS100 ", w: " TTS100 " }, null, "TTS100"],
  [undefined, null, ""],
]) assert.equal(c(cell, date), want, `cell ${cell?.w}`);
console.log("Sheet values: all passed.");
