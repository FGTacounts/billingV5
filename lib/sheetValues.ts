// Reading a number or a date out of an imported sheet's cell. Pure, so
// scripts/test-sheet-values.mjs can run it.

// "1,234.50", "AED 14.50", "¥60", "(5)" -> the number. null when the cell is
// blank or holds no number we can read: never 0, which would be written over
// a real price or cost.
export function parseSheetNumber(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  let s = String(v ?? "").trim();
  const negative = /^\(.*\)$/.test(s);
  if (negative) s = s.slice(1, -1);
  s = s
    .replace(/^(-?)\s*(AED|DHS?\.?|RMB|CNY|USD|[¥$€£])\s*/i, "$1")
    .replace(/\s*(AED|DHS?\.?|RMB|CNY|USD|[¥$€£])$/i, "")
    .trim();
  // A comma only as a thousands separator: "14,50" could be 14.50 or a typo,
  // so it is not guessed at.
  if (/^-?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/.test(s)) s = s.replace(/,/g, "");
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? (negative ? -n : n) : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// yyyy-mm-dd from "2026-11-15", the day-first "15/11/2026" / "15-11-26" used
// here, or "15 Nov 2026" / "15-Nov-26". null when blank or not a real date.
// Real Excel date cells arrive as yyyy-mm-dd already (cellText below).
export function parseSheetDate(v: unknown): string | null {
  const s = String(v ?? "").trim();
  let y: number, m: number, d: number;
  let hit = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/);
  if (hit) [y, m, d] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  else if ((hit = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/))) {
    [d, m, y] = [Number(hit[1]), Number(hit[2]), Number(hit[3])];
  } else if ((hit = s.match(/^(\d{1,2})[-/.\s]+([a-z]{3,9})[-/.,\s]+(\d{4}|\d{2})$/i))) {
    [d, m, y] = [Number(hit[1]), MONTHS.indexOf(hit[2].slice(0, 3).toLowerCase()) + 1, Number(hit[3])];
  } else return null;
  if (y < 100) y += 2000;
  // 31/02 and month 15 roll over in Date, so compare what comes back.
  const real = new Date(Date.UTC(y, m - 1, d));
  if (real.getUTCMonth() !== m - 1 || real.getUTCDate() !== d) return null;
  return real.toISOString().slice(0, 10);
}

// One spreadsheet cell as the importers' text. `date` is its yyyy-mm-dd when
// the cell is a real Excel date.
//
// The DISPLAYED text is not enough: Excel's standard date displays as US
// "11/15/26" (refused by a day-first reader, or 5 Nov read as 11 May), and a
// price shown as "15" may be 14.5. So a date gives its date, and a number its
// value, unless the display carries something the value does not: leading
// zeros ("00123"), a percent sign, dashes in a code.
export function cellText(cell: { t?: string; v?: unknown; w?: string } | undefined, date: string | null): string {
  if (!cell || cell.v == null) return "";
  if (date) return date;
  const shown = String(cell.w ?? cell.v).trim();
  if (cell.t !== "n" || typeof cell.v !== "number") return shown;
  if (/^-?0\d/.test(shown)) return shown;
  const plain = parseSheetNumber(shown.replace(/(\d)\s+(?=\d)/g, "$1"));
  // Accounting formats show zero as "-".
  if (plain === null && !/^[^\da-z]*-[^\da-z]*$/i.test(shown)) return shown;
  // 15 digits is all Excel keeps; drops 14.499999999999998.
  return String(Number(cell.v.toPrecision(15)));
}
