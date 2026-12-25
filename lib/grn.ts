// Which goods receipts (GRNs) the stock on the shelf came from, and how old
// that stock is. Owner, 2026-12-25: "a product has 60pcs [received on
// january], same product has new stock incoming on december ... FIFO ...
// Both the dates should be shown and fixed to the equations".
//
// First in, first out: the oldest stock is sold first, so whatever is left is
// always the newest receipts. Nothing is stored per batch. It is worked out
// from the stock count and the receipts, so a sale, a return or a corrected
// count moves it by itself:
//
//   January 60 + December 40 = 100 on the shelf. Sell 30:
//   December 40 left, January 30 left.
//   Stock arrival days = (30 × 349 + 40 × 20) ÷ 70 = 161.
//
// The GRN date typed on the product (stock_arrival_date) is the date of the
// stock no counted receipt covers. A receipt that came from outside the apps
// on or before that date is not counted: the typed date replaced it.
//
// Cost does not come from here: it stays the weighted average that
// receive_stock keeps (RUN-ME-56/58).
//
// No imports, on purpose: `npm run test:grn` loads this file directly. The
// iPhone app does the same in GrnBatches.swift. Change one, change both.

export interface GrnReceipt {
  /** yyyy-mm-dd */
  date: string;
  qty: number;
  /** Entered through Receive stock or an "add to stock" upload. */
  inApp: boolean;
}

export interface GrnBatch {
  /** null: stock with no GRN and no typed date. */
  date: string | null;
  /** null: not from a receipt, so what arrived is not known. */
  received: number | null;
  left: number;
  /** Days since it arrived; null without a date. */
  days: number | null;
}

export interface GrnStock {
  /** Oldest first. Includes receipts that are sold out (left 0). */
  batches: GrnBatch[];
  /** Average age of the dated stock, by pieces left; null when none. */
  averageDays: number | null;
}

/** Whole calendar days from an ISO date to today, on this clock. Never negative. */
export function calendarDaysSince(isoDate: string, now: Date = new Date()): number {
  const then = Date.parse(`${isoDate.slice(0, 10)}T00:00:00Z`);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.max(0, Math.round((today - then) / 86_400_000));
}

export function grnStock(
  stock: number | null,
  receipts: GrnReceipt[],
  typedDate: string | null,
  now: Date = new Date()
): GrnStock {
  const typed = typedDate ? typedDate.slice(0, 10) : null;
  const counted = receipts
    .map((r) => ({ ...r, date: r.date.slice(0, 10) }))
    .filter((r) => r.qty > 0 && (r.inApp || typed == null || r.date > typed))
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  let remaining = Math.max(0, stock ?? 0);
  const batches: GrnBatch[] = counted.map((r) => {
    const left = Math.min(remaining, r.qty);
    remaining -= left;
    return { date: r.date, received: r.qty, left, days: calendarDaysSince(r.date, now) };
  });
  if (remaining > 0) {
    batches.push({
      date: typed,
      received: null,
      left: remaining,
      days: typed ? calendarDaysSince(typed, now) : null,
    });
  }
  // Oldest first, the order it sells in; undated stock is taken as oldest.
  batches.sort((a, b) => ((a.date ?? "") < (b.date ?? "") ? -1 : (a.date ?? "") > (b.date ?? "") ? 1 : 0));

  const dated = batches.filter((b) => b.left > 0 && b.days != null);
  const pieces = dated.reduce((sum, b) => sum + b.left, 0);
  return {
    batches,
    averageDays:
      pieces > 0 ? Math.round(dated.reduce((sum, b) => sum + b.left * (b.days as number), 0) / pieces) : null,
  };
}
