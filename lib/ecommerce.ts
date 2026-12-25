import type { OrderStatus } from "@/lib/types/db";

// The E-commerce tab: products billed to Amazon and noon.
//
// Owner, 2026-12-25: "the products billed here are removed from the stock.
// Sales are not added until the end of the month or whenever the manager does
// it ... the prices received changes almost every order."
//
// So a line lives in two steps: billed (the stock leaves), then sold (it is on
// an invoice at what the marketplace paid). The database does both:
// scratchpad/RUN-ME-59-ecommerce.sql. The app's EcommerceModels.swift is the
// same; change both.

export type Marketplace = "amazon" | "noon";
/** Sent from here (Seller), or from the marketplace's own warehouse. */
export type Channel = "seller" | "fulfilled";

export const MARKETPLACES: Marketplace[] = ["amazon", "noon"];
export const CHANNELS: Channel[] = ["seller", "fulfilled"];

// Brand names: the same in every language, so not in the catalogue. FBN is
// noon's own name for what Amazon calls FBA.
export const MARKETPLACE_NAME: Record<Marketplace, string> = { amazon: "Amazon", noon: "noon" };
export const FULFILLED_NAME: Record<Marketplace, string> = { amazon: "FBA", noon: "FBN" };

export interface EcommerceInvoice {
  id: string;
  invoice_number: string | null;
  status: OrderStatus;
  deleted_at: string | null;
  billed_at: string | null;
  subtotal: number;
  vat_amount: number;
  total: number;
}

export interface EcommerceLine {
  id: string;
  line_no: number;
  billed_on: string;
  product_id: string | null;
  sku: string;
  description: string;
  qty: number;
  order_ref: string | null;
  note: string | null;
  /** What came in for the whole line, after the marketplace's cuts, before VAT. */
  received: number | null;
  /** Pieces sold when fewer than `qty`; null = all of them. */
  sold_qty: number | null;
  sold_at: string | null;
  order: EcommerceInvoice | null;
}

export interface EcommerceMonth {
  marketplace: Marketplace;
  channel: Channel;
  /** YYYY-MM */
  month: string;
  lines: number;
  waiting: number;
}

export interface ShortShelf {
  sku: string;
  need: number;
  have: number;
}

/**
 * waiting   stock gone, no amount received yet
 * ready     amount received typed in, not on an invoice yet
 * sold      on an invoice
 * returned  its invoice was deleted or un-approved in Orders, and that puts
 *           the stock back on the shelf
 */
export type LineState = "waiting" | "ready" | "sold" | "returned";

const BILLED: readonly string[] = ["approved", "delivering", "delivered"];

export function lineState(line: Pick<EcommerceLine, "sold_at" | "received" | "order">): LineState {
  if (!line.sold_at) return line.received == null ? "waiting" : "ready";
  const o = line.order;
  return o && !o.deleted_at && BILLED.includes(o.status) ? "sold" : "returned";
}

export function isMarketplace(v: unknown): v is Marketplace {
  return v === "amazon" || v === "noon";
}
export function isChannel(v: unknown): v is Channel {
  return v === "seller" || v === "fulfilled";
}
export function isMonthKey(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}
/** First and last day of a YYYY-MM month, as yyyy-mm-dd. */
export function monthDays(month: string): { from: string; to: string } {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
/** Today where the business is, whatever clock the server or browser keeps. */
export function dubaiToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 4 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
/** The date an invoice for this month gets: its last day, or today while it is still running. */
export function invoiceDateFor(month: string, today: string): string {
  const { to } = monthDays(month);
  return to < today ? to : today;
}
