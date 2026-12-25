import { t } from "@/lib/i18n";
import type { Channel, EcommerceLine, EcommerceMonth, Marketplace, ShortShelf } from "@/lib/ecommerce";

// The browser's side of app/api/ecommerce.

export interface Page {
  marketplace: Marketplace;
  channel: Channel;
}

export interface MonthData {
  /** false until RUN-ME-59 has been run. */
  ready: boolean;
  months: EcommerceMonth[];
  lines: EcommerceLine[];
}

export interface SalesSetup {
  customers: { id: string; name: string; code: string | null; vat_rate: number }[];
  sellers: { id: string; name: string }[];
  customer_id: string | null;
  salesman_id: string;
}

export interface ImportResult {
  billed: number;
  received: number;
  skipped: number;
  closed: number;
  month: string | null;
}

/** The server wants a yes first: a shelf is short, or rows look billed already. */
export type Asked = { short: ShortShelf[] } | { repeats: number; rows: number };

/** A refused sheet, with what is wrong row by row. */
export class SheetRefused extends Error {
  constructor(message: string, readonly problems: string[]) {
    super(message);
  }
}

async function call<T>(path: string, method = "GET", body?: unknown): Promise<T | Asked> {
  const res = await fetch(`/api/ecommerce${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 409) return data as Asked;
  if (!res.ok) {
    const message = (data as { error?: string }).error ?? t("ecommerce.failed");
    const problems = (data as { problems?: string[] }).problems;
    throw problems ? new SheetRefused(message, problems) : new Error(message);
  }
  return data as T;
}

export function wasAsked(r: object): r is Asked {
  return "short" in r || "repeats" in r;
}

export function fetchEcommerceMonth(page: Page, month: string) {
  return call<MonthData>(`?${new URLSearchParams({ ...page, month })}`) as Promise<MonthData>;
}

export interface NewLine {
  product_id: string;
  qty: number;
  billed_on: string;
  order_ref: string | null;
}

export function billProducts(page: Page, rows: NewLine[], allowShort: boolean) {
  return call<{ billed: number }>("", "POST", { action: "bill", ...page, rows, allowShort });
}

export function saveReceived(page: Page, id: string, received: number | null, sold_qty: number | null) {
  return call("", "POST", { action: "received", ...page, id, received, sold_qty });
}

export function putBack(id: string, qty: number) {
  return call<{ left: number }>("", "POST", { action: "put_back", id, qty });
}

export function importSheet(
  page: Page,
  rows: Record<string, string>[],
  answers: { repeats?: "skip" | "bill"; allowShort?: boolean }
) {
  return call<ImportResult>("/import", "POST", { ...page, rows, ...answers });
}

export function fetchSalesSetup(marketplace: Marketplace) {
  return call<SalesSetup>(`/sales?marketplace=${marketplace}`) as Promise<SalesSetup>;
}

export function addSales(
  page: Page,
  input: { month: string; lines: string[]; customer_id: string; salesman_id: string; date: string }
) {
  return call("/sales", "POST", { ...page, ...input }) as Promise<{ invoice_number: string; total: number }>;
}

export function undoSales(orderId: string) {
  return call("/sales", "DELETE", { order_id: orderId });
}

export function sheetUrl(kind: "daily" | "orders" | "month", page: Page, month: string): string {
  return `/api/ecommerce/sheet?${new URLSearchParams({ kind, ...page, month })}`;
}
