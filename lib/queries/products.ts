import type { SupabaseClient } from "@supabase/supabase-js";
import type { Product } from "@/lib/types/db";
import { BILLED_STATUSES } from "@/lib/billedStatuses";
import { billingDateColumn } from "@/lib/billingDate";
import { calendarDaysSince, grnStock, type GrnReceipt, type GrnStock } from "@/lib/grn";
import { t } from "@/lib/i18n";
import { fetchAllForIds } from "@/lib/paging";

// Routed through /api/products (service-role) rather than a direct client
// query — there's no products_safe view anymore (removed from the live
// schema) and direct RLS-enforced writes against `products` are broken
// today (current_role_is() references a dropped column). The route does
// the role-based column masking that the view used to.
export async function fetchProducts(
  supabase: SupabaseClient,
  opts: { activeOnly?: boolean; search?: string; limit?: number; stockGroupId?: string } = {}
): Promise<Product[]> {
  const params = new URLSearchParams();
  if (opts.activeOnly === false) params.set("activeOnly", "false");
  if (opts.search) params.set("search", opts.search);
  if (opts.limit) params.set("limit", String(opts.limit));
  if (opts.stockGroupId) params.set("stockGroup", opts.stockGroupId);
  const res = await fetch(`/api/products?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.loadFailed"));
  return data.products as Product[];
}

export async function createProduct(
  supabase: SupabaseClient,
  input: Partial<Product>,
  // An admin has been warned the article has no cost (lib/articleCost.ts).
  opts: { confirmNoCost?: boolean } = {}
) {
  const res = await fetch("/api/products", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts.confirmNoCost ? { ...input, confirmNoCost: true } : input),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.createFailed"));
  return {
    overridesDropped: Boolean(data.overridesDropped),
    brandDropped: Boolean(data.brandDropped),
    extrasDropped: Boolean(data.extrasDropped),
  };
}

export async function updateProduct(
  supabase: SupabaseClient,
  id: string,
  input: Partial<Product>,
  // An admin has been warned the article's cost is being cleared.
  opts: { confirmNoCost?: boolean } = {}
) {
  const res = await fetch("/api/products", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(opts.confirmNoCost ? { id, ...input, confirmNoCost: true } : { id, ...input }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.updateFailed"));
  return {
    overridesDropped: Boolean(data.overridesDropped),
    brandDropped: Boolean(data.brandDropped),
    extrasDropped: Boolean(data.extrasDropped),
  };
}

export interface StockGroupMember {
  id: string;
  sku: string;
  stock_on_hand: number | null;
}

// Links `productId` and `partnerId` so they sell from one stock figure. Every
// SKU already sharing with either side joins too (RUN-ME-39 link_stock);
// nothing is taken off a shelf and nothing needs confirming.
export async function linkStock(
  productId: string,
  partnerId: string
): Promise<{ stockGroupId: string | null; members: StockGroupMember[]; cost: number | null }> {
  const res = await fetch("/api/products/link-stock", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, partnerId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.shareStockFailed"));
  // `cost` is the cost every SKU on the merged shelf now carries (RUN-ME-43):
  // the product open in the editor's, or the combo's parts' total. null when
  // nobody on it has one, or before RUN-ME-43 is run.
  return {
    stockGroupId: (data.stockGroupId as string | null) ?? null,
    members: data.members as StockGroupMember[],
    cost: data.cost == null ? null : Number(data.cost),
  };
}

export async function unlinkStock(productId: string): Promise<void> {
  const res = await fetch("/api/products/link-stock", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.stopSharingStockFailed"));
}

// Combos (RUN-ME-39): a product sold as a set of its parts, `qty` of each
// (RUN-ME-40). Its stock is how many whole sets they make, kept by the
// database.
export interface ComboPart extends StockGroupMember {
  /** How many of this part go into one set. 1 until RUN-ME-40 is run. */
  qty: number;
}

export interface ComboInfo {
  parts: ComboPart[];
  partOf: StockGroupMember[];
  /** false until RUN-ME-39 has been run. */
  ready: boolean;
  /** false until RUN-ME-40 has been run: no quantity to change yet. */
  quantities: boolean;
  /**
   * What the combo costs: each part's cost × its quantity, added up
   * (RUN-ME-43). null when it is not a combo, a part has no cost yet, the
   * viewer may not see cost, or RUN-ME-43 has not been run — the cost is
   * then typed as before.
   */
  comboCost: number | null;
}

/** How many whole sets `parts` make; null when no part keeps a count. */
export function comboSets(parts: ComboPart[]): number | null {
  const sets = parts
    .filter((p) => p.stock_on_hand != null)
    .map((p) => Math.floor(Math.max(0, p.stock_on_hand as number) / Math.max(1, p.qty)));
  return sets.length > 0 ? Math.min(...sets) : null;
}

export async function fetchCombo(productId: string): Promise<ComboInfo> {
  const res = await fetch(`/api/products/combo?productId=${encodeURIComponent(productId)}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.comboLoadFailed"));
  return {
    parts: data.parts ?? [],
    partOf: data.partOf ?? [],
    ready: data.ready !== false,
    quantities: data.quantities === true,
    comboCost: data.comboCost == null ? null : Number(data.comboCost),
  };
}

async function changeCombo(
  method: "POST" | "DELETE" | "PATCH",
  comboId: string,
  partId: string,
  fallback: string,
  qty?: number
): Promise<{ parts: ComboPart[]; comboStock: number | null; comboCost: number | null }> {
  const res = await fetch("/api/products/combo", {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ comboId, partId, qty }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? fallback);
  return {
    parts: data.parts ?? [],
    comboStock: data.comboStock ?? null,
    comboCost: data.comboCost == null ? null : Number(data.comboCost),
  };
}

export function addComboPart(comboId: string, partId: string) {
  return changeCombo("POST", comboId, partId, t("products.comboAddFailed"));
}

export function removeComboPart(comboId: string, partId: string) {
  return changeCombo("DELETE", comboId, partId, t("products.comboRemoveFailed"));
}

/** How many of `partId` go into one set of the combo (RUN-ME-40). */
export function setComboPartQty(comboId: string, partId: string, qty: number) {
  return changeCombo("PATCH", comboId, partId, t("products.comboQtyFailed"), qty);
}

export interface TopSeller {
  productId: string | null;
  sku: string;
  name: string;
  units: number;
  value: number; // AED, before VAT
}

// The summary card at the top of Products. Manager-only: `valueAtCost` is
// every article's cost added up.
export interface ProductSummary {
  stock: {
    articles: number; // active articles
    inStock: number;
    outOfStock: number;
    units: number; // pieces on the shelves, a shared shelf counted once
    valueAtCost: number;
    valueAtPrice: number; // at list price, before VAT
    inStockNoCost: number; // in stock with no cost, so missing from valueAtCost
  };
  month: {
    units: number;
    value: number; // AED, before VAT
    articlesSold: number;
    top: TopSeller[]; // by pieces
  };
}

// `from` / `to` are the month where the person is, the way Orders' "This
// month" and Sales work it out (monthBounds) — the server runs in UTC.
export async function fetchProductSummary(window: { from: Date; to: Date }): Promise<ProductSummary> {
  const params = new URLSearchParams({ from: window.from.toISOString(), to: window.to.toISOString() });
  const res = await fetch(`/api/products/summary?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error ?? t("products.summaryFailed"));
  return data.summary as ProductSummary;
}

export interface ProductInsight {
  vac: number | null; // landing cost, from the most recent purchase (GRN)
  vacChina: number | null; // china cost (¥), pre-landing, most recent purchase
  sad: number | null; // days since that most recent GRN — used when no stock can be dated (lib/grn.ts)
  receipts: GrnReceipt[]; // every GRN of this product's shelf
  avgMonthlySold: number; // avg units sold/month over the lookback window
  sold90d: number; // raw units sold in the lookback window (approved orders) — field name kept for the 90d default, actual window is whatever `days` was passed
  sale90d: number; // revenue in the lookback window (sum of unit_price * qty)
}

// Manager-only expanded-row figures (§1.7). Real underlying data (purchases,
// approved order_items), not fabricated — SAD/VAC come from the most
// recent GRN per product; SHD (stock ÷ avg monthly sale) is left for the
// caller to compute once it also has stock_on_hand. `days` is the Sale/Sold
// lookback window (§Products: "Adjust View columns need date/time range
// adjustability, e.g. switch from 90 days to 30 days") — defaults to 90.
// A sold-items period as instants (both ends included) — see rangeInstants
// in components/ui/DateRangePicker.
export interface SoldWindow {
  from: Date;
  to: Date;
}

const PAGE = 1000; // PostgREST's row cap per request
const IN_BATCH = 200; // ids per .in() — keeps the request URL short

// Ids of billed orders whose billing date (lib/billingDate.ts — never
// updated_at once RUN-ME-27 is in) falls inside the window. Paged.
async function billedOrderIds(supabase: SupabaseClient, window: SoldWindow): Promise<string[]> {
  const col = await billingDateColumn(supabase);
  const ids: string[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await supabase
      .from("orders")
      .select("id")
      .in("status", BILLED_STATUSES)
      .gte(col, window.from.toISOString())
      .lte(col, window.to.toISOString())
      .order("id")
      .range(offset, offset + PAGE - 1);
    if (error) throw error;
    for (const o of data ?? []) ids.push(o.id);
    if (!data || data.length < PAGE) break;
  }
  return ids;
}

// Adds each line's qty and qty × unit_price into the two maps. Reads
// order_items_safe and never unit_cost/cost (staff get 42501 for those).
// `productIds` null means every product.
async function addSoldLines(
  supabase: SupabaseClient,
  orderIds: string[],
  productIds: string[] | null,
  qtyBy: Map<string, number>,
  valueBy: Map<string, number>
): Promise<void> {
  for (let i = 0; i < orderIds.length; i += IN_BATCH) {
    const batch = orderIds.slice(i, i + IN_BATCH);
    for (let offset = 0; ; offset += PAGE) {
      let q = supabase
        .from("order_items_safe")
        .select("id, product_id, ordered_qty, picked_qty, unit_price")
        .in("order_id", batch);
      if (productIds) q = q.in("product_id", productIds);
      const { data, error } = await q.order("id").range(offset, offset + PAGE - 1);
      if (error) throw error;
      for (const it of data ?? []) {
        if (!it.product_id) continue;
        const qty = Number(it.picked_qty ?? it.ordered_qty ?? 0);
        qtyBy.set(it.product_id, (qtyBy.get(it.product_id) ?? 0) + qty);
        valueBy.set(it.product_id, (valueBy.get(it.product_id) ?? 0) + qty * Number(it.unit_price ?? 0));
      }
      if (!data || data.length < PAGE) break;
    }
  }
}

export interface SoldTotal {
  qty: number;
  value: number;
}

// Qty and sale value per product across the WHOLE catalogue for billed
// orders in the window — feeds the "Most sold" / "Highest value sold"
// sorts. Products that sold nothing are simply absent from the map.
export async function fetchSoldTotals(
  supabase: SupabaseClient,
  window: SoldWindow
): Promise<Map<string, SoldTotal>> {
  const orderIds = await billedOrderIds(supabase, window);
  const qtyBy = new Map<string, number>();
  const valueBy = new Map<string, number>();
  await addSoldLines(supabase, orderIds, null, qtyBy, valueBy);
  const out = new Map<string, SoldTotal>();
  for (const [id, qty] of qtyBy) out.set(id, { qty, value: valueBy.get(id) ?? 0 });
  return out;
}

type LatestPurchase = { china: number | null; landing: number | null; grn: string };

async function latestPurchases(supabase: SupabaseClient, ids: string[]): Promise<Map<string, LatestPurchase>> {
  const out = new Map<string, LatestPurchase>();
  for (let i = 0; i < ids.length; i += IN_BATCH) {
    const { data } = await supabase
      .from("purchases")
      .select("product_id, china_cost, landing_cost, grn_date")
      .in("product_id", ids.slice(i, i + IN_BATCH))
      .order("grn_date", { ascending: false });
    for (const p of data ?? []) {
      if (!out.has(p.product_id)) out.set(p.product_id, { china: p.china_cost, landing: p.landing_cost, grn: p.grn_date });
    }
  }
  return out;
}

// Fills `latest` for products with no purchase of their own from their
// shared-stock shelf, then (for combos) from their parts. Best effort: a
// missing table/column (RUN-ME-39/40 not run) just leaves VAC empty.
async function borrowLinkedVac(
  supabase: SupabaseClient,
  productIds: string[],
  latest: Map<string, LatestPurchase>
): Promise<void> {
  const missing = productIds.filter((id) => !latest.get(id)?.landing);
  if (missing.length === 0) return;

  // 1. Shelf-mates (same stock_group_id).
  const groupOf = new Map<string, string>();
  for (let i = 0; i < missing.length; i += IN_BATCH) {
    const { data } = await supabase
      .from("products")
      .select("id, stock_group_id")
      .in("id", missing.slice(i, i + IN_BATCH))
      .not("stock_group_id", "is", null);
    for (const r of data ?? []) groupOf.set(r.id as string, r.stock_group_id as string);
  }
  const groups = [...new Set(groupOf.values())];
  const membersOf = new Map<string, string[]>();
  for (let i = 0; i < groups.length; i += IN_BATCH) {
    const { data } = await supabase
      .from("products")
      .select("id, stock_group_id")
      .in("stock_group_id", groups.slice(i, i + IN_BATCH));
    for (const r of data ?? []) {
      const g = r.stock_group_id as string;
      membersOf.set(g, [...(membersOf.get(g) ?? []), r.id as string]);
    }
  }
  const mateIds = [...new Set([...membersOf.values()].flat())];
  const mateLatest = await latestPurchases(supabase, mateIds);
  for (const id of missing) {
    const g = groupOf.get(id);
    if (!g) continue;
    let best: LatestPurchase | undefined;
    for (const m of membersOf.get(g) ?? []) {
      const lp = mateLatest.get(m);
      if (lp?.landing != null && (!best || lp.grn > best.grn)) best = lp;
    }
    if (best) latest.set(id, best);
  }

  // 2. Combos: parts' VAC × qty. A SKU sharing a combo's shelf uses that
  // combo's parts.
  const still = missing.filter((id) => !latest.get(id)?.landing);
  if (still.length === 0) return;
  const shelfOf = (id: string) => {
    const g = groupOf.get(id);
    return g ? (membersOf.get(g) ?? [id]) : [id];
  };
  const comboCandidates = [...new Set(still.flatMap(shelfOf))];
  const partsOf = new Map<string, { part: string; qty: number }[]>();
  for (let i = 0; i < comboCandidates.length; i += IN_BATCH) {
    const { data, error } = await supabase
      .from("product_combo_parts")
      .select("*")
      .in("combo_id", comboCandidates.slice(i, i + IN_BATCH));
    if (error) return;
    for (const r of data ?? []) {
      const c = r.combo_id as string;
      partsOf.set(c, [...(partsOf.get(c) ?? []), { part: r.part_id as string, qty: Number(r.qty ?? 1) }]);
    }
  }
  const partIds = [...new Set([...partsOf.values()].flat().map((x) => x.part))];
  if (partIds.length === 0) return;
  const partLatest = await latestPurchases(supabase, partIds);
  for (const id of still) {
    const combo = shelfOf(id).find((m) => partsOf.has(m));
    if (!combo) continue;
    const parts = partsOf.get(combo)!;
    let landing = 0;
    let china: number | null = 0;
    let grn = "";
    let complete = true;
    for (const { part, qty } of parts) {
      const lp = partLatest.get(part);
      if (lp?.landing == null) { complete = false; break; }
      landing += Number(lp.landing) * qty;
      china = china != null && lp.china != null ? china + Number(lp.china) * qty : null;
      if (lp.grn > grn) grn = lp.grn;
    }
    if (complete) latest.set(id, { landing, china, grn });
  }
}

// Every GRN of each product's shelf: its own and those of the SKUs it shares
// stock with, since they are one pile. For lib/grn.ts. Best effort, like the
// VAC above: a failed read leaves the GRN list empty.
async function shelfReceipts(supabase: SupabaseClient, ids: string[]): Promise<Map<string, GrnReceipt[]>> {
  const out = new Map<string, GrnReceipt[]>();
  try {
    type Member = { id: string; stock_group_id: string | null };
    const own = await fetchAllForIds<Member>(ids, (chunk, from, to) =>
      supabase.from("products").select("id, stock_group_id").in("id", chunk)
        .not("stock_group_id", "is", null).order("id").range(from, to) as never
    ).catch(() => [] as Member[]);
    const groups = [...new Set(own.map((r) => r.stock_group_id as string))];
    const mates = groups.length === 0 ? [] : await fetchAllForIds<Member>(groups, (chunk, from, to) =>
      supabase.from("products").select("id, stock_group_id").in("stock_group_id", chunk)
        .order("id").range(from, to) as never
    );
    const groupOf = new Map(own.map((r) => [r.id, r.stock_group_id as string]));
    const shelf = (id: string) => groupOf.get(id) ?? id;
    const shelfOfMember = new Map(mates.map((r) => [r.id, r.stock_group_id as string]));

    type Row = { id: string; product_id: string; qty: number; grn_date: string; received_at?: string | null };
    const read = (cols: string) =>
      fetchAllForIds<Row>([...new Set([...ids, ...mates.map((r) => r.id)])], (chunk, from, to) =>
        supabase.from("purchases").select(cols).in("product_id", chunk).order("id").range(from, to) as never
      );
    // received_at is there once RUN-ME-58 is run.
    const rows = await read("id, product_id, qty, grn_date, received_at").catch(() =>
      read("id, product_id, qty, grn_date")
    );
    const byShelf = new Map<string, GrnReceipt[]>();
    for (const r of rows) {
      const key = shelfOfMember.get(r.product_id) ?? shelf(r.product_id);
      const receipt = { date: r.grn_date, qty: Number(r.qty), inApp: r.received_at != null };
      byShelf.set(key, [...(byShelf.get(key) ?? []), receipt]);
    }
    for (const id of ids) out.set(id, byShelf.get(shelf(id)) ?? []);
  } catch {
    // Left empty.
  }
  return out;
}

export async function fetchProductInsights(
  supabase: SupabaseClient,
  productIds: string[],
  window: SoldWindow
): Promise<Map<string, ProductInsight>> {
  const map = new Map<string, ProductInsight>();
  if (productIds.length === 0) return map;

  const { data: purchases } = await supabase
    .from("purchases")
    .select("product_id, china_cost, landing_cost, grn_date")
    .in("product_id", productIds)
    .order("grn_date", { ascending: false });
  const latestByProduct = new Map<string, { china: number | null; landing: number | null; grn: string }>();
  for (const p of purchases ?? []) {
    if (!latestByProduct.has(p.product_id)) {
      latestByProduct.set(p.product_id, { china: p.china_cost, landing: p.landing_cost, grn: p.grn_date });
    }
  }
  // Shared stock and combos borrow VAC (owner, 2026-12-18): a SKU with no
  // purchase of its own takes the latest purchase of any SKU on its shelf;
  // a combo with none takes its parts' VAC × part qty, summed.
  await borrowLinkedVac(supabase, productIds, latestByProduct);

  // Same billed orders and billing date as fetchSoldTotals, so the Sale/Sold
  // columns agree with the "Most sold" / "Highest value sold" sorts.
  const [orderIds, receipts] = await Promise.all([
    billedOrderIds(supabase, window),
    shelfReceipts(supabase, productIds),
  ]);
  const soldByProduct = new Map<string, number>();
  const revenueByProduct = new Map<string, number>();
  await addSoldLines(supabase, orderIds, productIds, soldByProduct, revenueByProduct);

  const now = Date.now();
  const days = Math.max(1, Math.round((window.to.getTime() - window.from.getTime()) / 86400000));
  const months = days / 30;
  for (const id of productIds) {
    const purchase = latestByProduct.get(id);
    const sad = purchase ? Math.floor((now - new Date(purchase.grn).getTime()) / (24 * 60 * 60 * 1000)) : null;
    map.set(id, {
      vac: purchase?.landing ?? null,
      vacChina: purchase?.china ?? null,
      sad,
      receipts: receipts.get(id) ?? [],
      avgMonthlySold: (soldByProduct.get(id) ?? 0) / months,
      sold90d: soldByProduct.get(id) ?? 0,
      sale90d: revenueByProduct.get(id) ?? 0,
    });
  }
  return map;
}

export interface LastSoldPrice {
  price: number;
  date: string;
  customerName: string | null;
}

// §Products: "the product clicked should show what was the last time's
// price" — the most recent price this product was actually billed at,
// across any customer's approved order (distinct from the
// per-customer sticky price in customer_prices, which NewOrderSheet uses).
export async function fetchLastSoldPrice(
  supabase: SupabaseClient,
  productId: string
): Promise<LastSoldPrice | null> {
  const { data: items, error } = await supabase
    .from("order_items_safe")
    .select("unit_price, order_id")
    .eq("product_id", productId)
    .order("order_id", { ascending: false })
    .limit(20);
  if (error || !items || items.length === 0) return null;

  const orderIds = items.map((it) => it.order_id);
  const { data: orders } = await supabase
    .from("orders")
    .select("id, customer_id, updated_at, status")
    .in("id", orderIds)
    .in("status", BILLED_STATUSES)
    .order("updated_at", { ascending: false })
    .limit(1);
  const latest = orders?.[0];
  if (!latest) return null;
  const item = items.find((it) => it.order_id === latest.id);
  if (!item) return null;

  let customerName: string | null = null;
  if (latest.customer_id) {
    const { data: cust } = await supabase.from("customers").select("name").eq("id", latest.customer_id).maybeSingle();
    customerName = cust?.name ?? null;
  }

  return { price: item.unit_price, date: latest.updated_at, customerName };
}

// The four figures the Products screens show for VAC / VAC (China) / stock
// arrival days / stock holding days. Each is derived from purchase and sales
// history by default; a manager-entered override on the product wins when
// it's set. One place doing this so the list, the expanded row, the detail
// sheet and the GP calculation can't drift apart.
export interface ResolvedProductFigures {
  vac: number | null;
  vacChina: number | null;
  sad: number | null; // days since stock arrived, averaged over the GRNs still on the shelf
  shd: number | null; // stock holding days
  grn: GrnStock; // which GRNs the stock on the shelf came from, oldest first
  // Which of them the manager typed, for the "overridden" marker in the UI.
  overridden: { vac: boolean; vacChina: boolean; sad: boolean; shd: boolean };
}

export function resolveProductFigures(
  product: { stock_on_hand: number | null } & Partial<Product>,
  insight?: ProductInsight
): ResolvedProductFigures {
  const vacOverride = product.vac_override ?? null;
  const vacChinaOverride = product.vac_china_override ?? null;
  const arrival = product.stock_arrival_date ?? null;
  const shdOverride = product.stock_holding_days_override ?? null;

  // In DAYS. This was inconsistent before: the list and expanded row showed
  // stock ÷ avg-monthly-sold (a count of *months*) under a "days" label,
  // while the editor showed the same thing × 30. Days everywhere now, which
  // is what every label says and what a typed override means.
  //
  // Skipped when stock is zero or negative — "days of cover" is meaningless
  // for stock you don't have, and a negative reads as nonsense on screen.
  const derivedShd =
    insight && product.stock_on_hand != null && product.stock_on_hand > 0 && insight.avgMonthlySold > 0
      ? (product.stock_on_hand / insight.avgMonthlySold) * 30
      : null;

  // Every GRN on the shelf counts, by the pieces left of it (lib/grn.ts). With
  // nothing dated on the shelf: the typed date, else the latest GRN, as before.
  const grn = grnStock(product.stock_on_hand, insight?.receipts ?? [], arrival);
  const typedStockLeft = grn.batches.some((b) => b.received == null && b.date != null);

  return {
    vac: vacOverride ?? insight?.vac ?? null,
    vacChina: vacChinaOverride ?? insight?.vacChina ?? null,
    sad: grn.averageDays ?? (arrival != null ? calendarDaysSince(arrival) : (insight?.sad ?? null)),
    shd: shdOverride ?? derivedShd,
    grn,
    overridden: {
      vac: vacOverride != null,
      vacChina: vacChinaOverride != null,
      sad: arrival != null && (typedStockLeft || grn.averageDays == null),
      shd: shdOverride != null,
    },
  };
}
