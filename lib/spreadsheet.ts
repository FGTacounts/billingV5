import { t } from "@/lib/i18n";
import type { SampleHeader } from "@/lib/importSamples";
import { cellText } from "@/lib/sheetValues";

// SheetJS is loaded only when a file is actually picked. Imported at the top
// it rode along with every page that has an Import button — Dashboard (via the
// new-order sheet), Orders, Products, Customers, Expense, Settings — and made
// each of them about 110 kB heavier to open, for a button most visits never
// press. Same treatment as tesseract.js in ScanCheque and jszip in Invoices.
// One parser for csv/xls/xlsx alike (§Products: "support for all kinds of
// spreadsheet formats, csv, xls, xlsx…") — SheetJS reads all three from the
// same array-buffer entry point, so there's no format-specific branching.
// Header cells are normalized (lowercased, trimmed, spaces/dashes to
// underscores) so a human-typed sheet ("Stock On Hand", "Rack") lines up
// with the snake_case field names the import routes expect.
export async function parseSpreadsheetFile(file: File): Promise<Record<string, string>[]> {
  const [XLSX, buffer] = await Promise.all([import("xlsx"), file.arrayBuffer()]);
  // raw: a CSV's text stays as typed. SheetJS otherwise turns "2026-11-05"
  // and "05/11/2026" into its own idea of a date, month first.
  const workbook = XLSX.read(buffer, { type: "array", raw: true, cellNF: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];

  // Each cell is replaced by its text (lib/sheetValues.ts) before the rows are
  // read, so real dates arrive as yyyy-mm-dd and numbers unrounded.
  const date1904 = !!workbook.Workbook?.WBProps?.date1904;
  for (const ref of Object.keys(sheet)) {
    if (ref.startsWith("!")) continue;
    const cell = sheet[ref] as import("xlsx").CellObject;
    let date: string | null = null;
    if (cell.t === "n" && typeof cell.v === "number" && cell.v >= 1 && XLSX.SSF.is_date(String(cell.z ?? ""))) {
      const p = XLSX.SSF.parse_date_code(cell.v, { date1904 });
      if (p) date = `${p.y}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
    }
    const text = cellText(cell, date);
    sheet[ref] = { t: "s", v: text, w: text };
  }

  const rows: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "", raw: false });
  if (rows.length === 0) return [];

  const headers = (rows[0] as string[]).map(normalizeHeader);
  return rows
    .slice(1)
    .filter((row) => row.some((cell) => String(cell).trim() !== ""))
    .map((row) => {
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        if (h) obj[h] = String(row[i] ?? "").trim();
      });
      return obj;
    });
}

function normalizeHeader(raw: string): string {
  return String(raw ?? "")
    .trim()
    // The sample sheet marks a required column with a trailing star
    // ("Code*"). Left on, the filled-in sample came back with a column called
    // "code*", matched nothing, and was refused for missing its required
    // fields — the one file that should always import.
    .replace(/\s*\*+$/, "")
    // …or "(required)", the other way people write it.
    .replace(/\s*\(required\)$/i, "")
    .replace(/\s*\*+$/, "")
    .toLowerCase()
    .replace(/[\s-]+/g, "_");
}

// Client-side "download sample sheet" (§Products/§Customers: "give them an
// option to download sample data sheet"), an .xlsx since 2026-11-30 (owner:
// "Make the sample export sheet, have every data. Mark the required data
// points as required if a data has already been half entered"). Every column
// its importer reads, required ones headed "NAME *" on a red header, and one
// filled-in example row. Conditional formatting turns an empty required cell
// red as soon as anything else in its row is filled, so a half-entered row
// shows what it still needs. Only the sheet marks them: the importer's rules
// are unchanged and the " *" is stripped on upload (normalizeHeader). The
// legend sits on a second sheet, so the first one, which an upload reads,
// stays header row + data. A filename passed as .csv is saved as .xlsx.
export async function downloadSampleCsv(
  filename: string,
  headers: SampleHeader[],
  example: Record<string, string | number>
) {
  const buffer = await buildSampleXlsx(headers, [example]);
  saveBlob(new Blob([buffer], { type: XLSX_MIME }), toXlsxName(filename));
}

/** The sample workbook itself. Runs on the server too (app/api/ecommerce/sheet), where the phone gets it from. */
export async function buildSampleXlsx(headers: SampleHeader[], examples: Record<string, string | number>[]) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Data");
  const labels = headers.map((h) => (h.required ? `${h.key} *` : h.key));
  const headerRow = sheet.addRow(labels);
  for (const example of examples) {
    sheet.addRow(headers.map((h) => (h.formula ? null : example[h.key] ?? "")));
  }
  headerRow.font = { bold: true };
  const colOf = (key: string) => colLetter(headers.findIndex((x) => x.key === key) + 1);
  // Rows a worked-out column (Margin) is filled down to, so it is there on
  // every row someone types into, not just the example.
  const FORMULA_ROWS = 1000;
  headers.forEach((h, i) => {
    headerRow.getCell(i + 1).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: h.required ? "FFFFC7CE" : "FFEFEFEF" },
    };
    const column = sheet.getColumn(i + 1);
    if (h.numFmt) column.numFmt = h.numFmt;
    if (h.formula) {
      for (let r = 2; r <= FORMULA_ROWS; r++) {
        const cell = sheet.getRow(r).getCell(i + 1);
        cell.value = { formula: h.formula(colOf, r) };
        cell.numFmt = h.numFmt ?? "General";
        cell.font = { color: { argb: "FF6B6B6B" } };
      }
    }
    // Each column as wide as its widest entry (header or example), so
    // nothing is cut off and nothing needs widening by hand.
    const widest = Math.max(
      labels[i].length,
      ...examples.map((example) => String(h.formula ? "100%" : example[h.key] ?? "").length)
    );
    column.width = Math.min(50, Math.max(8, widest + 3));
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  // A row counts as started when any typed column has something in it; the
  // formula columns are always "filled", so they are left out of the count.
  const last = colLetter(headers.filter((h) => !h.formula).length);
  headers.forEach((h, i) => {
    if (!h.required) return;
    const col = colLetter(i + 1);
    sheet.addConditionalFormatting({
      ref: `${col}2:${col}2000`,
      rules: [
        {
          type: "expression",
          priority: 1,
          formulae: [`AND(COUNTA($A2:$${last}2)>0,LEN(TRIM(${col}2))=0)`],
          style: { fill: { type: "pattern", pattern: "solid", bgColor: { argb: "FFFF9999" } } },
        },
      ],
    });
  });

  const legend = wb.addWorksheet(t("ui.sampleLegendSheet"));
  legend.getColumn(1).width = 100;
  for (const line of [
    t("ui.sampleLegendRequired"),
    t("ui.sampleLegendHalfFilled"),
    t("ui.sampleLegendUpload"),
    examples.length === 1 ? t("ui.sampleLegendExample") : t("ui.sampleLegendExamples", { last: examples.length + 1 }),
  ]) {
    legend.addRow([line]);
  }

  return wb.xlsx.writeBuffer();
}

// A table already on screen saved as .xlsx (2026-11-30, owner: "Make all the
// exported orders xlsx and not csv"). Numbers stay numbers, so it sums.
export async function downloadTableXlsx(filename: string, head: string[], rows: (string | number)[][]) {
  const { default: ExcelJS } = await import("exceljs");
  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Sheet1");
  sheet.addRow(head).font = { bold: true };
  for (const r of rows) sheet.addRow(r);
  head.forEach((label, i) => {
    sheet.getColumn(i + 1).width = Math.max(10, Math.min(40, label.length + 4));
  });
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const buffer = await wb.xlsx.writeBuffer();
  saveBlob(new Blob([buffer], { type: XLSX_MIME }), toXlsxName(filename));
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

function toXlsxName(filename: string): string {
  return /\.(csv|xlsx?)$/i.test(filename) ? filename.replace(/\.(csv|xlsx?)$/i, ".xlsx") : `${filename}.xlsx`;
}

function colLetter(n: number): string {
  let s = "";
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
