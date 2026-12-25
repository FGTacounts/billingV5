#!/usr/bin/env node
/**
 * Stock by GRN, first in first out (lib/grn.ts).
 *
 *   npm run test:grn
 *
 * No network, no database.
 */
import assert from "node:assert/strict";
const { grnStock, calendarDaysSince } = await import("../lib/grn.ts");

const now = new Date(2026, 11, 25, 1, 30); // 25 Dec 2026, 01:30 on this clock
const jan = "2026-01-10", dec = "2026-12-05";
const app = (date, qty) => ({ date, qty, inApp: true });
const outside = (date, qty) => ({ date, qty, inApp: false });
const left = (r) => r.batches.map((b) => [b.date, b.received, b.left]);

assert.equal(calendarDaysSince(jan, now), 349);
assert.equal(calendarDaysSince(dec, now), 20);
assert.equal(calendarDaysSince("2027-01-01", now), 0);

// The owner's case: 60 since January (typed date), 40 more in December.
let r = grnStock(100, [app(dec, 40)], jan, now);
assert.deepEqual(left(r), [[jan, null, 60], [dec, 40, 40]]);
assert.equal(r.averageDays, Math.round((60 * 349 + 40 * 20) / 100)); // 217

// 30 sold: January goes down first.
r = grnStock(70, [app(dec, 40)], jan, now);
assert.deepEqual(left(r), [[jan, null, 30], [dec, 40, 40]]);
assert.equal(r.averageDays, 161);

// Two GRNs. January is sold out before December is touched.
r = grnStock(25, [app(jan, 60), app(dec, 40)], null, now);
assert.deepEqual(left(r), [[jan, 60, 0], [dec, 40, 25]]);
assert.equal(r.averageDays, 20);

// Stock no GRN explains has no date, and is left out of the average.
r = grnStock(50, [app(dec, 40)], null, now);
assert.deepEqual(left(r), [[null, null, 10], [dec, 40, 40]]);
assert.equal(r.averageDays, 20);

// A typed date replaces older GRNs from outside the apps, not newer ones,
// and never one entered in the app.
assert.deepEqual(left(grnStock(50, [outside("2025-03-01", 500)], jan, now)), [[jan, null, 50]]);
assert.deepEqual(left(grnStock(50, [outside(dec, 20)], jan, now)), [[jan, null, 30], [dec, 20, 20]]);
assert.deepEqual(left(grnStock(50, [app(jan, 20)], jan, now)), [[jan, 20, 20], [jan, null, 30]]);

// Only a typed date: the same figure as before GRN batches.
r = grnStock(10, [], jan, now);
assert.equal(r.averageDays, 349);

// Nothing on the shelf, not counted, or below zero.
for (const s of [0, null, -5]) {
  r = grnStock(s, [app(jan, 60)], null, now);
  assert.deepEqual(left(r), [[jan, 60, 0]]);
  assert.equal(r.averageDays, null);
}
console.log("grn: ok");
