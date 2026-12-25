import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { t } from "@/lib/i18n";
import { supabaseCaller } from "@/lib/supabase/server";
import { buildSampleXlsx, XLSX_MIME } from "@/lib/spreadsheet";
import {
  ECOMMERCE_DAILY_HEADERS,
  ECOMMERCE_ORDERS_HEADERS,
  ecommerceDailyExamples,
  ecommerceOrdersExamples,
} from "@/lib/importSamples";
import { dbError, ecommerceManager, monthLines, refused } from "@/lib/ecommerce-server";
import {
  dubaiToday,
  FULFILLED_NAME,
  isChannel,
  isMarketplace,
  isMonthKey,
  lineState,
  type EcommerceLine,
} from "@/lib/ecommerce";

export const runtime = "nodejs";

function file(buffer: ExcelJS.Buffer, name: string) {
  return new NextResponse(buffer, {
    headers: { "Content-Type": XLSX_MIME, "Content-Disposition": `attachment; filename="${name}.xlsx"` },
  });
}

// The three sheets of the E-commerce tab, for the web and the app alike:
//   kind=daily   sample for a day's products
//   kind=orders  sample for many orders at once
//   kind=month   one month's lines; fill in Received Total and upload it back
export async function GET(req: NextRequest) {
  if (!(await ecommerceManager())) return refused();
  const q = req.nextUrl.searchParams;
  const kind = q.get("kind");
  const today = dubaiToday();
  if (kind === "daily") {
    return file(await buildSampleXlsx(ECOMMERCE_DAILY_HEADERS, ecommerceDailyExamples(today)), "daily-products-sample");
  }
  if (kind === "orders") {
    return file(await buildSampleXlsx(ECOMMERCE_ORDERS_HEADERS, ecommerceOrdersExamples(today)), "large-orders-sample");
  }

  const [marketplace, channel, month] = [q.get("marketplace"), q.get("channel"), q.get("month")];
  if (kind !== "month" || !isMarketplace(marketplace) || !isChannel(channel) || !isMonthKey(month)) {
    return NextResponse.json({ error: t("ecommerce.badRequest") }, { status: 400 });
  }
  let lines: EcommerceLine[];
  try {
    lines = await monthLines(supabaseCaller(), marketplace, channel, month);
  } catch (e) {
    return dbError(e as { code?: string; message: string });
  }

  const wb = new ExcelJS.Workbook();
  const sheet = wb.addWorksheet("Data");
  // Headings lib/importAliases.ts reads back. Oldest first, as a statement is.
  sheet.columns = [
    { header: "Line No", width: 10 },
    { header: "Date", width: 13, style: { numFmt: "@" } },
    { header: "Order No", width: 24, style: { numFmt: "@" } },
    { header: "Article", width: 16, style: { numFmt: "@" } },
    { header: "Description", width: 42 },
    { header: "Quantity", width: 11 },
    { header: "Sold Qty", width: 11 },
    { header: "Received Total", width: 17, style: { numFmt: "0.00" } },
    { header: "Note", width: 24 },
    { header: "Status", width: 18 },
    { header: "Invoice", width: 12 },
  ];
  sheet.getRow(1).font = { bold: true };
  for (const col of [7, 8]) {
    sheet.getRow(1).getCell(col).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE699" } };
  }
  for (const l of [...lines].reverse()) {
    sheet.addRow([
      l.line_no,
      l.billed_on,
      l.order_ref ?? "",
      l.sku,
      l.description,
      l.qty,
      l.sold_qty ?? l.qty,
      l.received,
      l.note ?? "",
      t(`ecommerce.state.${lineState(l)}`),
      l.order?.invoice_number ?? "",
    ]);
  }
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  const channelName = channel === "seller" ? "seller" : FULFILLED_NAME[marketplace].toLowerCase();
  return file(await wb.xlsx.writeBuffer(), `${marketplace}-${channelName}-${month}`);
}
