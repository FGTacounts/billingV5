import type { SupabaseClient } from "@supabase/supabase-js";
import { invalidateOrderFacts } from "@/lib/queries/dashboard";
import { invalidateAging } from "@/lib/queries/aging";
import { t } from "@/lib/i18n";
import { billingDateColumn, billedAtSelect, type BillingDateColumn } from "@/lib/billingDate";
import { BILLED_STATUSES } from "@/lib/billedStatuses";
import { subtotalFils, toAed, billed, FALLBACK_VAT_RATE, type Priceable } from "@/lib/money";
import { resolveVatRate } from "@/lib/queries/zones";
import type {
  Order,
  OrderItem,
  OrderStatus,
  Product,
  Customer,
  AppUser,
} from "@/lib/types/db";

export interface OrderRow extends Order {
  customer: Pick<
    Customer,
    "id" | "code" | "name" | "district" | "address" | "vat_number" | "overdue_threshold_days"
  > | null;
  salesman: Pick<AppUser, "id" | "full_name" | "phone"> | null;
}

const ORDER_COLUMNS =
  "id, status, customer_id, salesman_id, new_customer_note, warehouse_note, manager_note, salesman_note, invoice_number, po_number, rejected_at, total, subtotal, vat_amount, created_at, updated_at";

// Every order row carries `billed_at` — the real column once RUN-ME-27 has
// been run, `updated_at` under that name until then (lib/billingDate.ts).
const orderSelect = (col: BillingDateColumn) => `${ORDER_COLUMNS}, ${billedAtSelect(col)}`;

// `phone` is not on every database yet. When it is absent the salesman's
// number is left off the invoice rather than the whole order fetch failing.
//
// Remembered after the first refusal: every list of orders asks for salesmen,
// so without this the app sends a request it already knows will fail each
// time, and pays for a second one to recover from it.
let salesmanPhoneMissing = false;

// The trash columns arrive with RUN-ME-12. Until they do, every list behaves
// exactly as it did before — nothing is filtered and the Trash is empty —
// rather than every order query failing over a column that isn't there yet.
let trashColumnsMissing = false;

// Runs a query that filters out deleted orders, and quietly runs it again
// without that filter on a database that has no such column.
async function withoutDeleted<R extends { error: { code?: string } | null }>(
  build: (filterDeleted: boolean) => PromiseLike<R>
): Promise<R> {
  if (!trashColumnsMissing) {
    const first = await build(true);
    if (!first.error) return first;
    if (first.error.code !== "42703") return first;
    trashColumnsMissing = true;
  }
  return build(false);
}

// The Edited stamp arrives with RUN-ME-19-order-edited-stamp.sql. Until it
// has been run the columns are asked for once, refused, and never asked for
// again — an un-migrated database simply never shows the Edited pill rather
// than failing every order query.
let editedColumnsMissing = false;

// Runs a query that asks for the stamp, and quietly runs it again without it
// where the columns are not there yet. The refusal is matched on the column
// name rather than on the code alone: another missing column (deleted_at on
// a database without RUN-ME-12) raises the same 42703, and mistaking it for
// this one would turn the stamp off for the rest of the session.
async function withEditedStamp<R extends { error: { code?: string; message?: string } | null }>(
  supabase: SupabaseClient,
  build: (select: string) => PromiseLike<R>
): Promise<R> {
  const ORDER_SELECT = orderSelect(await billingDateColumn(supabase));
  if (!editedColumnsMissing) {
    const first = await build(`${ORDER_SELECT}, edited_at, edited_by`);
    if (!first.error) return first;
    if (!/edited_(at|by)/.test(first.error.message ?? "")) return first;
    editedColumnsMissing = true;
  }
  return build(ORDER_SELECT);
}

async function fetchSalesmen(supabase: SupabaseClient, ids: string[]): Promise<any[]> {
  if (!ids.length) return [];
  if (!salesmanPhoneMissing) {
    const { data, error } = await supabase.from("users").select("id, full_name, phone").in("id", ids);
    if (!error) return data ?? [];
    // Only a missing `phone` column is remembered. Any other failure (a
    // timeout, a dropped connection) used to switch the number off for the
    // life of the server, so every invoice after one bad moment printed an
    // empty "Salesman No." until the next deploy.
    if (error.code === "42703" && /phone/.test(error.message ?? "")) salesmanPhoneMissing = true;
  }
  const { data: fallback } = await supabase.from("users").select("id, full_name").in("id", ids);
  return fallback ?? [];
}

// Joined manually (rather than PostgREST embed hints) since we don't have
// confirmed FK constraint names to disambiguate — see plan doc on schema
// probing limits.
async function attachRelations(
  supabase: SupabaseClient,
  rows: Order[]
): Promise<OrderRow[]> {
  const customerIds = [...new Set(rows.map((r) => r.customer_id).filter(Boolean))] as string[];
  const salesmanIds = [...new Set(rows.map((r) => r.salesman_id).filter(Boolean))] as string[];

  const [{ data: customers }, salesmen] = await Promise.all([
    customerIds.length
      ? supabase
          .from("customers")
          .select("id, code, name, district, address, vat_number, overdue_threshold_days")
          .in("id", customerIds)
      : Promise.resolve({ data: [] as any[] }),
    fetchSalesmen(supabase, salesmanIds),
  ]);

  const custById = new Map((customers ?? []).map((c: any) => [c.id, c]));
  const salesById = new Map((salesmen ?? []).map((s: any) => [s.id, s]));
  const unbilledTotals = await unbilledTotalsFromLines(supabase, rows);

  return rows.map((r) => {
    const fromLines = unbilledTotals.get(r.id);
    return {
      ...r,
      ...(fromLines ?? {}),
      customer: r.customer_id ? custById.get(r.customer_id) ?? null : null,
      salesman: r.salesman_id ? salesById.get(r.salesman_id) ?? null : null,
    };
  });
}

/**
 * What an order not yet approved comes to, added up from its lines.
 *
 * subtotal/vat_amount/total are written at approval (app/api/orders/approve)
 * and are 0 on the row until then, so every waiting, picking or pending order
 * listed as AED 0.00 (owner, 2026-10-01). The phone never did: its
 * `receivableTotal` falls back to the lines when the stored total is 0. This
 * is the same fallback, with the same arithmetic as recalcOrderTotals — lines
 * at picked qty else ordered, less the order discount, VAT at the order's own
 * rate else the customer's zone rate — so the figure here is the one approval
 * will store.
 *
 * Display only: nothing is written. Billed orders are left alone, a stored
 * 0 there is a real figure (an order billed before lines were kept).
 */
async function unbilledTotalsFromLines(
  supabase: SupabaseClient,
  rows: Order[]
): Promise<Map<string, Pick<Order, "subtotal" | "vat_amount" | "total">>> {
  const out = new Map<string, Pick<Order, "subtotal" | "vat_amount" | "total">>();
  const todo = rows.filter((r) => !BILLED_STATUSES.includes(r.status) && !Number(r.total));
  if (!todo.length) return out;

  const ids = todo.map((r) => r.id);
  const customerIds = [...new Set(todo.map((r) => r.customer_id).filter(Boolean))] as string[];
  // In chunks: a list can hold 300 orders, and 300 ids in one GET is past
  // what a URL comfortably carries.
  const CHUNK = 100;
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += CHUNK) chunks.push(ids.slice(i, i + CHUNK));

  // unit_cost is never asked for: staff are refused the whole read if it is.
  const [itemResults, discountResults, { data: settings }, { data: custs }, extras] = await Promise.all([
    Promise.all(
      chunks.map((c) =>
        supabase.from("order_items").select("order_id, unit_price, ordered_qty, picked_qty").in("order_id", c)
      )
    ),
    // discount_amount arrives with RUN-ME-28; without it the discount is 0.
    Promise.all(chunks.map((c) => supabase.from("orders").select("id, discount_amount").in("id", c))),
    supabase.from("app_settings").select("vat_rate").limit(1).maybeSingle(),
    customerIds.length
      ? supabase.from("customers").select("id, country_code").in("id", customerIds)
      : Promise.resolve({ data: [] as { id: string; country_code: string | null }[] }),
    // An order's own VAT rate (RUN-ME-38) wins over its customer's zone.
    fetchAdditionalChanges(supabase, ids),
  ]);

  const itemsByOrder = new Map<string, Priceable[]>();
  for (const { data } of itemResults) {
    for (const it of (data ?? []) as (Priceable & { order_id: string })[]) {
      const list = itemsByOrder.get(it.order_id) ?? [];
      list.push(it);
      itemsByOrder.set(it.order_id, list);
    }
  }
  const discountById = new Map<string, number>();
  for (const { data, error } of discountResults) {
    if (error) continue;
    for (const d of (data ?? []) as { id: string; discount_amount: number | null }[]) {
      discountById.set(d.id, Number(d.discount_amount) || 0);
    }
  }

  // One rate per country, not per order — a list is nearly always one country.
  const fallbackRate = settings?.vat_rate ?? FALLBACK_VAT_RATE;
  const countryByCustomer = new Map(
    ((custs ?? []) as { id: string; country_code: string | null }[]).map((c) => [c.id, c.country_code ?? null])
  );
  const rateByCountry = new Map<string | null, number>();
  for (const cc of new Set(todo.map((r) => (r.customer_id ? countryByCustomer.get(r.customer_id) ?? null : null)))) {
    rateByCountry.set(cc, await resolveVatRate(supabase, cc, fallbackRate));
  }

  for (const r of todo) {
    const items = itemsByOrder.get(r.id);
    if (!items?.length) continue;
    const cc = r.customer_id ? countryByCustomer.get(r.customer_id) ?? null : null;
    const net = Math.max(0, subtotalFils(items) - Math.round((discountById.get(r.id) ?? 0) * 100));
    const rate = extras.get(r.id)?.vat_rate_override ?? rateByCountry.get(cc) ?? fallbackRate;
    const { subtotal, vatAmount, total } = billed(toAed(net), rate);
    out.set(r.id, { subtotal, vat_amount: vatAmount, total });
  }
  return out;
}

// Manager can see every order; Salesman/Warehouse are limited by RLS to
// their own/assigned rows regardless of the filters passed here — this is
// belt-and-suspenders, not the actual access control.
export async function fetchOrders(
  supabase: SupabaseClient,
  opts: {
    status?: OrderStatus[];
    excludeStatus?: OrderStatus[];
    salesmanId?: string;
    customerId?: string;
    limit?: number;
    // Revenue window, matched on the billing date — the same column every
    // sales figure is bucketed by (see saleValue/fetchSaleTrend), so a list
    // built with these agrees with the totals beside it.
    from?: Date;
    to?: Date;
  } = {}
): Promise<OrderRow[]> {
  // Built inside the closure rather than once outside it: both fallbacks
  // (no trash columns, no Edited stamp) re-run the query, and a PostgREST
  // builder that has already been awaited cannot be re-used.
  const billed = await billingDateColumn(supabase);
  const build = (select: string, filterDeleted: boolean) => {
    let q = supabase
      .from("orders")
      .select(select)
      .order("created_at", { ascending: false });

    if (opts.status?.length) q = q.in("status", opts.status);
    if (opts.excludeStatus?.length) q = q.not("status", "in", `(${opts.excludeStatus.join(",")})`);
    if (opts.salesmanId) q = q.eq("salesman_id", opts.salesmanId);
    if (opts.from) q = q.gte(billed, opts.from.toISOString());
    if (opts.to) q = q.lte(billed, opts.to.toISOString());
    if (opts.customerId) q = q.eq("customer_id", opts.customerId);
    if (opts.limit) q = q.limit(opts.limit);
    return filterDeleted ? q.is("deleted_at", null) : q;
  };

  const { data, error } = await withoutDeleted((filterDeleted) =>
    withEditedStamp(supabase, (select) => build(select, filterDeleted))
  );
  if (error) throw error;
  return attachRelations(supabase, (data as unknown as Order[]) ?? []);
}

// Cheap count-only query (no row fetch) for header stats that need a total
// across statuses the bounded WIP fetch above no longer includes.
export async function countOrders(
  supabase: SupabaseClient,
  opts: { status?: OrderStatus[]; salesmanId?: string } = {}
): Promise<number> {
  let q = supabase.from("orders").select("id", { count: "exact", head: true });
  if (opts.status?.length) q = q.in("status", opts.status);
  if (opts.salesmanId) q = q.eq("salesman_id", opts.salesmanId);
  const { count, error } = await withoutDeleted((filterDeleted) =>
    filterDeleted ? q.is("deleted_at", null) : q
  );
  if (error) throw error;
  return count ?? 0;
}

export interface OrderCursor {
  createdAt: string;
  id: string;
}

export interface OrderPage {
  rows: OrderRow[];
  nextCursor: OrderCursor | null;
}

// Real keyset pagination (§0.4/§0.7 — the v1 Sheets bug was exactly "load
// everything, get slow under load"), used for the unbounded historical
// buckets (Manager's Approved list, Salesman/Warehouse's Past Orders) —
// the live pipeline buckets (Pending/Waiting/Picking/…) stay on the
// full-fetch fetchOrders() above since WIP is naturally small and those
// views need cross-bucket counts, not a single page.
export async function fetchOrdersPage(
  supabase: SupabaseClient,
  opts: {
    status?: OrderStatus[];
    excludeStatus?: OrderStatus[];
    salesmanId?: string;
    pageSize?: number;
    cursor?: OrderCursor | null;
    // Customer name or invoice number, matched in the DATABASE. Filtering the
    // loaded page instead found nothing older than the first 25: on
    // 2026-10-06 invoice 4503 was the 32nd newest billed order and searching
    // for it on Orders came back empty.
    search?: string;
    // Billing-date window, as on fetchOrders: the Orders page's "This month"
    // view lists exactly the orders its "{n} this month" figure counts.
    from?: Date;
    to?: Date;
  } = {}
): Promise<OrderPage> {
  const pageSize = opts.pageSize ?? 25;
  const searchFilter = await orderSearchFilter(supabase, opts.search);
  const billed = await billingDateColumn(supabase);
  const build = (select: string, filterDeleted: boolean) => {
    let q = supabase
      .from("orders")
      .select(select)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(pageSize + 1);

    if (opts.status?.length) q = q.in("status", opts.status);
    if (opts.excludeStatus?.length) q = q.not("status", "in", `(${opts.excludeStatus.join(",")})`);
    if (opts.salesmanId) q = q.eq("salesman_id", opts.salesmanId);
    if (opts.from) q = q.gte(billed, opts.from.toISOString());
    if (opts.to) q = q.lte(billed, opts.to.toISOString());
    // A second or() is ANDed with the cursor's, not merged into it.
    if (searchFilter) q = q.or(searchFilter);
    if (opts.cursor) {
      q = q.or(
        `created_at.lt.${opts.cursor.createdAt},and(created_at.eq.${opts.cursor.createdAt},id.lt.${opts.cursor.id})`
      );
    }
    return filterDeleted ? q.is("deleted_at", null) : q;
  };

  const { data, error } = await withoutDeleted((filterDeleted) =>
    withEditedStamp(supabase, (select) => build(select, filterDeleted))
  );
  if (error) throw error;
  const rows = (data as unknown as Order[]) ?? [];
  const hasMore = rows.length > pageSize;
  const pageRows = hasMore ? rows.slice(0, pageSize) : rows;
  const nextCursor = hasMore
    ? { createdAt: pageRows[pageRows.length - 1].created_at, id: pageRows[pageRows.length - 1].id }
    : null;
  return { rows: await attachRelations(supabase, pageRows), nextCursor };
}

// The or() filter for an order search — the same three fields the page has
// always matched on the client: invoice number, the customer's name, and the
// name typed for a customer not yet on file. Null when there is nothing to
// search for. Characters that mean something inside an or() are dropped from
// the term rather than escaped; nobody searches for a comma.
async function orderSearchFilter(supabase: SupabaseClient, search?: string): Promise<string | null> {
  const term = (search ?? "").replace(/[,()*%\\:"]/g, " ").trim();
  if (!term) return null;
  const { data: customers } = await supabase.from("customers").select("id").ilike("name", `%${term}%`).limit(200);
  const ids = (customers ?? []).map((c) => c.id as string);
  return [
    `invoice_number.ilike.*${term}*`,
    `new_customer_note.ilike.*${term}*`,
    ...(ids.length ? [`customer_id.in.(${ids.join(",")})`] : []),
  ].join(",");
}

// The Trash in Orders (§Orders: "ability to delete orders… it should be in
// the trash can in the orders"). Deleted orders keep their invoice number and
// their history; they are simply out of every list and every total until
// somebody restores them or empties them out for good.
export interface TrashedOrderRow extends OrderRow {
  deleted_at: string | null;
  deleted_by: string | null;
  deleted_from_status: string | null;
}

export async function fetchTrashedOrders(
  supabase: SupabaseClient,
  opts: { salesmanId?: string } = {}
): Promise<TrashedOrderRow[]> {
  if (trashColumnsMissing) return [];
  const ORDER_SELECT = orderSelect(await billingDateColumn(supabase));
  let q = supabase
    .from("orders")
    .select(`${ORDER_SELECT}, deleted_at, deleted_by, deleted_from_status`)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });
  if (opts.salesmanId) q = q.eq("salesman_id", opts.salesmanId);

  const { data, error } = await q;
  if (error) {
    if (error.code === "42703") trashColumnsMissing = true;
    return [];
  }
  const rows = (data as unknown as Order[]) ?? [];
  return (await attachRelations(supabase, rows)) as TrashedOrderRow[];
}

async function trashAction(path: string, orderId: string) {
  const res = await fetch(`/api/orders/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderId }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? t("orders.thatDidntWork"));
  return data as {
    ok: true;
    invoiceNumber?: string | null;
    stockRestored?: number;
    stockTaken?: number;
    paymentsReleased?: number;
    status?: string;
  };
}

/** Move an order to the trash: stock back, payments released, out of every total. */
export const deleteOrder = (orderId: string) => trashAction("delete", orderId);
/** Put it back at the stage it was deleted from. */
export const restoreOrder = (orderId: string) => trashAction("restore", orderId);
/** Empty one order out of the trash for good. Manager only. */
export const purgeOrder = (orderId: string) => trashAction("purge", orderId);

export async function fetchOrder(
  supabase: SupabaseClient,
  id: string
): Promise<OrderRow | null> {
  const { data, error } = await withEditedStamp(supabase, (select) =>
    supabase.from("orders").select(select).eq("id", id).maybeSingle()
  );
  if (error) throw error;
  if (!data) return null;
  const [row] = await attachRelations(supabase, [data as unknown as Order]);
  const [managerFields, terms, extras] = await Promise.all([
    fetchManagerFields(supabase, id),
    fetchPaymentTerms(supabase, [id]),
    fetchAdditionalChanges(supabase, [id]),
  ]);
  return { ...row, ...managerFields, ...(extras.get(id) ?? NO_ADDITIONAL_CHANGES), payment_terms: terms.get(id) ?? null };
}

export type AdditionalChanges = Pick<
  Order,
  "vat_rate_override" | "invoice_customer_vat_no" | "invoice_shows_our_trn" | "extended_due_date"
>;

/** What an order with nothing changed in Additional changes reads as. */
export const NO_ADDITIONAL_CHANGES: AdditionalChanges = {
  vat_rate_override: null,
  invoice_customer_vat_no: null,
  invoice_shows_our_trn: true,
  extended_due_date: null,
};

/**
 * Each order's discount on the whole order (RUN-ME-28), by order id — for
 * the bulk invoice export, whose list query does not carry it. Empty on a
 * database without the column.
 */
export async function fetchOrderDiscounts(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, discount_amount")
      .in("id", orderIds.slice(i, i + 200))
      .gt("discount_amount", 0);
    if (error) return out;
    for (const r of data ?? []) out.set(r.id as string, Number(r.discount_amount) || 0);
  }
  return out;
}

// Remembered after the first refusal: before RUN-ME-38 there are no such
// columns, and only the due date (which has been there all along) is read.
let additionalChangesMissing = false;

/**
 * Each order's Additional changes, by order id: its own VAT rate, the VAT
 * numbers its invoice prints (RUN-ME-38) and its due date. Read on its own,
 * like the payment terms, so a database without the columns still loads and
 * prints every order as it always has.
 */
export async function fetchAdditionalChanges(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Map<string, AdditionalChanges>> {
  const out = new Map<string, AdditionalChanges>();
  for (let i = 0; i < orderIds.length; i += 200) {
    const slice = orderIds.slice(i, i + 200);
    const read = (columns: string) => supabase.from("orders").select(columns).in("id", slice);
    let rows: Record<string, unknown>[] | null = null;
    if (!additionalChangesMissing) {
      const { data, error } = await read(
        "id, vat_rate_override, invoice_customer_vat_no, invoice_shows_our_trn, extended_due_date"
      );
      if (!error) rows = data as unknown as Record<string, unknown>[];
      else if (/vat_rate_override|invoice_customer_vat_no|invoice_shows_our_trn/.test(error.message ?? "")) {
        additionalChangesMissing = true;
      } else return out;
    }
    if (!rows) {
      const { data, error } = await read("id, extended_due_date");
      if (error) return out;
      rows = data as unknown as Record<string, unknown>[];
    }
    for (const r of rows ?? []) {
      const rate = r.vat_rate_override;
      out.set(r.id as string, {
        vat_rate_override: rate == null ? null : Number(rate),
        invoice_customer_vat_no: (r.invoice_customer_vat_no as string | null | undefined) ?? null,
        invoice_shows_our_trn: r.invoice_shows_our_trn !== false,
        extended_due_date: (r.extended_due_date as string | null | undefined) ?? null,
      });
    }
  }
  return out;
}

// Remembered after the first refusal: before RUN-ME-37 the column is not
// there, and every invoice would otherwise pay for a request it knows fails.
let paymentTermsMissing = false;

/**
 * Each order's own payment terms (RUN-ME-37), by order id. Only orders a
 * manager has written terms on are in the map. Read on its own so a
 * database without the column still prints every invoice, with the
 * standard terms.
 */
export async function fetchPaymentTerms(
  supabase: SupabaseClient,
  orderIds: string[]
): Promise<Map<string, string>> {
  const terms = new Map<string, string>();
  if (paymentTermsMissing || orderIds.length === 0) return terms;
  // In slices: a long list of ids in one URL is refused for its length.
  for (let i = 0; i < orderIds.length; i += 200) {
    const { data, error } = await supabase
      .from("orders")
      .select("id, payment_terms")
      .in("id", orderIds.slice(i, i + 200))
      .not("payment_terms", "is", null);
    if (error) {
      if (/payment_terms/.test(error.message ?? "")) paymentTermsMissing = true;
      return terms;
    }
    for (const r of data ?? []) terms.set(r.id as string, r.payment_terms as string);
  }
  return terms;
}

// Remembered after the first refusal, like the Edited stamp above: before
// RUN-ME-28 neither column exists, and every order screen would otherwise
// pay for a request it knows will fail.
let managerFieldsMissing = false;

/**
 * The order-wide discount and the arranged line order (RUN-ME-28). Read
 * separately from the order itself so a database without them still loads
 * every order — a discount of 0 and no arrangement.
 */
async function fetchManagerFields(
  supabase: SupabaseClient,
  orderId: string
): Promise<{ discount_amount: number; line_order: string[] | null }> {
  const none = { discount_amount: 0, line_order: null };
  if (managerFieldsMissing) return none;
  const { data, error } = await supabase
    .from("orders")
    .select("discount_amount, line_order")
    .eq("id", orderId)
    .maybeSingle();
  if (error) {
    if (/discount_amount|line_order/.test(error.message ?? "")) managerFieldsMissing = true;
    return none;
  }
  return { discount_amount: Number(data?.discount_amount) || 0, line_order: data?.line_order ?? null };
}

export interface OrderItemRow extends OrderItem {
  // order_items.sku/description are their own snapshot columns (captured
  // at order-creation time) — that's the primary display source now.
  // `product` is fetched for rack_location (not on the snapshot) and price
  // (the list price, used to compute a per-line discount for the invoice —
  // §Orders PDF: "add a discount above the grand total" — since order_items
  // only stores the actually-charged unit_price, not what was discounted
  // off). A lookup failure (e.g. broken RLS on the raw products table — see
  // the pending security-fix SQL) degrades to no rack/discount shown, not a
  // broken order screen.
  product: Pick<Product, "id" | "rack_location" | "price" | "stock_on_hand"> | null;
}

// order_items_safe exists and carries everything except rack_location —
// no products_safe view anymore (removed from the live schema).
export async function fetchOrderItems(
  supabase: SupabaseClient,
  orderId: string
): Promise<OrderItemRow[]> {
  const { data: items, error } = await supabase
    .from("order_items_safe")
    .select("id, order_id, product_id, sku, description, unit_price, unit_cost, ordered_qty, picked_qty, picked_by_id, picked_at")
    .eq("order_id", orderId);
  if (error) throw error;
  const rows = (items as OrderItem[]) ?? [];
  if (rows.length === 0) return [];

  // The price before discount (RUN-ME-31) is read from order_items itself,
  // not order_items_safe: that view's definition lives only in the database,
  // and adding a column to it means rewriting a view that hides cost prices.
  // Before RUN-ME-31 the column is not there and every line reads as it did.
  try {
    const { data: bases, error: bErr } = await supabase
      .from("order_items")
      .select("id, price_before_discount")
      .in("id", rows.map((r) => r.id));
    if (bErr) throw bErr;
    const baseById = new Map((bases ?? []).map((b) => [b.id as string, b.price_before_discount as number | null]));
    for (const r of rows) {
      const b = baseById.get(r.id);
      r.price_before_discount = b == null ? null : Number(b);
    }
  } catch {
    // Not run yet, or unreadable: the list price stands in, as before.
  }

  const productIds = [...new Set(rows.map((r) => r.product_id))];
  const byId = new Map<string, Pick<Product, "id" | "rack_location" | "price" | "stock_on_hand">>();
  try {
    const { data: products, error: pErr } = await supabase
      .from("products")
      .select("id, rack_location, price, stock_on_hand")
      .in("id", productIds);
    if (pErr) throw pErr;
    for (const p of products ?? []) byId.set(p.id, p as any);
  } catch {
    // Rack lookup is a nice-to-have enrichment — an RLS failure here
    // shouldn't take down the whole order screen.
  }

  // In the order a manager arranged them; lines never arranged keep the order
  // the database returned them in, after the arranged ones. Every reader —
  // the order screen, the invoice PDF, the Excel — comes through here, so
  // they all list the lines the same way.
  const { line_order } = await fetchManagerFields(supabase, orderId);
  const rank = new Map((line_order ?? []).map((id, i) => [id, i]));
  const arranged = rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (rank.get(a.r.id) ?? rank.size + a.i) - (rank.get(b.r.id) ?? rank.size + b.i))
    .map(({ r }) => r);

  return arranged.map((r) => ({ ...r, product: byId.get(r.product_id) ?? null }));
}

export async function updateOrderStatus(
  supabase: SupabaseClient,
  orderId: string,
  status: OrderStatus,
  extra: Partial<Order> = {}
) {
  const { error } = await supabase
    .from("orders")
    .update({ status, ...extra })
    .eq("id", orderId);
  if (error) throw error;
  // Every figure on the Dashboard, Sales and Customers pages is built from a
  // briefly-held copy of the orders. Moving one has to drop it, or a screen
  // could show the old total for a few seconds after the change.
  invalidateOrderFacts();
  invalidateAging();
}

// picked_qty updates go through /api/orders/update-picked-qty (service-role)
// — order_items carries unit_cost, which RLS can only restrict per-row, not
// per-column, so Warehouse's session can't hold direct table privileges on
// it once the RLS lockdown (see security fix) is applied.

// ---- Lifecycle transitions (§6) ----
// Each writes order_status_log (a simple who/when audit trail — it has no
// status column of its own, see plan doc) in addition to orders.status.

async function logStatus(supabase: SupabaseClient, orderId: string, actorId: string) {
  await supabase
    .from("order_status_log")
    .insert({ order_id: orderId, changed_by: actorId, changed_at: new Date().toISOString() });
}

export async function notify(
  supabase: SupabaseClient,
  userId: string,
  type: string,
  title: string,
  body?: string
) {
  await supabase.from("notifications").insert({ user_id: userId, type, title, body, is_read: false });
}

// ---- Telling people their order moved ----
//
// An order changing hands is the whole point of the pipeline, and until now
// only two events in the entire app produced a notification. A salesman had
// no way of learning their order was accepted, rejected, packed or approved
// short of opening it and looking. These put every handover in the right
// person's bell, which is what the previous version of this app did.
//
// Notification writes are deliberately best-effort: a bell that fails must
// never roll back a status change that already succeeded.

interface OrderRef {
  salesmanId: string | null;
  invoice: string;
  customerName: string | null;
}

async function orderRef(supabase: SupabaseClient, orderId: string): Promise<OrderRef> {
  // Two plain reads rather than a PostgREST embed: the rest of this file
  // joins by hand for the same reason (no confirmed FK constraint names),
  // and a failed embed here would silently cost someone their notification.
  const { data } = await supabase
    .from("orders")
    .select("salesman_id, invoice_number, new_customer_note, customer_id")
    .eq("id", orderId)
    .maybeSingle();

  let customerName = (data?.new_customer_note as string | null) ?? null;
  if (data?.customer_id) {
    const { data: c } = await supabase
      .from("customers")
      .select("name")
      .eq("id", data.customer_id)
      .maybeSingle();
    customerName = c?.name ?? customerName;
  }

  return {
    salesmanId: (data?.salesman_id as string | null) ?? null,
    // Before approval there is no invoice number, so say something a person
    // can still act on rather than "#null".
    invoice: data?.invoice_number ? `#${data.invoice_number}` : t("orders.theOrder"),
    customerName,
  };
}

/** The order's own salesman, skipping the case where they did it themselves. */
async function notifySalesman(
  supabase: SupabaseClient,
  orderId: string,
  actorId: string,
  type: string,
  title: (ref: OrderRef) => string,
  body?: (ref: OrderRef) => string
) {
  try {
    const ref = await orderRef(supabase, orderId);
    if (!ref.salesmanId || ref.salesmanId === actorId) return;
    await notify(supabase, ref.salesmanId, type, title(ref), body?.(ref));
  } catch {
    // Best-effort by design — see above.
  }
}

/**
 * Every active manager and admin, skipping whoever did it.
 *
 * Exported for the requests that are not about an order — a customer change,
 * a goods return — which need a manager's decision just as much and used to
 * reach nobody until somebody happened to open the Inbox.
 */
export async function notifyEveryManager(
  supabase: SupabaseClient,
  actorId: string,
  type: string,
  title: string,
  body?: string
) {
  try {
    const { data: managers } = await supabase
      .from("users")
      .select("id")
      .in("role", ["manager", "admin"])
      .eq("is_active", true);
    for (const m of managers ?? []) {
      if (m.id === actorId) continue;
      await notify(supabase, m.id, type, title, body ?? "");
    }
  } catch {
    // Best-effort by design — see above.
  }
}

async function notifyManagers(
  supabase: SupabaseClient,
  actorId: string,
  type: string,
  title: (ref: OrderRef) => string,
  orderId: string,
  body?: (ref: OrderRef) => string
) {
  try {
    const ref = await orderRef(supabase, orderId);
    await notifyEveryManager(supabase, actorId, type, title(ref), body?.(ref));
  } catch {
    // Best-effort by design — see above.
  }
}

export async function sendDraft(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "pending");
  await logStatus(supabase, orderId, actorId);
  await notifyManagers(
    supabase,
    actorId,
    "order_pending",
    () => t("orders.notifNewOrderToReview"),
    orderId,
    (r) => (r.customerName ? `${r.customerName} — ${r.invoice}` : r.invoice)
  );
}

export async function acceptOrder(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "waiting");
  await logStatus(supabase, orderId, actorId);
  await notifySalesman(
    supabase,
    orderId,
    actorId,
    "order_accepted",
    (r) => t("orders.notifOrderAccepted", { invoice: r.invoice }),
    () => t("orders.notifOrderAcceptedBody")
  );
}

export async function rejectOrder(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "rejected", { rejected_at: new Date().toISOString() });
  await logStatus(supabase, orderId, actorId);
  await notifySalesman(
    supabase,
    orderId,
    actorId,
    "order_rejected",
    (r) => t("orders.notifOrderRejected", { invoice: r.invoice }),
    () => t("orders.notifOrderRejectedBody")
  );
}

export async function resubmitOrder(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "pending", { rejected_at: null });
  await logStatus(supabase, orderId, actorId);
  await notifyManagers(
    supabase,
    actorId,
    "order_pending",
    (r) => t("orders.notifOrderResubmitted", { invoice: r.invoice }),
    orderId,
    (r) => r.customerName ?? ""
  );
}

export async function startPicking(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "picking");
  await logStatus(supabase, orderId, actorId);
  await notifySalesman(
    supabase,
    orderId,
    actorId,
    "order_picking",
    (r) => t("orders.notifPickingStarted", { invoice: r.invoice }),
    () => t("orders.notifPickingStartedBody")
  );
}

export async function markPacked(
  supabase: SupabaseClient,
  orderId: string,
  actorId: string,
  packerName?: string
) {
  await updateOrderStatus(supabase, orderId, "packed");
  await logStatus(supabase, orderId, actorId);
  // Who packed it, tagged onto the note the manager reads — the phone has
  // stamped this on hand-off since the picking screen was built
  // (WarehouseOrderPickView.sendToManager), and the manager approving the
  // order should not have to work it out from the status log.
  if (packerName) {
    const tag = t("orders.packedBy", { name: packerName });
    const { data: current } = await supabase
      .from("orders")
      .select("manager_note")
      .eq("id", orderId)
      .maybeSingle();
    const existing = (current?.manager_note ?? "").trim();
    // Never stack the tag when the note already carries it — a re-pack
    // would otherwise add it again every time.
    if (!existing.toLowerCase().includes(tag.toLowerCase())) {
      await supabase
        .from("orders")
        .update({ manager_note: existing ? `${existing} • ${tag}` : tag })
        .eq("id", orderId);
    }
  }
  // The manager is the one who has to act next: approving is what issues the
  // invoice and moves the stock.
  await notifyManagers(
    supabase,
    actorId,
    "order_packed",
    (r) => t("orders.notifPackedWaitingApproval", { invoice: r.invoice }),
    orderId,
    (r) => r.customerName ?? ""
  );
  await notifySalesman(
    supabase,
    orderId,
    actorId,
    "order_packed",
    (r) => t("orders.notifOrderPacked", { invoice: r.invoice }),
    () => t("orders.notifOrderPackedBody")
  );
}

export async function requestEdit(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "edit_requested");
  await logStatus(supabase, orderId, actorId);
  // Nothing moves until a manager decides, so tell them now.
  await notifyManagers(
    supabase,
    actorId,
    "edit_requested",
    (r) => t("orders.notifEditRequested", { invoice: r.invoice }),
    orderId,
    (r) => r.customerName ?? t("orders.notifApproveInInbox")
  );
}

/**
 * The warehouse reopening an approved order itself, where the admin has
 * switched that request off (lib/approvals.ts).
 *
 * One database call rather than the writes "Grant edit" makes, because the
 * warehouse cannot write stock or order totals: the function checks the switch
 * and the role again, then moves stock and status together
 * (scratchpad/RUN-ME-26).
 */
export async function reopenOrderWithoutApproval(supabase: SupabaseClient, orderId: string) {
  const { error } = await supabase.rpc("reopen_order_without_approval", { p_order_id: orderId });
  if (error) throw error;
  invalidateOrderFacts();
  invalidateAging();
}

export async function denyEditRequest(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "approved");
  await logStatus(supabase, orderId, actorId);
}

export async function cancelOrder(supabase: SupabaseClient, orderId: string, actorId: string) {
  await updateOrderStatus(supabase, orderId, "cancelled");
  await logStatus(supabase, orderId, actorId);
  await notifySalesman(
    supabase,
    orderId,
    actorId,
    "order_cancelled",
    (r) => t("orders.notifOrderCancelled", { invoice: r.invoice })
  );
}

// ---- Order editing ----
// Order/order-item creation goes through /api/orders/create (service-role),
// not a client insert here — unit_cost has to be snapshotted from the real
// products.cost, which a Salesman/Warehouse session can't read (RLS masks
// it via products_safe). See that route for why.

export const REJECTED_TTL_DAYS = 30;

export function daysUntilPurge(rejectedAt: string | null): number | null {
  if (!rejectedAt) return null;
  const rejected = new Date(rejectedAt).getTime();
  const purgeAt = rejected + REJECTED_TTL_DAYS * 24 * 60 * 60 * 1000;
  return Math.max(0, Math.ceil((purgeAt - Date.now()) / (24 * 60 * 60 * 1000)));
}

export interface ResumePoint {
  orderId: string;
  invoiceNumber: string | null;
  customerName: string | null;
  status: string;
  pickedAt: string;
}

/**
 * The order this person was last picking, if it is still open.
 *
 * Picking a large order is interrupted — a delivery arrives, a shift ends —
 * and finding your place again meant remembering the customer and hunting for
 * them in a list. This is that place.
 *
 * Read from the last line they actually picked rather than from the order's
 * own timestamps, because an order can be touched by more than one person and
 * "where I left off" is personal.
 */
export async function fetchResumePoint(
  supabase: SupabaseClient,
  userId: string
): Promise<ResumePoint | null> {
  const { data: lastPick, error } = await supabase
    .from("order_items")
    .select("order_id, picked_at")
    .eq("picked_by_id", userId)
    .not("picked_at", "is", null)
    .order("picked_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error || !lastPick) return null;

  const { data: order } = await supabase
    .from("orders")
    .select("id, invoice_number, status, customer:customers(name)")
    .eq("id", lastPick.order_id)
    .maybeSingle();
  if (!order) return null;

  // Only worth offering while there is still something to do on it.
  if (!["waiting", "picking", "accepted"].includes(order.status)) return null;

  const customer = order.customer as { name?: string } | { name?: string }[] | null;
  const customerName = Array.isArray(customer) ? customer[0]?.name ?? null : customer?.name ?? null;

  return {
    orderId: order.id,
    invoiceNumber: order.invoice_number ?? null,
    customerName,
    status: order.status,
    pickedAt: lastPick.picked_at as string,
  };
}
