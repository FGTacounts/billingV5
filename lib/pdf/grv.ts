import "server-only";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { invoiceDate, amountInWordsInvoice } from "@/lib/invoice-template";
import type { GrvDetail } from "@/lib/queries/grv";
import { t } from "@/lib/i18n";
import {
  A4,
  MARGIN,
  CONTENT_W,
  INK,
  MUTED,
  SHADE,
  LINE,
  drawLetterhead,
  embedPrintableFont,
  loadLogo,
  loadPng,
  wrapText,
  type Ctx,
} from "@/lib/pdf/invoice";

// The return invoice: one goods return (GRV) printed the way a tax invoice is
// (owner, 2026-12-11: "add details for the return invoices and returns (GRV),
// similar to invoice details, salesman - customer details... everything").
// Same letterhead, palette and blocks as lib/pdf/invoice.ts — the customer on
// the left, the return's numbers on the right, a salesman row, the products,
// then what the customer is credited and the signatures.
const AED = (n: number) => n.toFixed(2);

const COLS = { no: 24, sku: 70, desc: 253.28, qty: 50, unit: 62, value: 64 };
const RIGHT = new Set<keyof typeof COLS>(["qty", "unit", "value"]);

function columnRules(ctx: Ctx, top: number, h: number) {
  let x = MARGIN;
  const widths = Object.values(COLS);
  for (let i = 0; i < widths.length - 1; i++) {
    x += widths[i];
    ctx.page.drawLine({ start: { x, y: top }, end: { x, y: top - h }, thickness: 0.4, color: LINE });
  }
}

function tableHeader(ctx: Ctx, y: number): number {
  const h = 18;
  ctx.page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, color: SHADE });
  const labels: [string, keyof typeof COLS][] = [
    [t("documents.columnNo"), "no"],
    [t("documents.sku"), "sku"],
    [t("documents.columnDescription"), "desc"],
    [t("documents.columnQty"), "qty"],
    [t("grvDoc.columnValueEach"), "unit"],
    [t("grvDoc.columnValue"), "value"],
  ];
  let x = MARGIN;
  for (const [label, key] of labels) {
    const w = COLS[key];
    const tx = RIGHT.has(key) ? x + w - 4 - ctx.bold.widthOfTextAtSize(label, 7) : x + 3;
    ctx.page.drawText(label, { x: tx, y: y - 12, size: 7, font: ctx.bold, color: INK });
    x += w;
  }
  columnRules(ctx, y, h);
  ctx.page.drawRectangle({ x: MARGIN, y: y - h, width: CONTENT_W, height: h, borderColor: LINE, borderWidth: 0.75 });
  return y - h;
}

function tableRow(ctx: Ctx, y: number, no: number, line: GrvDetail["lines"][number]): number {
  const h = 15;
  let x = MARGIN;
  const cell = (text: string, key: keyof typeof COLS) => {
    const w = COLS[key];
    const fitted = wrapText(text, ctx.font, 7.5, w - 7)[0] ?? "";
    const tx = RIGHT.has(key) ? x + w - 4 - ctx.font.widthOfTextAtSize(fitted, 7.5) : x + 3;
    ctx.page.drawText(fitted, { x: tx, y: y - 11, size: 7.5, font: ctx.font, color: INK });
    x += w;
  };
  cell(String(no), "no");
  cell(line.sku, "sku");
  cell(line.name || line.productId, "desc");
  cell(String(line.qty), "qty");
  cell(AED(line.unitValue), "unit");
  cell(AED(line.value), "value");
  ctx.page.drawLine({ start: { x: MARGIN, y: y - h }, end: { x: A4.w - MARGIN, y: y - h }, thickness: 0.4, color: LINE });
  columnRules(ctx, y, h);
  ctx.page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN, y: y - h }, thickness: 0.4, color: LINE });
  ctx.page.drawLine({ start: { x: A4.w - MARGIN, y }, end: { x: A4.w - MARGIN, y: y - h }, thickness: 0.4, color: LINE });
  return y - h;
}

export async function buildGrvPdf(grv: GrvDetail): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await embedPrintableFont(doc, StandardFonts.Helvetica);
  const bold = await embedPrintableFont(doc, StandardFonts.HelveticaBold);
  const ctx: Ctx = {
    doc,
    page: doc.addPage([A4.w, A4.h]),
    font,
    bold,
    logo: await loadLogo(doc),
    brandStrip: await loadPng(doc, "brand/brands-footer.png"),
  };
  const title = { title: t("grvDoc.title") };
  let y = drawLetterhead(ctx, title);
  const dash = t("common.notSet");

  // Customer (left) and the return's numbers (right) — the invoice's
  // Bill To and Cust/Inv boxes.
  const blockH = 104;
  const top = y;
  const bottom = top - blockH;
  const leftW = 300;
  const rightW = CONTENT_W - leftW;
  ctx.page.drawRectangle({ x: MARGIN, y: bottom, width: leftW, height: blockH, borderColor: LINE, borderWidth: 0.75 });
  let cy = top - 12;
  ctx.page.drawText(t("grvDoc.returnedBy"), { x: MARGIN + 6, y: cy, size: 9, font: bold, color: INK });
  cy -= 14;
  for (const line of wrapText(grv.customer.name || dash, bold, 9, leftW - 12)) {
    ctx.page.drawText(line, { x: MARGIN + 6, y: cy, size: 9, font: bold, color: INK });
    cy -= 11;
  }
  const customerLines = [
    grv.customer.address,
    grv.customer.district,
    grv.customer.phone && t("grvDoc.phone", { phone: grv.customer.phone }),
  ].filter(Boolean) as string[];
  for (const text of customerLines) {
    for (const wrapped of wrapText(text, font, 8, leftW - 12)) {
      if (cy < bottom + 20) break;
      ctx.page.drawText(wrapped, { x: MARGIN + 6, y: cy, size: 8, font, color: MUTED });
      cy -= 10;
    }
  }
  if (grv.customer.vatNumber) {
    ctx.page.drawText(t("documents.vatNo", { number: grv.customer.vatNumber }), {
      x: MARGIN + 6,
      y: bottom + 9,
      size: 7.5,
      font,
      color: MUTED,
    });
  }

  const infoX = MARGIN + leftW;
  ctx.page.drawRectangle({ x: infoX, y: bottom, width: rightW, height: blockH, borderColor: LINE, borderWidth: 0.75 });
  const info: [string, string][] = [
    [t("documents.custNo"), grv.customer.code || dash],
    [t("grvDoc.grvNo"), grv.grvNumber != null ? grv.label : dash],
    [t("grvDoc.grvDate"), invoiceDate(grv.date)],
    [t("grvDoc.status"), t(grv.status === "approved" ? "grvExcel.approved" : "grvExcel.pending")],
    [t("grvDoc.receiptNo"), grv.payment?.receiptNumber || dash],
  ];
  const rowH = blockH / info.length;
  const labelW = rightW * 0.42;
  info.forEach(([label, value], i) => {
    const rowTop = top - i * rowH;
    if (i > 0) ctx.page.drawLine({ start: { x: infoX, y: rowTop }, end: { x: infoX + rightW, y: rowTop }, thickness: 0.5, color: LINE });
    ctx.page.drawLine({ start: { x: infoX + labelW, y: rowTop }, end: { x: infoX + labelW, y: rowTop - rowH }, thickness: 0.5, color: LINE });
    ctx.page.drawText(label, { x: infoX + 5, y: rowTop - rowH / 2 - 3, size: 8, font, color: MUTED });
    ctx.page.drawText(value, { x: infoX + labelW + 5, y: rowTop - rowH / 2 - 3, size: 8, font: bold, color: INK });
  });
  y = bottom;

  // Salesman row — who looks after the customer, who raised the return, who
  // approved it — as the invoice's salesman row.
  const people: [string, string][] = [
    [t("documents.salesmanName"), grv.salesman?.name || dash],
    [t("documents.salesmanNo"), grv.salesman?.phone || ""],
    [t("grvDoc.raisedBy"), grv.raisedBy?.name || dash],
    [t("grvDoc.raisedByNo"), grv.raisedBy?.phone || ""],
    [t("grvDoc.approvedBy"), grv.approvedBy?.name || (grv.status === "approved" ? dash : t("grvExcel.pending"))],
    [t("grvDoc.creditNote"), grv.payment?.creditNote || ""],
  ];
  const cellW = CONTENT_W / people.length;
  const headH = 16;
  const valH = 18;
  ctx.page.drawRectangle({ x: MARGIN, y: y - headH, width: CONTENT_W, height: headH, color: SHADE });
  people.forEach(([label, value], i) => {
    const x = MARGIN + i * cellW + 4;
    ctx.page.drawText(label, { x, y: y - 11, size: 7.5, font: bold, color: INK });
    const fitted = wrapText(value, font, 7.5, cellW - 8)[0] ?? "";
    ctx.page.drawText(fitted, { x, y: y - headH - 13, size: 7.5, font, color: INK });
  });
  ctx.page.drawRectangle({ x: MARGIN, y: y - headH - valH, width: CONTENT_W, height: headH + valH, borderColor: LINE, borderWidth: 0.75 });
  for (let i = 1; i < people.length; i++) {
    const lx = MARGIN + i * cellW;
    ctx.page.drawLine({ start: { x: lx, y }, end: { x: lx, y: y - headH - valH }, thickness: 0.5, color: LINE });
  }
  y = y - headH - valH - 10;

  // The products that came back.
  y = tableHeader(ctx, y);
  const FOOTER_RESERVE = 200;
  if (grv.lines.length === 0) {
    ctx.page.drawText(t("grvExcel.noProducts"), { x: MARGIN + 6, y: y - 12, size: 8, font, color: MUTED });
    y -= 18;
  }
  grv.lines.forEach((line, i) => {
    if (y - 15 < FOOTER_RESERVE) {
      ctx.page = doc.addPage([A4.w, A4.h]);
      y = drawLetterhead(ctx, title) - 20;
      y = tableHeader(ctx, y);
    }
    y = tableRow(ctx, y, i + 1, line);
  });

  // What the customer is credited.
  const totalsW = 220;
  let fy = y - 18;
  const row = (label: string, value: string, strong = false) => {
    const size = strong ? 10 : 8.5;
    const f = strong ? bold : font;
    ctx.page.drawText(label, { x: MARGIN, y: fy, size, font: f, color: strong ? INK : MUTED });
    ctx.page.drawText(value, { x: MARGIN + totalsW - f.widthOfTextAtSize(value, size), y: fy, size, font: f, color: INK });
    fy -= strong ? 16 : 14;
  };
  row(t("grvDoc.productsValue"), AED(grv.linesValue));
  row(t("grvDoc.amountCredited"), AED(grv.credit), true);
  fy -= 4;
  ctx.page.drawText(t("documents.amountInWords"), { x: MARGIN, y: fy, size: 8, font: bold, color: INK });
  fy -= 11;
  for (const line of wrapText(amountInWordsInvoice(grv.credit), font, 8, totalsW)) {
    ctx.page.drawText(line, { x: MARGIN, y: fy, size: 8, font, color: MUTED });
    fy -= 10;
  }
  if (grv.notes) {
    fy -= 4;
    ctx.page.drawText(t("grvDoc.note"), { x: MARGIN, y: fy, size: 8, font: bold, color: INK });
    fy -= 11;
    for (const line of wrapText(grv.notes, font, 8, totalsW).slice(0, 4)) {
      ctx.page.drawText(line, { x: MARGIN, y: fy, size: 8, font, color: MUTED });
      fy -= 10;
    }
  }

  const sigX = MARGIN + totalsW + 20;
  let sy = y - 18;
  ctx.page.drawText(t("documents.customerSignatureLine1"), { x: sigX, y: sy, size: 8, font: bold, color: INK });
  sy -= 10;
  ctx.page.drawText(t("documents.customerSignatureLine2"), { x: sigX, y: sy, size: 8, font: bold, color: INK });
  sy -= 40;
  ctx.page.drawText(t("documents.companySignatureLine1"), { x: sigX, y: sy, size: 8, font: bold, color: INK });
  sy -= 10;
  ctx.page.drawText(t("documents.companySignatureLine2"), { x: sigX, y: sy, size: 8, font: bold, color: INK });

  if (ctx.brandStrip) {
    const stripH = CONTENT_W / (ctx.brandStrip.width / ctx.brandStrip.height);
    ctx.page.drawImage(ctx.brandStrip, { x: MARGIN, y: 20, width: CONTENT_W, height: Math.min(stripH, 40) });
  }

  return doc.save();
}
