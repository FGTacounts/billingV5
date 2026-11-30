"use client";

import { toast } from "@/lib/toast";
import { t, type MessageKey } from "@/lib/i18n";
import { friendlyError } from "@/lib/errors";
import { Fragment, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, X, Package, FileEdit, Ban, Clock, Pencil, Search, Trash2, Undo2, RotateCcw, ChevronUp, ChevronDown } from "lucide-react";
import { usePreferences } from "@/lib/hooks/usePreferences";
import { useApprovalSettings } from "@/lib/hooks/useApprovalSettings";
import { supabaseBrowser } from "@/lib/supabase/client";
import { useRealtimeTable } from "@/lib/realtime/useRealtimeTable";
import {
  fetchOrder,
  fetchOrderItems,
  acceptOrder,
  rejectOrder,
  resubmitOrder,
  sendDraft,
  startPicking,
  markPacked,
  requestEdit,
  reopenOrderWithoutApproval,
  denyEditRequest,
  cancelOrder,
  daysUntilPurge,
  type OrderRow,
  type OrderItemRow,
} from "@/lib/queries/orders";
import { requestExtension } from "@/lib/queries/payments";
import { deleteOrder } from "@/lib/queries/orders";
import { billingDateColumn } from "@/lib/billingDate";
import { InvoiceTemplate, PAYMENT_TERMS_MAX, VAT_NO_MAX, formatVatRate } from "@/lib/invoice-template";
import { isOwnOrderInPicking } from "@/lib/salesmanEdit";
import { invalidateOrderFacts } from "@/lib/queries/dashboard";
import { invalidateAging, DEFAULT_OVERDUE_DAYS } from "@/lib/queries/aging";
import { fetchSalesmen } from "@/lib/queries/expenses";
import type { Seller } from "@/lib/queries/sales";
import { fetchCustomers } from "@/lib/queries/customers";
import { fetchProducts } from "@/lib/queries/products";
import type { AppUser, Product } from "@/lib/types/db";
import { subtotal, formatAed, effectiveQty, lineDiscountPercent, lineDiscountPrice, priceBeforeDiscount, billed, FALLBACK_VAT_RATE, toFils, toAed, money, resolveLinePrice } from "@/lib/money";
import { sortOrderLines, parseLineSort, isUnpicked, lineNumbers, LINE_SORTS } from "@/lib/lineSort";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { TextInput, Label } from "@/components/ui/Field";
import { OrderStatusPill, Pill } from "@/components/ui/Badge";
import { tap, tapSuccess } from "@/lib/haptics";
import { queuePickUpdate, getQueuedPickItemIds } from "@/lib/offline-queue";

// The three role-routed notes on an order, named for who they are FOR.
type NoteField = "manager_note" | "warehouse_note" | "salesman_note";
const NOTE_LABEL: Record<NoteField, MessageKey> = {
  manager_note: "orders.noteForManager",
  warehouse_note: "orders.noteForWarehouse",
  salesman_note: "orders.noteForSalesman",
};
const NOTE_ADD: Record<NoteField, MessageKey> = {
  manager_note: "orders.addNoteForManager",
  warehouse_note: "orders.addNoteForWarehouse",
  salesman_note: "orders.addNoteForSalesman",
};
const NOTE_EDIT: Record<NoteField, MessageKey> = {
  manager_note: "orders.editNoteForManager",
  warehouse_note: "orders.editNoteForWarehouse",
  salesman_note: "orders.editNoteForSalesman",
};

export default function OrderDetail({
  orderId,
  user,
  onClose,
  onChanged,
}: {
  orderId: string;
  user: AppUser;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [order, setOrder] = useState<OrderRow | null>(null);
  const [items, setItems] = useState<OrderItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [confirmReject, setConfirmReject] = useState(false);
  const [pendingSyncIds, setPendingSyncIds] = useState<string[]>(() => getQueuedPickItemIds());
  const [editingRackId, setEditingRackId] = useState<string | null>(null);
  const [rackDraft, setRackDraft] = useState("");
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [stockDraft, setStockDraft] = useState("");
  // Line-item qty/price edits on not-yet-accepted orders (§Next Updates
  // Orders: "make order data editable") — scoped server-side to
  // draft/pending, see app/api/orders/update-item/route.ts.
  const [editingQtyId, setEditingQtyId] = useState<string | null>(null);
  const [qtyDraft, setQtyDraft] = useState("");
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null);
  const [priceDraft, setPriceDraft] = useState("");
  // Manager's per-product discount: typed as a percentage off the list price,
  // stored as the unit price it produces (see update-item/route.ts).
  const [editingDiscountId, setEditingDiscountId] = useState<string | null>(null);
  const [discountDraft, setDiscountDraft] = useState("");
  // Manager pricing tools: set a line's price from a target margin, or set
  // the whole order's subtotal and let the lines follow.
  const [editingGpId, setEditingGpId] = useState<string | null>(null);
  const [gpDraft, setGpDraft] = useState("");
  const [editingSubtotal, setEditingSubtotal] = useState(false);
  const [subtotalDraft, setSubtotalDraft] = useState("");
  // The discount on the whole order (RUN-ME-28), a manager's, at any stage.
  const [editingOrderDiscount, setEditingOrderDiscount] = useState(false);
  const [orderDiscountDraft, setOrderDiscountDraft] = useState("");
  const [editingLinePercent, setEditingLinePercent] = useState(false);
  const [linePercentDraft, setLinePercentDraft] = useState("");
  // Enter and the blur that follows it would otherwise both apply it, and
  // unlike an amount a percentage applied twice is taken off twice.
  const linePercentOpen = useRef(false);
  // A line added to or taken off an order that has already been written —
  // the phone's addArticle/remove on the picking screen. Same rule as the
  // qty/price edit above and enforced in the same place: see
  // app/api/orders/add-item + remove-item.
  const [addingItem, setAddingItem] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productResults, setProductResults] = useState<Product[]>([]);
  // §Orders: Warehouse can send a note to the Manager during picking.
  // The one note being written, if any: the warehouse's to the manager, or
  // the manager's to the warehouse or the salesman.
  const [editingNote, setEditingNote] = useState<NoteField | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  // §Orders: "Manager has complete flexibility over an order at any stage
  // (invoice number, customer, salesman, PO number editable)".
  const [showEditFields, setShowEditFields] = useState(false);
  const [showAdditional, setShowAdditional] = useState(false);
  const { preferences, update: updatePrefs } = usePreferences();
  const lineSort = parseLineSort(preferences.lineSort);

  const load = useCallback(async () => {
    const supabase = supabaseBrowser();
    const [o, its] = await Promise.all([
      fetchOrder(supabase, orderId),
      fetchOrderItems(supabase, orderId),
    ]);
    setOrder(o);
    setItems(its);
    setLoading(false);
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  // An order from another country (RUN-ME-42), managers only: where its
  // stock comes from, e.g. "India · Warehouse 1". Null for a UAE order, and
  // before the SQL is run (the column is not there and the read just fails).
  // Above the loading return on purpose: a hook below it breaks every order.
  const [overseasPlace, setOverseasPlace] = useState<string | null>(null);
  useEffect(() => {
    if (user.role !== "manager" && user.role !== "admin") return;
    let live = true;
    (async () => {
      const supabase = supabaseBrowser();
      const { data } = await supabase.from("orders").select("stock_warehouse_id").eq("id", orderId).maybeSingle();
      const warehouseId = (data as { stock_warehouse_id?: string | null } | null)?.stock_warehouse_id;
      if (!warehouseId) {
        if (live) setOverseasPlace(null);
        return;
      }
      const { data: w } = await supabase
        .from("stock_warehouses")
        .select("country, name")
        .eq("id", warehouseId)
        .maybeSingle();
      if (live) setOverseasPlace(w ? t("countryStock.place", { country: w.country, name: w.name }) : t("countryStock.overseasOrder"));
    })().catch(() => {});
    return () => {
      live = false;
    };
  }, [orderId, user.role]);

  // The customer's old prices (customer_prices, written at approval), for a
  // manager or admin to apply line by line, as on the new-order sheet (owner,
  // 2026-11-19: "do it for the order pages"). Nothing applies by itself; a
  // salesman never sees them. Read once per customer, by product id.
  // Above the loading return on purpose: a hook below it breaks every order.
  const [oldPrices, setOldPrices] = useState<Map<string, number>>(new Map());
  const [showOldPrices, setShowOldPrices] = useState(false);
  const orderCustomerId = order?.customer_id ?? null;
  useEffect(() => {
    setOldPrices(new Map());
    if (!orderCustomerId || (user.role !== "manager" && user.role !== "admin")) return;
    let live = true;
    supabaseBrowser()
      .from("customer_prices")
      .select("product_id, price")
      .eq("customer_id", orderCustomerId)
      .then(({ data }) => {
        if (!live) return;
        const map = new Map<string, number>();
        for (const row of data ?? []) {
          // The one shared rule decides what counts: a remembered zero (a
          // free sample) or a broken figure is not a price.
          const resolved = resolveLinePrice({ listPrice: 0, stickyPrice: row.price });
          if (resolved.reason === "sticky_price") map.set(row.product_id, resolved.price);
        }
        setOldPrices(map);
      });
    return () => {
      live = false;
    };
  }, [orderCustomerId, user.role]);

  // Bug fix (Order Flow & Additions §8): with more than one Warehouse
  // picker on the same order, this sheet had no way to learn about a
  // concurrent picker's tick — each session's `items` snapshot only ever
  // refreshed after ITS OWN edit. A second picker acting on their now-stale
  // local copy could silently overwrite the first picker's progress (a
  // "spontaneous unpick"). Subscribing here closes that staleness window —
  // any change to this order's items, from any session, reloads for
  // everyone looking at it.
  useRealtimeTable("order_items", () => load(), `order_id=eq.${orderId}`);

  // Debounced article search, the same shape (and the same 200ms) as the one
  // on the new-order sheet, so adding a line here feels like adding one there.
  useEffect(() => {
    if (!addingItem) return;
    const t = setTimeout(async () => {
      const supabase = supabaseBrowser();
      setProductResults(await fetchProducts(supabase, { search: productSearch || undefined }));
    }, 200);
    return () => clearTimeout(t);
  }, [productSearch, addingItem]);

  async function run(fn: () => Promise<void>, successHaptic = true) {
    setBusy(true);
    try {
      await fn();
      if (successHaptic) tapSuccess();
      await load();
      onChanged();
    } catch (e) {
      toast.error(friendlyError(e, t("common.unknownError")));
    } finally {
      setBusy(false);
    }
  }

  // The signature picking checkmark (§0.4) gets the optimistic-update
  // treatment §0.2/§0.4 call "required, not optional": the row updates the
  // instant you commit a quantity, the network call reconciles quietly in
  // the background, and a failure rolls the row back with an error toast
  // rather than making the pick wait on a round-trip. A genuine network
  // failure (weak-connection Warehouse floor, §Part 4 Phase 2) is handled
  // differently from a real server error: it queues the pick for automatic
  // replay instead of rolling back a tap the picker visibly just made.
  const pickMutation = useMutation({
    mutationFn: async ({ itemId, pickedQty }: { itemId: string; pickedQty: number | null }) => {
      // Always attempt the real save. navigator.onLine can claim "offline"
      // on a working connection (VPN, after sleep), which used to park
      // picks on the device that should have reached the server; only a
      // fetch that actually fails sends the pick to the queue.
      try {
        const res = await fetch("/api/orders/update-picked-qty", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId, pickedQty }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? t("orders.updatePickedQtyFailed"));
        return { queued: false };
      } catch (e) {
        if (e instanceof TypeError) {
          // fetch() itself failed (no connectivity) rather than the server
          // returning an error — queue it rather than discarding the pick.
          queuePickUpdate(itemId, pickedQty);
          return { queued: true };
        }
        throw e;
      }
    },
    onMutate: async ({ itemId, pickedQty }) => {
      const previous = items;
      setItems((prev) => prev.map((it) => (it.id === itemId ? { ...it, picked_qty: pickedQty } : it)));
      return { previous };
    },
    onSuccess: (result, vars) => {
      if (result.queued) {
        setPendingSyncIds((prev) => (prev.includes(vars.itemId) ? prev : [...prev, vars.itemId]));
      } else {
        setPendingSyncIds((prev) => prev.filter((id) => id !== vars.itemId));
        tapSuccess();
      }
    },
    onError: (e, _vars, context) => {
      if (context) setItems(context.previous);
      toast.error(friendlyError(e, t("common.unknownError")));
    },
    onSettled: (result) => {
      // A queued (offline) update must NOT trigger a reload — the server
      // hasn't actually changed, so refetching would just overwrite the
      // optimistic value we're deliberately holding onto until it syncs.
      if (!result?.queued) load();
    },
  });

  function changeQty(item: OrderItemRow, pickedQty: number | null) {
    pickMutation.mutate({ itemId: item.id, pickedQty });
  }

  // Select All / Deselect All (§8's Warehouse Picking section) — fires the
  // same per-item optimistic mutation as a single tap, just for every row
  // that isn't already at the target state.
  function selectAll() {
    for (const it of items) {
      if (it.picked_qty !== it.ordered_qty) changeQty(it, it.ordered_qty);
    }
  }
  // Clears the pick (null) rather than writing 0: a line nobody picked is
  // billed at what was ordered, while 0 is a pick of nothing and bills nothing.
  function deselectAll() {
    for (const it of items) {
      if (it.picked_qty != null) changeQty(it, null);
    }
  }

  async function saveRack(productId: string) {
    const location = rackDraft;
    setEditingRackId(null);
    await fetch("/api/products/rack", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId, rackLocation: location }),
    });
    load();
  }

  async function saveStock(item: OrderItemRow) {
    const value = Number(stockDraft);
    setEditingStockId(null);
    if (!Number.isFinite(value) || value < 0) return;
    if (value === (item.product?.stock_on_hand ?? -1)) return;
    const res = await fetch("/api/products/stock", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: item.product_id, stockOnHand: value }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? t("orders.saveStockFailed"));
    }
    load();
  }

  async function saveItemField(
    itemId: string,
    patch: { orderedQty?: number } | { unitPrice?: number } | { priceBeforeDiscount?: number } | { discountPercent?: number }
  ) {
    setEditingQtyId(null);
    setEditingPriceId(null);
    setEditingDiscountId(null);
    // An emptied box is a change of mind, not a 0 (draftNumber gives NaN).
    if (Object.values(patch).some((v) => !Number.isFinite(v))) return;
    const res = await fetch("/api/orders/update-item", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ itemId, ...patch }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error ?? t("orders.saveFailed"));
    }
    load();
  }

  // Adds an article to an order that has already been written. The price
  // comes from the server (the list price — since 2026-11-19 a customer's old
  // price goes on only when a manager applies it on a new order) rather than
  // being decided here.
  async function addItem(p: Product) {
    setProductSearch("");
    setProductResults([]);
    await run(async () => {
      const res = await fetch("/api/orders/add-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, productId: p.id, qty: p.default_qty || 1 }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.addArticleFailed"));
    });
  }

  // Optimistic, with a real rollback: the row goes the moment it is tapped
  // and comes back if the server refuses.
  async function removeItem(item: OrderItemRow) {
    const previous = items;
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    try {
      const res = await fetch("/api/orders/remove-item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.removeLineFailed"));
      tapSuccess();
      await load();
      onChanged();
    } catch (e) {
      setItems(previous);
      toast.error(friendlyError(e, t("orders.removeLineFailed")));
    }
  }

  // A manager picks or unpicks a line at any stage (owner, 2026-09-25).
  // Optimistic with a real rollback; once an order is approved the server
  // moves the stock and totals with the pick, so the reload brings those in.
  async function togglePick(item: OrderItemRow) {
    // 0 reads as unpicked (lib/lineSort.ts), so it ticks back to the whole line.
    const next = isUnpicked(item) ? item.ordered_qty : null;
    const previous = items;
    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, picked_qty: next } : x)));
    try {
      const res = await fetch("/api/orders/update-picked-qty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id, pickedQty: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.updatePickedQtyFailed"));
      tapSuccess();
      await load();
      onChanged();
    } catch (e) {
      setItems(previous);
      toast.error(friendlyError(e, t("orders.updatePickedQtyFailed")));
    }
  }

  // Moves a line one place up or down in the order a manager arranged
  // ("As arranged" sort). `index` is the row as shown, where unpicked lines
  // sit at the end, so the two lines trade places in the arrangement itself.
  // Optimistic, rolled back on refusal.
  async function moveItem(index: number, by: -1 | 1) {
    const a = sortedItems[index];
    const b = sortedItems[index + by];
    if (!a || !b) return;
    const previous = items;
    const next = [...items];
    const ia = next.findIndex((x) => x.id === a.id);
    const ib = next.findIndex((x) => x.id === b.id);
    [next[ia], next[ib]] = [next[ib], next[ia]];
    setItems(next);
    try {
      const res = await fetch("/api/orders/manager-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, lineOrder: next.map((x) => x.id) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.rearrangeFailed"));
    } catch (e) {
      setItems(previous);
      toast.error(friendlyError(e, t("orders.rearrangeFailed")));
    }
  }

  // The discount on the whole order, taken off before VAT. Optimistic on the
  // order row; the reload brings the recomputed VAT and total.
  async function saveOrderDiscount(value: number) {
    setEditingOrderDiscount(false);
    if (!order || !Number.isFinite(value) || value < 0) return;
    const amount = Math.round(value * 100) / 100;
    if (amount === (order.discount_amount ?? 0)) return;
    const previous = order;
    setOrder({ ...order, discount_amount: amount });
    try {
      const res = await fetch("/api/orders/manager-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, discount: amount }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.setOrderDiscountFailed"));
      tapSuccess();
      await load();
      onChanged();
    } catch (e) {
      setOrder(previous);
      toast.error(friendlyError(e, t("orders.setOrderDiscountFailed")));
    }
  }

  // A percentage off every line at once (owner, 2026-09-26), on top of each
  // line's current price — a price a manager set included. An action rather
  // than a setting: the field empties once it is applied, and the Disc % on
  // each line shows the result.
  async function applyLinePercent(value: number) {
    if (!linePercentOpen.current) return;
    linePercentOpen.current = false;
    setEditingLinePercent(false);
    if (!Number.isFinite(value) || value <= 0 || value > 100 || items.length === 0) return;
    const previous = items;
    setItems(items.map((it) => ({ ...it, unit_price: toAed(Math.round((toFils(it.unit_price) * (100 - value)) / 100)) })));
    try {
      const res = await fetch("/api/orders/manager-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, linePercent: value }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.setOrderDiscountFailed"));
      tapSuccess();
      await load();
      onChanged();
    } catch (e) {
      setItems(previous);
      toast.error(friendlyError(e, t("orders.setOrderDiscountFailed")));
    }
  }

  // Pricing from the margin instead of the price. A manager quotes in gross
  // profit far more often than in dirhams per unit, and working the price out
  // by hand is where mistakes happen.
  //
  // price = cost / (1 − gp/100). Cost is never touched — it is what was paid,
  // and the invoice's discount column is derived from the gap between the
  // list price and what is actually charged.
  async function saveLineGpPercent(item: OrderItemRow, targetPct: number) {
    setEditingGpId(null);
    if (item.unit_cost == null || item.unit_cost <= 0) {
      toast.error(t("orders.noCostForMargin"));
      return;
    }
    // 100% would need an infinite price; below -500% is a typo, not an intent.
    const pct = Math.max(-500, Math.min(99, targetPct));
    const price = Math.round((item.unit_cost / (1 - pct / 100)) * 100) / 100;
    await saveItemField(item.id, { unitPrice: price });
  }

  // Agreeing a round number for the whole order. Every line's price moves by
  // the same proportion, so the mix of the order is preserved and the invoice
  // shows the difference as a discount per line.
  async function applySubtotalOverride(target: number) {
    setEditingSubtotal(false);
    const current = subtotal(items);
    if (!(target > 0) || current <= 0) return;
    if (Math.abs(target - current) < 0.005) return;
    const factor = target / current;
    if (
      !confirm(
        t("orders.subtotalOverrideConfirm", { target: formatAed(target) }) +
          (items.length === 1
            ? t("orders.subtotalOverrideDeltaOne", {
                direction: factor < 1 ? t("orders.aReduction") : t("orders.anIncrease"),
                pct: Math.abs(Math.round((1 - factor) * 1000) / 10),
                n: items.length,
              })
            : t("orders.subtotalOverrideDeltaMany", {
                direction: factor < 1 ? t("orders.aReduction") : t("orders.anIncrease"),
                pct: Math.abs(Math.round((1 - factor) * 1000) / 10),
                n: items.length,
              }))
      )
    )
      return;

    setBusy(true);
    try {
      for (const it of items) {
        const price = Math.round(it.unit_price * factor * 100) / 100;
        if (price === it.unit_price) continue;
        const res = await fetch("/api/orders/update-item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: it.id, unitPrice: price }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? t("orders.changeLineFailed"));
        }
      }
      await load();
      onChanged();
    } catch (e) {
      toast.error(friendlyError(e, t("orders.setSubtotalFailed")));
    } finally {
      setBusy(false);
    }
  }

  // Sets the Price column (the price before the line's Disc %) of each line
  // given — the old price to apply it, the list price to remove it. The
  // line's own Disc % stays and comes off the new price, as when a manager
  // types one. Shown at once; put back if the server refuses.
  async function setLinePrices(changes: { item: OrderItemRow; price: number }[]) {
    if (changes.length === 0) return;
    const previous = items;
    const next = new Map(
      changes.map(({ item, price }) => {
        const base = priceBeforeDiscount(item.unit_price, item.product?.price, item.price_before_discount);
        return [item.id, { price_before_discount: price, unit_price: lineDiscountPrice(price, lineDiscountPercent(base, item.unit_price)) }];
      })
    );
    setItems((prev) => prev.map((it) => (next.has(it.id) ? { ...it, ...next.get(it.id)! } : it)));
    setBusy(true);
    try {
      for (const { item, price } of changes) {
        const res = await fetch("/api/orders/update-item", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ itemId: item.id, priceBeforeDiscount: price }),
        });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? t("orders.changeLineFailed"));
        }
      }
      tapSuccess();
    } catch (e) {
      setItems(previous);
      toast.error(friendlyError(e, t("orders.changeLineFailed")));
    } finally {
      setBusy(false);
      await load();
      onChanged();
    }
  }

  async function saveNote(field: NoteField) {
    setSavingNote(true);
    try {
      const res = await fetch("/api/orders/set-note", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId, field, text: noteDraft }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? t("orders.saveNoteFailed"));
      }
      setEditingNote(null);
      load();
    } catch (e) {
      toast.error(friendlyError(e, t("orders.saveNoteFailed")));
    } finally {
      setSavingNote(false);
    }
  }

  // Sort control (§8.4), remembered per user. Article number by default, and
  // unpicked lines always at the end, on every screen and at every stage
  // including picking (owner, 2026-09-26) — this replaced a picking-only
  // control whose default was "Unpicked first". "As arranged" is the order a
  // manager set with the arrows. The PDF and Excel links carry the same sort,
  // so the paper lists the lines as the screen does.
  const pickingMode =
    (user.role === "warehouse" || user.role === "manager" || user.role === "admin") &&
    ["waiting", "picking"].includes(order?.status ?? "");
  const sortedItems = useMemo(() => sortOrderLines(items, lineSort), [items, lineSort]);
  const rowNumbers = useMemo(() => lineNumbers(items), [items]);

  if (loading || !order) {
    return (
      <Sheet open onClose={onClose} title={t("orders.orderTitle")}>
        <div className="text-secondary text-subhead py-10 text-center">{t("common.loading")}</div>
      </Sheet>
    );
  }

  const isManager = (user.role === "manager" || user.role === "admin");
  const isWarehouse = user.role === "warehouse";
  const isSalesman = user.role === "salesman";
  const purgeDays = daysUntilPurge(order.rejected_at);
  // A manager or admin changes an order at any stage but the trash (owner,
  // 2026-09-25) — the server moves stock and totals with each change.
  const managerEdits = isManager && order.status !== "cancelled";
  // §Next Updates Orders: "make order data editable" — a salesman's own
  // order while draft/pending, or in picking (lib/salesmanEdit.ts); a
  // manager's at any stage (above).
  const canEditItems =
    managerEdits ||
    (["draft", "pending"].includes(order.status) && order.salesman_id === user.id) ||
    isOwnOrderInPicking(order, user);
  // The Picked column: a manager sees and changes what is picked at every
  // stage, and the warehouse while it picks. The tick picks the whole line;
  // the quantity box beside it, while picking, is for a short pick. Without
  // the tick a full line could not be marked picked on the web at all — the
  // box does nothing when left at the ordered quantity (owner, 2026-09-27).
  const showPickedColumn = managerEdits || (isWarehouse && pickingMode);
  // Unpicked lines are marked once picking has begun (owner, 2026-09-27):
  // they are billed at what was ordered unless a manager removes them.
  const flagUnpicked = !["draft", "pending", "rejected", "accepted", "waiting", "cancelled"].includes(order.status);
  const showArrange = managerEdits && !pickingMode && lineSort === "arranged" && items.length > 1;
  const orderDiscountAmount = order.discount_amount ?? 0;
  // Imported invoices carry no lines, so their stored subtotal is all there is.
  const grossSubtotal = items.length ? subtotal(items) : (order.subtotal ?? 0) + orderDiscountAmount;
  // This order's gross profit, amount and %, the way the Orders list and the
  // Dashboard work it out (gpFilsByOrder, lib/queries/dashboard.ts): the sale
  // net of the order discount less the cost of the lines, a line with no cost
  // on record left out of both sides, GP % of the sale that has a cost. In
  // fils, so the row agrees with the list to the fil. Cost is null for anyone
  // but a manager, so for them every line is uncosted and the row is not drawn.
  // Plain arithmetic, not a hook: this sits below the loading return, and a
  // hook here broke every order with React error 310 (2026-10-13).
  const orderGp = (() => {
    const saleFils = toFils(Math.max(0, grossSubtotal - orderDiscountAmount));
    let costFils = 0;
    let noCostFils = 0;
    for (const it of items) {
      const qty = effectiveQty(it);
      if (it.unit_cost == null) noCostFils += Math.round(toFils(it.unit_price) * qty);
      else costFils += Math.round(toFils(it.unit_cost) * qty);
    }
    const costed = Math.max(0, saleFils - noCostFils);
    if (costed === 0 && costFils === 0) return { gp: 0, costedSale: 0, uncostedSale: toAed(saleFils) };
    return { gp: toAed(costed - costFils), costedSale: toAed(costed), uncostedSale: toAed(saleFils - costed) };
  })();
  // An order's own rate (Additional changes) is used even here: 0 is a real
  // rate, so a stored VAT of 0 is not mistaken for "not worked out yet".
  const ownVatRate = order.vat_rate_override ?? null;
  const fallbackBilled = billed(Math.max(0, grossSubtotal - orderDiscountAmount), ownVatRate ?? FALLBACK_VAT_RATE);
  // Once accepted the order is the warehouse's: a line that is not on the
  // shelf can come off it and a forgotten one can go on, by the warehouse or
  // a manager, until approval moves stock (add-item / remove-item routes,
  // same rule). Quantity and price edits keep the narrower canEditItems.
  const canRemoveItems =
    canEditItems ||
    (["waiting", "picking", "packed"].includes(order.status) && (isManager || isWarehouse));
  // A manager may delete any order; a salesman only their own, and only
  // while it is still theirs to change.
  const canDelete =
    isManager ||
    (order.salesman_id === user.id && ["draft", "pending"].includes(order.status));
  // The old-price rows (2026-11-19): a manager's or admin's, wherever they
  // may change a price on this order. Plain functions, not hooks — this is
  // below the loading return.
  const canApplyOldPrices = isManager && canEditItems && !!order.customer_id;
  const lineBase = (it: OrderItemRow) => priceBeforeDiscount(it.unit_price, it.product?.price, it.price_before_discount);
  // The old price worth offering: one that differs from the list price.
  const oldPriceFor = (it: OrderItemRow): number | null => {
    const old = oldPrices.get(it.product_id);
    const list = it.product?.price;
    return old != null && list != null && old !== money(list) ? old : null;
  };
  const oldPriceApplied = (it: OrderItemRow) => {
    const old = oldPriceFor(it);
    return old != null && money(lineBase(it)) === old;
  };
  const oldPriceLines = canApplyOldPrices ? items.filter((it) => oldPriceFor(it) !== null) : [];
  const appliedOldPrices = oldPriceLines.filter(oldPriceApplied).length;
  // Every column the table draws, so an old-price row spans the lot.
  const showRackColumn =
    items.some((it) => it.product?.rack_location) || ((isWarehouse || isManager) && ["waiting", "picking"].includes(order.status));
  const showSohColumn = (isWarehouse || isManager) && ["waiting", "picking"].includes(order.status);
  const showGpColumn = isManager && items.some((it) => it.unit_cost != null);
  const columnCount =
    (showPickedColumn ? 1 : 0) + 1 + (showArrange ? 1 : 0) + 1 + (showRackColumn ? 1 : 0) + (showSohColumn ? 1 : 0) +
    1 + 1 + (isManager ? 1 : 0) + 1 + (showGpColumn ? 1 : 0) + (canRemoveItems ? 1 : 0);
  const twoDp = (n: number, sign = false) =>
    n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2, ...(sign ? { signDisplay: "exceptZero" as const } : {}) });

  return (
    <>
    <Sheet
      open
      onClose={onClose}
      title={
        order.invoice_number
          ? t("orders.invoiceNumberTitle", { invoiceNumber: order.invoice_number })
          : t("orders.orderWithStatus", { status: order.status })
      }
      headerExtra={
        <div className="flex items-center gap-3">
          {overseasPlace && (
            <span className="px-3 py-1.5 rounded-card bg-accent/12 text-accent text-caption font-semibold">
              {t("countryStock.orderFrom", { place: overseasPlace })}
            </span>
          )}
          {order.status !== "draft" && (
            <>
              <a
                href={`/api/invoice-pdf?orderId=${order.id}&sort=${lineSort}`}
                target="_blank"
                rel="noreferrer"
                className="px-3 py-1.5 rounded-card border border-hairline text-caption font-semibold text-secondary hover:text-accent hover:border-accent/50 transition-colors"
              >
                {t("orders.exportPdf")}
              </a>
              {isManager && (
                <a
                  href={`/api/orders/excel?orderId=${order.id}&sort=${lineSort}`}
                  className="px-3 py-1.5 rounded-card border border-hairline text-caption font-semibold text-secondary hover:text-accent hover:border-accent/50 transition-colors"
                >
                  {t("orders.exportExcel")}
                </a>
              )}
            </>
          )}
          {isManager && (
            <Button tier="tinted" onClick={() => setShowEditFields(true)} className="!px-3 !py-1.5 text-caption">
              {t("orders.editDetails")}
            </Button>
          )}
          {managerEdits && (
            <Button tier="tinted" onClick={() => setShowAdditional(true)} className="!px-3 !py-1.5 text-caption">
              {t("orders.additionalChanges")}
            </Button>
          )}
          {/* §Orders: an order can be deleted, and deleting it puts the
              stock back and takes it off the statement. It goes to the Trash
              rather than away, so nothing is lost by a mis-tap. */}
          {canDelete && (
            <Button
              tier="plain"
              disabled={busy}
              onClick={() => {
                const label = order.invoice_number
                  ? t("orders.invoiceLabel", { invoiceNumber: order.invoice_number })
                  : t("orders.thisOrder");
                if (!confirm(t("orders.deleteOrderConfirm", { label }))) {
                  return;
                }
                run(async () => {
                  const result = await deleteOrder(order.id);
                  const parts: string[] = [t("orders.movedToTrash")];
                  if (result.stockRestored)
                    parts.push(t("orders.backInStock", { n: result.stockRestored }));
                  if (result.paymentsReleased) {
                    parts.push(
                      result.paymentsReleased === 1
                        ? t("orders.paymentReleasedOne", { n: result.paymentsReleased })
                        : t("orders.paymentsReleasedMany", { n: result.paymentsReleased })
                    );
                  }
                  toast.success(parts.join(" "));
                  onClose();
                });
              }}
              className="!px-3 !py-1.5 text-caption text-[--status-danger]"
            >
              {t("common.delete")}
            </Button>
          )}
        </div>
      }
      footer={
        <OrderActions
          order={order}
          user={user}
          busy={busy}
          confirmReject={confirmReject}
          setConfirmReject={setConfirmReject}
          run={run}
          unpickedCount={items.filter(isUnpicked).length}
        />
      }
    >
      <div className="flex items-center gap-2 flex-wrap mb-4">
        <OrderStatusPill status={order.status} />
        {/* An order that was changed after it was sent says so, beside its
            status — same pill as an edited payment carries (§Payments:
            "shows as edited"). Absent until RUN-ME-19 has been run. */}
        {order.edited_at && (
          <span title={t("orders.editedAt", { date: new Date(order.edited_at).toLocaleString() })}>
            <Pill tone="warning">{t("orders.edited")}</Pill>
          </span>
        )}
        {order.status === "rejected" && purgeDays != null && (
          <Pill tone={purgeDays <= 5 ? "danger" : "warning"}>
            {purgeDays <= 0
              ? t("orders.purgingToday")
              : purgeDays === 1
                ? t("orders.purgeInDaysOne", { n: purgeDays })
                : t("orders.purgeInDaysMany", { n: purgeDays })}
          </Pill>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-subhead mb-5">
        <Field
          label={t("orders.customer")}
          value={order.customer?.name ?? order.new_customer_note ?? t("common.notSet")}
        />
        {order.salesman?.full_name && <Field label={t("orders.salesman")} value={order.salesman.full_name} />}
        {order.customer?.district && <Field label={t("orders.district")} value={order.customer.district} />}
        <Field label={t("orders.created")} value={new Date(order.created_at).toLocaleString()} />
      </div>

      {/* Role-routed notes (§Orders) — each channel only rendered for the
          roles it's actually relevant to: Manager sees all three, Warehouse
          only sees the Manager->Warehouse and their own Warehouse->Manager
          note, Salesman only sees Manager->Salesman and their own
          Salesman->Manager note. */}
      {order.warehouse_note && (isWarehouse || isManager) && (
        <div className="mb-3 p-3 rounded-card bg-canvas">
          <div className="text-caption text-secondary font-semibold mb-1">{t("orders.noteForWarehouse")}</div>
          <div className="text-subhead">{order.warehouse_note}</div>
        </div>
      )}
      {order.salesman_note && (isSalesman || isManager) && (
        <div className="mb-3 p-3 rounded-card bg-canvas">
          <div className="text-caption text-secondary font-semibold mb-1">{t("orders.noteForSalesman")}</div>
          <div className="text-subhead">{order.salesman_note}</div>
        </div>
      )}
      {order.manager_note && (isSalesman || isWarehouse || isManager) && (
        <div className="mb-3 p-3 rounded-card bg-canvas">
          <div className="text-caption text-secondary font-semibold mb-1">{t("orders.noteForManager")}</div>
          <div className="text-subhead">{order.manager_note}</div>
        </div>
      )}

      {/* Writing a note. The warehouse writes to the manager while the
          order is with them; a manager writes to the warehouse or the
          salesman on any order, as the phone's order editor allows. Who may
          write which note is enforced again by /api/orders/set-note. */}
      {((isWarehouse && ["waiting", "picking", "packed"].includes(order.status)) || isManager) && (
        <div className="mb-5">
          {editingNote ? (
            <div className="p-3 rounded-card bg-canvas">
              <Label>{t(NOTE_LABEL[editingNote])}</Label>
              <textarea
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-card border border-hairline bg-surface text-subhead outline-none focus:border-accent min-h-[64px]"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <div className="flex gap-2 mt-2">
                <Button tier="plain" onClick={() => setEditingNote(null)}>{t("common.cancel")}</Button>
                <Button tier="tinted" disabled={savingNote} onClick={() => saveNote(editingNote)}>
                  {savingNote ? t("common.saving") : t("common.save")}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex gap-2 flex-wrap">
              {(isManager ? (["warehouse_note", "salesman_note"] as const) : (["manager_note"] as const)).map((field) => (
                <Button
                  key={field}
                  tier="plain"
                  onClick={() => { setNoteDraft(order[field] ?? ""); setEditingNote(field); }}
                >
                  {t(order[field] ? NOTE_EDIT[field] : NOTE_ADD[field])}
                </Button>
              ))}
            </div>
          )}
        </div>
      )}

      {items.length > 1 && (
        <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
          <div
            className="flex rounded-card border border-hairline overflow-hidden"
            role="group"
            aria-label={t("orders.sortLines")}
          >
            {LINE_SORTS.map((s) => (
              <button
                key={s}
                onClick={() => updatePrefs({ lineSort: s })}
                aria-pressed={lineSort === s}
                className={`px-2.5 py-1 text-caption font-medium ${
                  lineSort === s ? "bg-accent text-white" : "text-secondary"
                }`}
              >
                {t(s === "article" ? "orders.sortArticleNo" : s === "rack" ? "orders.sortRack" : "orders.sortArranged")}
              </button>
            ))}
          </div>
          {(isWarehouse || isManager) && ["waiting", "picking"].includes(order.status) && (
            <div className="flex items-center gap-2">
              <Button tier="tinted" onClick={selectAll}>{t("orders.selectAll")}</Button>
              <Button tier="plain" onClick={deselectAll}>{t("orders.deselectAll")}</Button>
            </div>
          )}
        </div>
      )}

      {/* Shows the old-price rows; it reprices nothing itself. */}
      {canApplyOldPrices && items.length > 0 && (
        <div className="mb-2 space-y-1.5">
          <button
            onClick={() => setShowOldPrices((v) => !v)}
            aria-expanded={showOldPrices}
            className="w-full text-left px-3 py-2 min-h-[44px] rounded-card bg-accent/8 text-accent text-caption font-semibold"
          >
            {t(showOldPrices ? "orders.hideLastPrices" : "orders.useLastPrices", {
              name: order.customer?.name ?? t("orders.customer"),
            })}
          </button>
          {showOldPrices && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-card bg-accent/8">
              <span className="flex-1 min-w-[160px] text-caption text-secondary">
                {oldPriceLines.length > 0
                  ? t("orders.oldPricesFound", { n: oldPriceLines.length, name: order.customer?.name ?? "" })
                  : t("orders.noOldPrices", { name: order.customer?.name ?? "" })}
              </span>
              {oldPriceLines.length > 0 && (
                <>
                  <Button
                    tier="tinted"
                    className="min-h-[44px] text-caption"
                    disabled={busy || appliedOldPrices === oldPriceLines.length}
                    onClick={() =>
                      setLinePrices(
                        oldPriceLines.filter((it) => !oldPriceApplied(it)).map((it) => ({ item: it, price: oldPriceFor(it)! }))
                      )
                    }
                  >
                    {t("orders.applyAllOldPrices")}
                  </Button>
                  <Button
                    tier="plain"
                    className="min-h-[44px] text-caption"
                    disabled={busy || appliedOldPrices === 0}
                    onClick={() =>
                      setLinePrices(oldPriceLines.filter(oldPriceApplied).map((it) => ({ item: it, price: money(it.product!.price) })))
                    }
                  >
                    {t("orders.removeAllOldPrices")}
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="border border-hairline rounded-card overflow-hidden mb-4">
        <table className="w-full text-subhead">
          <thead>
            <tr className="text-caption text-secondary uppercase text-left border-b border-hairline">
              {showPickedColumn && (
                <th className="ps-2 py-2.5 font-medium"><span className="sr-only">{t("orders.headerPicked")}</span></th>
              )}
              <th className="ps-2 py-2.5 font-medium text-right tabular-nums">{t("orders.headerRowNumber")}</th>
              {showArrange && <th className="ps-1 py-2.5 font-medium"><span className="sr-only">{t("orders.headerArrange")}</span></th>}
              <th className="px-3 py-2.5 font-medium">{t("orders.headerItem")}</th>
              {showRackColumn && (
                <th className="px-3 py-2.5 font-medium">{t("orders.headerRack")}</th>
              )}
              {showSohColumn && (
                <th className="px-3 py-2.5 font-medium text-right">{t("orders.headerSoh")}</th>
              )}
              <th className="px-3 py-2.5 font-medium text-right">{t("orders.headerQty")}</th>
              <th className="px-3 py-2.5 font-medium text-right tabular-nums">{t("orders.headerPrice")}</th>
              {isManager && (
                <th className="px-3 py-2.5 font-medium text-right tabular-nums">{t("orders.headerDiscount")}</th>
              )}
              <th className="px-3 py-2.5 font-medium text-right tabular-nums">{t("common.total")}</th>
              {showGpColumn && (
                <th className="px-3 py-2.5 font-medium text-right tabular-nums">{t("orders.gp")}</th>
              )}
              {canRemoveItems && <th className="px-3 py-2.5 font-medium"><span className="sr-only">{t("common.remove")}</span></th>}
            </tr>
          </thead>
          <tbody>
            {sortedItems.map((it, index) => {
              const canPick =
                (isWarehouse || isManager) && ["waiting", "picking"].includes(order.status);
              const showStrike =
                it.picked_qty != null && it.picked_qty !== it.ordered_qty;
              const qty = effectiveQty(it);
              const lineTotal = it.unit_price * qty;
              // What the Price column shows a manager; the Disc % is the gap
              // between it and what the line charges (lib/money.ts).
              const basePrice = priceBeforeDiscount(it.unit_price, it.product?.price, it.price_before_discount);
              const lineCost = (it.unit_cost ?? 0) * qty;
              const lineGp = lineTotal - lineCost;
              const lineGpPct = lineTotal > 0 ? (lineGp / lineTotal) * 100 : 0;
              const old = showOldPrices && canApplyOldPrices ? oldPriceFor(it) : null;
              const oldApplied = old !== null && oldPriceApplied(it);
              return (
                <Fragment key={it.id}>
                <tr
                  className={`${old !== null ? "" : "border-b border-hairline last:border-0"} ${
                    flagUnpicked && isUnpicked(it) ? "bg-warning/10" : ""
                  }`}
                >
                  {showPickedColumn && (
                    <td className="ps-2 py-1 align-middle">
                      {/* The pick tick. While picking it is the same write as
                          Select all / Deselect all, queued if the floor is
                          offline; after picking a manager's tick goes through
                          manager_edit_order. Unticking clears the pick, so the
                          line is billed at what was ordered unless the
                          manager removes it. */}
                      <label className="min-w-11 min-h-11 flex items-center justify-center cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4"
                          checked={!isUnpicked(it)}
                          aria-label={
                            isUnpicked(it)
                              ? t("orders.pickNamed", { name: it.description ?? it.sku })
                              : t("orders.unpickNamed", { name: it.description ?? it.sku })
                          }
                          onChange={() => {
                            tap();
                            if (pickingMode) changeQty(it, isUnpicked(it) ? it.ordered_qty : null);
                            else togglePick(it);
                          }}
                        />
                      </label>
                    </td>
                  )}
                  <td className="ps-2 py-2.5 text-right tabular-nums text-secondary">{rowNumbers.get(it.id)}</td>
                  {showArrange && (
                    <td className="ps-1 py-1 align-middle">
                      <div className="flex flex-col">
                        <button
                          className="min-w-11 min-h-[22px] flex items-center justify-center text-secondary hover:text-accent disabled:opacity-30"
                          disabled={index === 0 || isUnpicked(sortedItems[index - 1]) !== isUnpicked(it)}
                          aria-label={t("orders.moveUpNamed", { name: it.description ?? it.sku })}
                          onClick={() => {
                            tap();
                            moveItem(index, -1);
                          }}
                        >
                          <ChevronUp size={14} />
                        </button>
                        <button
                          className="min-w-11 min-h-[22px] flex items-center justify-center text-secondary hover:text-accent disabled:opacity-30"
                          disabled={
                            index === sortedItems.length - 1 || isUnpicked(sortedItems[index + 1]) !== isUnpicked(it)
                          }
                          aria-label={t("orders.moveDownNamed", { name: it.description ?? it.sku })}
                          onClick={() => {
                            tap();
                            moveItem(index, 1);
                          }}
                        >
                          <ChevronDown size={14} />
                        </button>
                      </div>
                    </td>
                  )}
                  <td className="px-3 py-2.5">
                    <div className="font-medium">{it.description ?? it.product_id}</div>
                    <div className="text-caption text-secondary">{it.sku}</div>
                  </td>
                  {(items.some((x) => x.product?.rack_location) ||
                    ((isWarehouse || isManager) && ["waiting", "picking"].includes(order.status))) && (
                    <td className="px-3 py-2.5 text-secondary">
                      {editingRackId === it.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            autoFocus
                            className="w-16 px-1.5 py-1 rounded-inner border border-hairline text-caption"
                            value={rackDraft}
                            onChange={(e) => setRackDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && saveRack(it.product_id)}
                            onBlur={() => saveRack(it.product_id)}
                          />
                        </div>
                      ) : (isWarehouse || isManager) && ["waiting", "picking"].includes(order.status) ? (
                        <button
                          className="flex items-center gap-1 hover:text-accent"
                          onClick={() => {
                            setRackDraft(it.product?.rack_location ?? "");
                            setEditingRackId(it.id);
                          }}
                        >
                          {it.product?.rack_location || t("common.notSet")}
                          <Pencil size={11} />
                        </button>
                      ) : (
                        it.product?.rack_location || ""
                      )}
                    </td>
                  )}
                  {/* The shelf count, correctable right here. A mismatch is
                      found while picking, and making someone report it later
                      is how the figure stays wrong. */}
                  {canPick && (
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {/* The figure here is the UAE shelf; an order from
                          another country (RUN-ME-42) does not draw on it. */}
                      {overseasPlace ? (
                        <span className="text-secondary">{t("common.notSet")}</span>
                      ) : editingStockId === it.id ? (
                        <input
                          autoFocus
                          type="number"
                          min={0}
                          className="w-16 px-1.5 py-1 rounded-inner border border-hairline text-right tabular-nums"
                          value={stockDraft}
                          onChange={(e) => setStockDraft(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && saveStock(it)}
                          onBlur={() => saveStock(it)}
                        />
                      ) : (
                        <button
                          className={`flex items-center gap-1 ms-auto hover:text-accent ${
                            (it.product?.stock_on_hand ?? 0) <= 0 ? "text-[--status-danger]" : "text-secondary"
                          }`}
                          title={t("orders.correctShelfCount")}
                          onClick={() => {
                            setStockDraft(String(it.product?.stock_on_hand ?? 0));
                            setEditingStockId(it.id);
                          }}
                        >
                          {it.product?.stock_on_hand ?? t("common.notSet")}
                          <Pencil size={11} />
                        </button>
                      )}
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {canPick ? (
                      <div className="flex items-center justify-end gap-2">
                        {showStrike && (
                          <span className="line-through text-secondary text-caption">
                            {it.ordered_qty}
                          </span>
                        )}
                        {pendingSyncIds.includes(it.id) && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-[--status-warning] shrink-0"
                            title={t("orders.notYetSynced")}
                          />
                        )}
                        <input
                          type="number"
                          min={0}
                          className="w-16 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                          // Keyed on the pick so a refused save or another
                          // picker's change shows, rather than what was typed.
                          key={`${it.id}:${it.picked_qty ?? ""}:${it.ordered_qty}`}
                          defaultValue={it.picked_qty ?? it.ordered_qty}
                          onBlur={(e) => {
                            const v = draftNumber(e.target.value);
                            if (!Number.isFinite(v)) {
                              e.target.value = String(it.picked_qty ?? it.ordered_qty);
                              return;
                            }
                            if (v !== (it.picked_qty ?? it.ordered_qty)) {
                              tap();
                              // A manager's typed quantity changes the line
                              // itself, not the pick: it must not tick the
                              // line, and unticking must not bring the old
                              // quantity back (owner, 2026-11-30;
                              // RUN-ME-54). The warehouse's box is a short pick.
                              if (isManager) saveItemField(it.id, { orderedQty: v });
                              else changeQty(it, v);
                            }
                          }}
                        />
                      </div>
                    ) : canEditItems ? (
                      editingQtyId === it.id ? (
                        <input
                          autoFocus
                          type="number"
                          min={0}
                          className="w-16 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                          value={qtyDraft}
                          onChange={(e) => setQtyDraft(e.target.value)}
                          onKeyDown={(e) => e.key === "Enter" && saveItemField(it.id, { orderedQty: draftNumber(qtyDraft) })}
                          onBlur={() => saveItemField(it.id, { orderedQty: draftNumber(qtyDraft) })}
                        />
                      ) : (
                        <button
                          className="flex items-center gap-1 hover:text-accent ms-auto"
                          onClick={() => {
                            // A picked line's billed figure is its picked
                            // quantity, and that is the one a manager's
                            // edit changes (manager_edit_order).
                            setQtyDraft(String(isManager ? effectiveQty(it) : it.ordered_qty));
                            setEditingQtyId(it.id);
                          }}
                        >
                          {showStrike && (
                            <span className="line-through text-secondary me-1">{it.ordered_qty}</span>
                          )}
                          {isManager ? effectiveQty(it) : it.ordered_qty}
                          <Pencil size={11} />
                        </button>
                      )
                    ) : showStrike ? (
                      <>
                        <span className="line-through text-secondary me-1">{it.ordered_qty}</span>
                        {it.picked_qty}
                      </>
                    ) : (
                      effectiveQty(it)
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">
                    {/* A price is the manager's to change (2026-09-21); the
                        route refuses anyone else. A manager sees and edits
                        the price before the line's discount, which sits in
                        its own column (owner, 2026-09-29); everyone else
                        has no Disc % column and reads what the line charges. */}
                    {isManager ? (
                      canEditItems ? (
                        editingPriceId === it.id ? (
                          <input
                            autoFocus
                            type="number"
                            min={0}
                            step="0.01"
                            className="w-20 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                            value={priceDraft}
                            onChange={(e) => setPriceDraft(e.target.value)}
                            onKeyDown={(e) =>
                              e.key === "Enter" && saveItemField(it.id, { priceBeforeDiscount: draftNumber(priceDraft) })
                            }
                            onBlur={() => saveItemField(it.id, { priceBeforeDiscount: draftNumber(priceDraft) })}
                          />
                        ) : (
                          <button
                            className="flex items-center gap-1 hover:text-accent ms-auto"
                            onClick={() => {
                              setPriceDraft(String(basePrice));
                              setEditingPriceId(it.id);
                            }}
                          >
                            {formatAed(basePrice)}
                            <Pencil size={11} />
                          </button>
                        )
                      ) : (
                        formatAed(basePrice)
                      )
                    ) : (
                      formatAed(it.unit_price)
                    )}
                  </td>
                  {isManager && (
                    <td className="px-3 py-2.5 text-right tabular-nums">
                      {(() => {
                        const pct = lineDiscountPercent(basePrice, it.unit_price);
                        const label = pct > 0 ? `${pct}%` : t("common.notSet");
                        if (!canEditItems || basePrice <= 0) return <span className={pct > 0 ? "" : "text-secondary"}>{label}</span>;
                        const commit = () =>
                          saveItemField(it.id, { discountPercent: Math.min(100, Math.max(0, Number(discountDraft) || 0)) });
                        return editingDiscountId === it.id ? (
                          <input
                            autoFocus
                            type="number"
                            min={0}
                            max={100}
                            step="0.5"
                            aria-label={t("orders.discountForNamed", { name: it.description ?? it.sku })}
                            className="w-16 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                            value={discountDraft}
                            onChange={(e) => setDiscountDraft(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && commit()}
                            onBlur={commit}
                          />
                        ) : (
                          <button
                            className="flex items-center gap-1 hover:text-accent ms-auto"
                            title={t("orders.setLineDiscount", { price: formatAed(basePrice) })}
                            onClick={() => {
                              setDiscountDraft(pct > 0 ? String(pct) : "");
                              setEditingDiscountId(it.id);
                            }}
                          >
                            <span className={pct > 0 ? "" : "text-secondary"}>{label}</span>
                            <Pencil size={11} />
                          </button>
                        );
                      })()}
                    </td>
                  )}
                  <td className="px-3 py-2.5 text-right tabular-nums font-medium">{formatAed(lineTotal)}</td>
                  {isManager && items.some((x) => x.unit_cost != null) && (
                    <td
                      className={`px-3 py-2.5 text-right tabular-nums font-medium ${
                        it.unit_cost == null
                          ? "text-secondary"
                          : lineGp >= 0
                          ? "text-accent"
                          : "text-[--status-danger]"
                      }`}
                    >
                      {it.unit_cost == null ? (
                        t("common.notSet")
                      ) : canEditItems ? (
                        // Typing a margin here sets the price. Cost stays put.
                        editingGpId === it.id ? (
                          <input
                            autoFocus
                            type="number"
                            step="0.1"
                            max={99}
                            className="w-16 px-1.5 py-1 rounded-inner border border-hairline text-right tabular-nums"
                            value={gpDraft}
                            onChange={(e) => setGpDraft(e.target.value)}
                            onKeyDown={(e) =>
                              e.key === "Enter" && saveLineGpPercent(it, gpDraft.trim() === "" ? NaN : Number(gpDraft))
                            }
                            onBlur={() => saveLineGpPercent(it, gpDraft.trim() === "" ? NaN : Number(gpDraft))}
                          />
                        ) : (
                          <button
                            className="flex items-center gap-1 hover:text-accent ms-auto"
                            title={t("orders.setPriceFromMargin")}
                            onClick={() => {
                              setGpDraft(lineGpPct.toFixed(1));
                              setEditingGpId(it.id);
                            }}
                          >
                            {formatAed(lineGp)} · {Math.round(lineGpPct)}%
                            <Pencil size={11} />
                          </button>
                        )
                      ) : (
                        `${formatAed(lineGp)} · ${Math.round(lineGpPct)}%`
                      )}
                    </td>
                  )}
                  {canRemoveItems && (
                    <td className="px-3 py-2.5 text-right">
                      <button
                        className="p-1.5 -m-1.5 text-secondary hover:text-[--status-danger] transition-colors"
                        title={t("orders.removeThisLine")}
                        aria-label={t("orders.removeNamed", { name: it.description ?? it.sku })}
                        onClick={() => {
                          tap();
                          removeItem(it);
                        }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </td>
                  )}
                </tr>
                {/* The old-price row: what this customer was last billed
                    beside the list price, and the difference. */}
                {old !== null && (
                  <tr className="border-b border-hairline last:border-0 bg-accent/8">
                    <td colSpan={columnCount} className="px-3 py-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="flex-1 min-w-[200px] text-caption text-secondary tabular-nums">
                          {t("orders.oldPriceVsList", {
                            old: twoDp(old),
                            list: twoDp(it.product!.price),
                            diff: twoDp(old - it.product!.price, true),
                          })}
                        </span>
                        {oldApplied ? (
                          <Button
                            tier="plain"
                            className="min-h-[44px] text-caption"
                            disabled={busy}
                            aria-label={t("orders.removeOldPriceNamed", { name: it.sku })}
                            onClick={() => setLinePrices([{ item: it, price: money(it.product!.price) }])}
                          >
                            {t("orders.removeOldPrice")}
                          </Button>
                        ) : (
                          <Button
                            tier="tinted"
                            className="min-h-[44px] text-caption"
                            disabled={busy}
                            aria-label={t("orders.applyOldPriceNamed", { name: it.sku })}
                            onClick={() => setLinePrices([{ item: it, price: old }])}
                          >
                            {t("orders.applyOldPrice")}
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* A forgotten article, added where the order is being read rather than
          by starting a second order. Same search, same debounce and same
          result row as the new-order sheet. */}
      {canRemoveItems && (
        <div className="mb-4">
          {!addingItem ? (
            <Button tier="plain" onClick={() => setAddingItem(true)} className="flex items-center gap-1.5">
              <Search size={15} /> {t("orders.addArticle")}
            </Button>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-secondary" />
                  <TextInput
                    autoFocus
                    className="ps-9"
                    placeholder={t("orders.articleSearchPlaceholder")}
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                  />
                </div>
                <Button
                  tier="plain"
                  onClick={() => {
                    setAddingItem(false);
                    setProductSearch("");
                    setProductResults([]);
                  }}
                >
                  {t("common.done")}
                </Button>
              </div>
              {productResults.length > 0 && (
                <div className="mt-1 border border-hairline rounded-card overflow-hidden max-h-48 overflow-y-auto">
                  {productResults.map((p) => (
                    <button
                      key={p.id}
                      disabled={busy}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-canvas text-subhead border-b border-hairline last:border-0 flex justify-between disabled:opacity-40"
                      onClick={() => addItem(p)}
                    >
                      <span>
                        <span className="font-medium">{p.sku}</span> — {p.name}
                      </span>
                      <span className="tabular-nums text-secondary">{formatAed(p.price)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Before approval, orders.subtotal/vat_amount/total default to 0 (not
          null) — live-recompute from items (fallback VAT rate, §money.ts)
          whenever the stored total is still that unset 0. Once approved
          they're the authoritative billed amounts (real vat_rate from
          app_settings), so prefer those over recomputing. */}
      <div className="ms-auto w-full max-w-[260px] space-y-1.5 text-subhead">
        {isManager && canEditItems ? (
          <div className="flex justify-between items-center text-secondary">
            <span>{t("orders.subtotal")}</span>
            {editingSubtotal ? (
              <input
                autoFocus
                type="number"
                min={0}
                step="0.01"
                className="w-24 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                value={subtotalDraft}
                onChange={(e) => setSubtotalDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applySubtotalOverride(Number(subtotalDraft))}
                onBlur={() => applySubtotalOverride(Number(subtotalDraft))}
              />
            ) : (
              <button
                className="tabular-nums flex items-center gap-1 hover:text-accent"
                title={t("orders.setSubtotalHint")}
                onClick={() => {
                  setSubtotalDraft(subtotal(items).toFixed(2));
                  setEditingSubtotal(true);
                }}
              >
                {formatAed(grossSubtotal)}
                <Pencil size={11} />
              </button>
            )}
          </div>
        ) : (
          <Row label={t("orders.subtotal")} value={formatAed(grossSubtotal)} />
        )}
        {managerEdits ? (
          <div className="flex justify-between items-center text-secondary">
            <span>{t("orders.orderDiscount")}</span>
            {editingOrderDiscount ? (
              <input
                autoFocus
                type="number"
                min={0}
                step="0.01"
                aria-label={t("orders.orderDiscount")}
                className="w-24 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                value={orderDiscountDraft}
                onChange={(e) => setOrderDiscountDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && saveOrderDiscount(Number(orderDiscountDraft) || 0)}
                onBlur={() => saveOrderDiscount(Number(orderDiscountDraft) || 0)}
              />
            ) : (
              <button
                className="tabular-nums flex items-center gap-1 hover:text-accent"
                title={t("orders.setOrderDiscount")}
                onClick={() => {
                  setOrderDiscountDraft(orderDiscountAmount > 0 ? orderDiscountAmount.toFixed(2) : "");
                  setEditingOrderDiscount(true);
                }}
              >
                {orderDiscountAmount > 0 ? `−${formatAed(orderDiscountAmount)}` : t("common.notSet")}
                <Pencil size={11} />
              </button>
            )}
          </div>
        ) : (
          orderDiscountAmount > 0 && (
            <Row label={t("orders.orderDiscount")} value={`−${formatAed(orderDiscountAmount)}`} />
          )
        )}
        {managerEdits && items.length > 0 && (
          <div className="flex justify-between items-center text-secondary">
            <span>{t("orders.discountEveryLine")}</span>
            {editingLinePercent ? (
              <span className="flex items-center gap-1">
                <input
                  autoFocus
                  type="number"
                  min={0}
                  max={100}
                  step="0.01"
                  aria-label={t("orders.discountEveryLine")}
                  className="w-16 px-2 py-1 rounded-inner border border-hairline text-right tabular-nums"
                  value={linePercentDraft}
                  onChange={(e) => setLinePercentDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyLinePercent(Number(linePercentDraft) || 0);
                    if (e.key === "Escape") {
                      linePercentOpen.current = false;
                      setEditingLinePercent(false);
                    }
                  }}
                  onBlur={() => applyLinePercent(Number(linePercentDraft) || 0)}
                />
                <span>%</span>
              </span>
            ) : (
              <button
                className="tabular-nums flex items-center gap-1 hover:text-accent"
                title={t("orders.discountEveryLineHint")}
                onClick={() => {
                  setLinePercentDraft("");
                  linePercentOpen.current = true;
                  setEditingLinePercent(true);
                }}
              >
                {t("orders.discountEveryLineAction")}
                <Pencil size={11} />
              </button>
            )}
          </div>
        )}
        <Row
          label={ownVatRate != null ? t("orders.vatWithRate", { rate: formatVatRate(ownVatRate) }) : t("orders.vat")}
          value={formatAed(order.total ? order.vat_amount ?? 0 : fallbackBilled.vatAmount)}
        />
        <Row label={t("common.total")} value={formatAed(order.total || fallbackBilled.total)} bold />
        {isManager && items.length > 0 && (
          <Row
            label={t("orders.grossProfit")}
            value={
              orderGp.costedSale > 0
                ? `${formatAed(orderGp.gp)} · ${((orderGp.gp / orderGp.costedSale) * 100).toFixed(1)}%${
                    orderGp.uncostedSale > 0 ? " *" : ""
                  }`
                : "—"
            }
            title={
              orderGp.costedSale === 0
                ? t("orders.gpNoCost")
                : orderGp.uncostedSale > 0
                  ? t("orders.gpPartial")
                  : undefined
            }
          />
        )}
      </div>

      {!["draft", "cancelled"].includes(order.status) && (
        <ExtensionRequest orderId={order.id} user={user} />
      )}
    </Sheet>
    {showAdditional && (
      <AdditionalChangesSheet
        order={order}
        hasLines={items.length > 0}
        onClose={() => setShowAdditional(false)}
        onSaved={() => {
          setShowAdditional(false);
          load();
          onChanged();
        }}
      />
    )}
    {showEditFields && (
      <EditOrderFieldsSheet
        order={order}
        onClose={() => setShowEditFields(false)}
        onSaved={() => {
          setShowEditFields(false);
          load();
        }}
      />
    )}
    </>
  );
}

// §Orders: "Manager has complete flexibility over an order at any stage
// (invoice number, customer, salesman, PO number editable)" — a Manager-only
// sheet layered over the order detail, independent of status.
// <input type="date"> speaks YYYY-MM-DD in the viewer's own timezone.
function localDateInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// The picked day at the order's original time of day, as UTC ISO — so two
// orders billed the same day keep the order they were billed in.
function moveToDate(originalIso: string | null | undefined, day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  const at = originalIso ? new Date(originalIso) : new Date();
  const moved = new Date(at);
  moved.setFullYear(y, m - 1, d);
  return moved.toISOString();
}

function EditOrderFieldsSheet({
  order,
  onClose,
  onSaved,
}: {
  order: OrderRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [invoiceNumber, setInvoiceNumber] = useState(order.invoice_number ?? "");
  const [poNumber, setPoNumber] = useState("");
  const [poSupported, setPoSupported] = useState(true);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerResults, setCustomerResults] = useState<{ id: string; name: string; code: string }[]>([]);
  const [customerId, setCustomerId] = useState(order.customer_id ?? "");
  const [customerName, setCustomerName] = useState(order.customer?.name ?? "");
  const [salesmen, setSalesmen] = useState<Seller[]>([]);
  const [salesmanId, setSalesmanId] = useState(order.salesman_id ?? "");
  const [saving, setSaving] = useState(false);
  // The billing date — the date this order counts on in sales, aging and
  // statements, and the date printed on its invoice. Editable only once
  // RUN-ME-27 has added the column; until then it is shown and disabled,
  // like the PO number before its migration.
  const billedAtOriginal = order.billed_at ?? order.updated_at;
  const [billedOn, setBilledOn] = useState(localDateInput(billedAtOriginal));
  const [billedSupported, setBilledSupported] = useState(false);

  useEffect(() => {
    const supabase = supabaseBrowser();
    fetchSalesmen(supabase).then(setSalesmen);
    billingDateColumn(supabase).then((col) => setBilledSupported(col === "billed_at"));
    supabase
      .from("orders")
      .select("po_number")
      .eq("id", order.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (error) { setPoSupported(false); return; }
        setPoNumber((data as { po_number: string | null } | null)?.po_number ?? "");
      });
  }, [order.id]);

  useEffect(() => {
    if (!customerSearch) { setCustomerResults([]); return; }
    const t = setTimeout(async () => {
      const supabase = supabaseBrowser();
      const rows = await fetchCustomers(supabase, { search: customerSearch });
      setCustomerResults(rows.map((c) => ({ id: c.id, name: c.name, code: c.code })));
    }, 200);
    return () => clearTimeout(t);
  }, [customerSearch]);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/orders/edit-fields", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: order.id,
          invoice_number: invoiceNumber.trim() || null,
          customer_id: customerId || null,
          ...(salesmanId ? { salesman_id: salesmanId } : {}),
          ...(poSupported ? { po_number: poNumber.trim() || null } : {}),
          // Sent only when it was actually changed: writing it at all marks
          // the date as set by hand, which stops status changes moving it.
          ...(billedSupported && billedOn && billedOn !== localDateInput(billedAtOriginal)
            ? { billed_at: moveToDate(billedAtOriginal, billedOn) }
            : {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.saveFailed"));
      // Sales and aging are cached, and both are bucketed by this date.
      invalidateOrderFacts();
      invalidateAging();
      onSaved();
    } catch (e) {
      toast.error(friendlyError(e, t("orders.saveFailed")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("orders.editOrderDetails")}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>{t("common.cancel")}</Button>
          <Button tier="primary" disabled={saving} onClick={save}>
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      <Label>{t("orders.invoiceNumber")}</Label>
      <TextInput value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} />

      <Label>
        {t("orders.poNumber")}
        {!poSupported && t("orders.notAvailableYet")}
      </Label>
      <TextInput value={poNumber} onChange={(e) => setPoNumber(e.target.value)} disabled={!poSupported} />

      <Label>
        {t("orders.billingDate")}
        {!billedSupported && t("orders.notAvailableYet")}
      </Label>
      <TextInput
        type="date"
        className="tabular-nums"
        value={billedOn}
        onChange={(e) => setBilledOn(e.target.value)}
        disabled={!billedSupported}
      />
      <p className="text-caption text-secondary mt-1">{t("orders.billingDateHint")}</p>

      <Label>{t("orders.customer")}</Label>
      {customerId && !customerSearch ? (
        <div className="flex items-center justify-between p-3 rounded-card bg-canvas">
          <span className="text-subhead">{customerName}</span>
          <button
            className="text-caption text-accent font-medium"
            onClick={() => { setCustomerId(""); setCustomerName(""); }}
          >
            {t("orders.change")}
          </button>
        </div>
      ) : (
        <>
          <TextInput placeholder={t("orders.searchCustomers")} value={customerSearch} onChange={(e) => setCustomerSearch(e.target.value)} />
          {customerResults.length > 0 && (
            <div className="mt-1 border border-hairline rounded-card overflow-hidden max-h-40 overflow-y-auto">
              {customerResults.map((c) => (
                <button
                  key={c.id}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-canvas text-subhead border-b border-hairline last:border-0"
                  onClick={() => { setCustomerId(c.id); setCustomerName(c.name); setCustomerSearch(""); setCustomerResults([]); }}
                >
                  {c.name} <span className="text-caption text-secondary">({c.code})</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {/* An order always names whoever billed it — there is no "none" any
          more, and the server refuses one. Someone who has since left the
          roster still appears here while they are on this order, so saving
          the sheet cannot quietly reassign the sale to the first name in
          the list. */}
      <Label>{t("orders.salesman")}</Label>
      <select
        className="w-full px-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead"
        value={salesmanId}
        onChange={(e) => setSalesmanId(e.target.value)}
      >
        {!salesmanId && <option value="">{t("orders.chooseOption")}</option>}
        {order.salesman && !salesmen.some((s) => s.id === order.salesman!.id) && (
          <option value={order.salesman.id}>{order.salesman.full_name}</option>
        )}
        {salesmen.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
            {s.role === "salesman" ? "" : ` (${s.role})`}
          </option>
        ))}
      </select>
    </Sheet>
  );
}

// Additional changes (owner, 2026-10-22): what an order's invoice says about
// money and tax, beyond its lines — payment terms, VAT, the two VAT numbers,
// the due date and the discount on the whole order. Manager and admin, at
// any stage. Only the fields actually changed are sent, so an un-migrated
// database still takes a change to the ones it has.
// A typed number from an inline editor: NaN when the box was emptied, so the
// caller cancels rather than saving 0; never below 0.
function draftNumber(s: string): number {
  return s.trim() === "" ? NaN : Math.max(0, Number(s));
}

type VatMode = "standard" | "none" | "other";
type VatNoMode = "own" | "none" | "other";

function AdditionalChangesSheet({
  order,
  hasLines,
  onClose,
  onSaved,
}: {
  order: OrderRow;
  hasLines: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const ownRate = order.vat_rate_override ?? null;
  const vatModeOriginal: VatMode = ownRate == null ? "standard" : ownRate === 0 ? "none" : "other";
  const vatOtherOriginal = ownRate != null && ownRate > 0 ? String(Number((ownRate * 100).toFixed(2))) : "";
  const [vatMode, setVatMode] = useState<VatMode>(vatModeOriginal);
  const [vatOther, setVatOther] = useState(vatOtherOriginal);

  const ownVatNo = order.invoice_customer_vat_no ?? null;
  const vatNoModeOriginal: VatNoMode = ownVatNo == null ? "own" : ownVatNo === "" ? "none" : "other";
  const [vatNoMode, setVatNoMode] = useState<VatNoMode>(vatNoModeOriginal);
  const [vatNoOther, setVatNoOther] = useState(ownVatNo ?? "");
  const showTrnOriginal = order.invoice_shows_our_trn !== false;
  const [showTrn, setShowTrn] = useState(showTrnOriginal);

  const dueOriginal = (order.extended_due_date ?? "").slice(0, 10);
  const [due, setDue] = useState(dueOriginal);
  const termsOriginal = order.payment_terms ?? "";
  const [paymentTerms, setPaymentTerms] = useState(termsOriginal);
  const discountOriginal = order.discount_amount ?? 0;
  const [discount, setDiscount] = useState(discountOriginal > 0 ? discountOriginal.toFixed(2) : "");

  // Whether the database has RUN-ME-37 / RUN-ME-38 yet, and the rate the
  // customer is billed at when the order has none of its own.
  const [standardRate, setStandardRate] = useState<number | null>(null);
  const [supported, setSupported] = useState(false);
  const [termsSupported, setTermsSupported] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch(`/api/orders/additional-changes?orderId=${order.id}`)
      .then((r) => r.json())
      .then((d: { standardRate?: number; supported?: boolean; termsSupported?: boolean }) => {
        if (typeof d.standardRate === "number") setStandardRate(d.standardRate);
        setSupported(d.supported === true);
        setTermsSupported(d.termsSupported === true);
      })
      .catch(() => {});
  }, [order.id]);

  const customerVatNo = order.customer?.vat_number?.trim() ?? "";
  const thresholdDays = order.customer?.overdue_threshold_days ?? DEFAULT_OVERDUE_DAYS;

  async function save() {
    const body: Record<string, unknown> = { orderId: order.id };

    if (vatMode !== vatModeOriginal || (vatMode === "other" && vatOther !== vatOtherOriginal)) {
      if (vatMode === "standard") body.vat_rate_override = null;
      else if (vatMode === "none") body.vat_rate_override = 0;
      else {
        const pct = Number(vatOther);
        if (!vatOther.trim() || !Number.isFinite(pct) || pct < 0 || pct > 100) {
          toast.error(t("orders.vatRateInvalid"));
          return;
        }
        body.vat_rate_override = pct / 100;
      }
    }
    const vatNoValue = vatNoMode === "own" ? null : vatNoMode === "none" ? "" : vatNoOther.trim();
    if (vatNoValue !== ownVatNo) body.invoice_customer_vat_no = vatNoValue;
    if (showTrn !== showTrnOriginal) body.invoice_shows_our_trn = showTrn;
    if (due !== dueOriginal) body.extended_due_date = due || null;
    if (paymentTerms.trim() !== termsOriginal.trim()) body.payment_terms = paymentTerms.trim() || null;
    const discountValue = Math.round((Number(discount) || 0) * 100) / 100;
    if (discountValue !== discountOriginal) {
      if (!Number.isFinite(Number(discount || 0)) || Number(discount || 0) < 0) {
        toast.error(t("orders.orderDiscountInvalid"));
        return;
      }
      body.discount = discountValue;
    }
    if (Object.keys(body).length === 1) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/orders/additional-changes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? t("orders.additionalChangesFailed"));
      tapSuccess();
      // The total feeds sales and balances, and the due date feeds aging.
      invalidateOrderFacts();
      invalidateAging();
      onSaved();
    } catch (e) {
      toast.error(friendlyError(e, t("orders.additionalChangesFailed")));
    } finally {
      setSaving(false);
    }
  }

  const selectClass = "w-full px-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead disabled:opacity-60";

  return (
    <Sheet
      open
      onClose={onClose}
      title={t("orders.additionalChanges")}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>{t("common.cancel")}</Button>
          <Button tier="primary" disabled={saving} onClick={save}>
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      <Label>
        {t("orders.paymentTerms")}
        {!termsSupported && t("orders.notAvailableYet")}
      </Label>
      <TextInput
        value={paymentTerms}
        onChange={(e) => setPaymentTerms(e.target.value)}
        placeholder={InvoiceTemplate.paymentTerms}
        maxLength={PAYMENT_TERMS_MAX}
        disabled={!termsSupported}
      />
      <p className="text-caption text-secondary mt-1">
        {t("orders.paymentTermsHint", { standard: InvoiceTemplate.paymentTerms })}
      </p>

      <Label>
        {t("orders.vatOnOrder")}
        {!supported && t("orders.notAvailableYet")}
      </Label>
      <select
        className={selectClass}
        value={vatMode}
        onChange={(e) => setVatMode(e.target.value as VatMode)}
        disabled={!supported}
        aria-label={t("orders.vatOnOrder")}
      >
        <option value="standard">
          {t("orders.vatStandard", { rate: standardRate == null ? "…" : formatVatRate(standardRate) })}
        </option>
        <option value="none">{t("orders.vatNone")}</option>
        <option value="other">{t("orders.vatOther")}</option>
      </select>
      {vatMode === "other" && (
        <div className="flex items-center gap-2 mt-2">
          <TextInput
            type="number"
            min={0}
            max={100}
            step="0.01"
            className="tabular-nums !w-28"
            aria-label={t("orders.vatOtherRate")}
            placeholder={t("orders.vatOtherRate")}
            value={vatOther}
            onChange={(e) => setVatOther(e.target.value)}
            disabled={!supported}
          />
          <span className="text-subhead text-secondary">%</span>
        </div>
      )}
      <p className="text-caption text-secondary mt-1">{t("orders.vatHint")}</p>

      <Label>
        {t("orders.customerVatNo")}
        {!supported && t("orders.notAvailableYet")}
      </Label>
      <select
        className={selectClass}
        value={vatNoMode}
        onChange={(e) => setVatNoMode(e.target.value as VatNoMode)}
        disabled={!supported}
        aria-label={t("orders.customerVatNo")}
      >
        <option value="own">
          {customerVatNo ? t("orders.customerVatNoOwn", { number: customerVatNo }) : t("orders.customerVatNoOwnNone")}
        </option>
        <option value="none">{t("orders.customerVatNoNone")}</option>
        <option value="other">{t("orders.customerVatNoOther")}</option>
      </select>
      {vatNoMode === "other" && (
        <TextInput
          className="mt-2 tabular-nums"
          aria-label={t("orders.customerVatNoOther")}
          value={vatNoOther}
          onChange={(e) => setVatNoOther(e.target.value)}
          maxLength={VAT_NO_MAX}
          disabled={!supported}
        />
      )}
      <label className="flex items-center gap-2 text-subhead mt-3 min-h-[44px]">
        <input
          type="checkbox"
          checked={showTrn}
          onChange={(e) => setShowTrn(e.target.checked)}
          disabled={!supported}
        />
        <span className="tabular-nums">{t("orders.ourTrn", { trn: InvoiceTemplate.trn })}</span>
      </label>

      <Label>{t("orders.dueDate")}</Label>
      <TextInput type="date" className="tabular-nums" value={due} onChange={(e) => setDue(e.target.value)} />
      <p className="text-caption text-secondary mt-1">{t("orders.dueDateHint", { days: thresholdDays })}</p>

      <Label>{t("orders.orderDiscount")}</Label>
      <TextInput
        type="number"
        min={0}
        step="0.01"
        className="tabular-nums"
        value={discount}
        onChange={(e) => setDiscount(e.target.value)}
        disabled={!hasLines}
      />
      <p className="text-caption text-secondary mt-1">
        {hasLines ? t("orders.orderDiscountHint") : t("orders.discountNeedsLines")}
      </p>
    </Sheet>
  );
}

function ExtensionRequest({ orderId, user }: { orderId: string; user: AppUser }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit() {
    if (!reason.trim() || !dueDate) return;
    setSaving(true);
    try {
      await requestExtension(supabaseBrowser(), orderId, user.id, dueDate, reason.trim());
      setSent(true);
    } catch (e) {
      toast.error(friendlyError(e, t("orders.requestExtensionFailed")));
    } finally {
      setSaving(false);
    }
  }

  if (sent) {
    return (
      <div className="mt-4 text-caption text-secondary flex items-center gap-1.5">
        <Clock size={13} /> {t("orders.extensionRequested")}
      </div>
    );
  }

  return (
    <div className="mt-4">
      {!open ? (
        <button
          className="text-caption font-semibold text-secondary flex items-center gap-1.5"
          onClick={() => setOpen(true)}
        >
          <Clock size={13} /> {t("orders.requestPaymentExtension")}
        </button>
      ) : (
        <div className="p-3 rounded-card bg-canvas">
          <TextInput
            placeholder={t("orders.extensionReason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            autoFocus
          />
          <TextInput
            className="mt-2"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
          />
          <div className="flex gap-3 mt-2">
            <Button tier="plain" onClick={() => setOpen(false)}>{t("common.cancel")}</Button>
            <Button tier="primary" disabled={saving || !reason.trim() || !dueDate} onClick={submit}>
              {saving ? t("orders.sending") : t("orders.submitRequest")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-caption text-secondary">{label}</div>
      <div className="font-medium">{value}</div>
    </div>
  );
}

function Row({ label, value, bold, title }: { label: string; value: string; bold?: boolean; title?: string }) {
  return (
    <div className={`flex justify-between ${bold ? "font-bold text-headline" : "text-secondary"}`} title={title}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  );
}

function OrderActions({
  order,
  user,
  busy,
  confirmReject,
  setConfirmReject,
  run,
  unpickedCount,
}: {
  order: OrderRow;
  user: AppUser;
  busy: boolean;
  confirmReject: boolean;
  setConfirmReject: (v: boolean) => void;
  run: (fn: () => Promise<void>) => Promise<void>;
  unpickedCount: number;
}) {
  const supabase = supabaseBrowser();
  const isManager = (user.role === "manager" || user.role === "admin");
  const isWarehouse = user.role === "warehouse";
  const isSalesman = user.role === "salesman";
  // Undoing an approval puts stock back and un-bills an invoice, so it asks
  // first — the same two-step the reject button uses.
  const [confirmUnapprove, setConfirmUnapprove] = useState(false);
  const approvals = useApprovalSettings();

  // One approval call for every Approve button below. The order is billed
  // for what was packed. When the shelf count is lower than that, the server
  // writes nothing and names the short lines; approving anyway takes the
  // shelf to zero (owner, 2026-09-27).
  async function approve() {
    // Once picking has begun, an unpicked line is one the warehouse did not
    // find or did not get to. It is billed at what was ordered unless the
    // manager removes it, so the manager is asked first (owner, 2026-09-27).
    // Approving before picking ("skip picking") is the choice not to pick,
    // so it does not ask.
    if (["picking", "packed"].includes(order.status) && unpickedCount > 0) {
      if (!confirm(t("orders.approveUnpickedConfirm", { n: unpickedCount }))) return;
    }
    const post = (allowShort: boolean) =>
      fetch("/api/orders/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: order.id, allowShort }),
      });
    let res = await post(false);
    let data = await res.json();
    if (res.status === 409 && Array.isArray(data.short)) {
      const short = data.short as { sku: string; need: number; have: number }[];
      const lines = short.map((s) => t("orders.shortLine", { sku: s.sku, need: s.need, have: s.have })).join("\n");
      if (!confirm(t("orders.approveShortConfirm", { lines }))) return;
      res = await post(true);
      data = await res.json();
    }
    if (!res.ok) throw new Error(data.error ?? t("orders.approvalFailed"));
  }

  // Takes an approved order back to packed: the stock goes back on the shelf
  // and the billed figures are cleared. The invoice number stays with the
  // order, so approving it again does not consume a second one.
  async function unapprove() {
    const res = await fetch("/api/orders/unapprove", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t("orders.undoApprovalFailed"));
    setConfirmUnapprove(false);
    const parts = [t("orders.backToPacked")];
    if (data.stockRestored) parts.push(t("orders.backInStock", { n: data.stockRestored }));
    if (data.invoiceNumber)
      parts.push(t("orders.invoiceKept", { invoiceNumber: data.invoiceNumber }));
    toast.info(parts.join(" "));
  }

  // A packed order back into picking so it can be reworked (the phone's
  // "reopen for repack"). Nothing has been billed or deducted yet at packed.
  async function reopen() {
    const res = await fetch("/api/orders/reopen", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: order.id }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? t("orders.reopenFailed"));
  }

  if (order.status === "draft" && isSalesman) {
    return (
      <Button tier="primary" disabled={busy} onClick={() => run(() => sendDraft(supabase, order.id, user.id))}>
        {t("orders.sendOrder")}
      </Button>
    );
  }

  if (order.status === "pending" && isManager) {
    if (confirmReject) {
      return (
        <>
          <Button tier="plain" onClick={() => setConfirmReject(false)}>{t("orders.neverMind")}</Button>
          <Button
            tier="danger"
            disabled={busy}
            onClick={() => run(() => rejectOrder(supabase, order.id, user.id))}
          >
            {t("orders.confirmReject")}
          </Button>
        </>
      );
    }
    return (
      <>
        <Button tier="plain" disabled={busy} onClick={() => setConfirmReject(true)} className="flex items-center gap-1.5">
          <X size={15} /> {t("orders.reject")}
        </Button>
        <Button
          tier="primary"
          disabled={busy}
          onClick={() => run(() => acceptOrder(supabase, order.id, user.id))}
          className="flex items-center gap-1.5"
        >
          <Check size={15} /> {t("orders.accept")}
        </Button>
      </>
    );
  }

  if (order.status === "rejected" && (isSalesman || isManager)) {
    return (
      <Button tier="primary" disabled={busy} onClick={() => run(() => resubmitOrder(supabase, order.id, user.id))}>
        {t("orders.resubmit")}
      </Button>
    );
  }

  // Manager gets every action available at this status combined into one
  // toolbar — the natural next step (pick/pack) Warehouse also has, plus
  // Manager's own cancel/skip-ahead-and-approve options (§Next Updates:
  // "complete flexibility over orders... pick/pack/deliver/accept/reject/
  // approve at any given state or time").
  if (order.status === "waiting" && isManager) {
    return (
      <>
        <Button
          tier="plain"
          disabled={busy}
          onClick={() => {
            if (confirm(t("orders.cancelThisOrderConfirm"))) run(() => cancelOrder(supabase, order.id, user.id));
          }}
          className="flex items-center gap-1.5 text-[--status-danger]"
        >
          <Ban size={15} /> {t("common.cancel")}
        </Button>
        <Button tier="tinted" disabled={busy} onClick={() => run(() => startPicking(supabase, order.id, user.id))} className="flex items-center gap-1.5">
          <Package size={15} /> {t("orders.startPicking")}
        </Button>
        <Button
          tier="primary"
          disabled={busy}
          onClick={() =>
            run(approve)
          }
          className="flex items-center gap-1.5"
        >
          <Check size={15} /> {t("orders.approveNowSkipPicking")}
        </Button>
      </>
    );
  }

  if (order.status === "waiting" && isWarehouse) {
    return (
      <Button tier="primary" disabled={busy} onClick={() => run(() => startPicking(supabase, order.id, user.id))} className="flex items-center gap-1.5">
        <Package size={15} /> {t("orders.startPicking")}
      </Button>
    );
  }

  if (order.status === "picking" && isManager) {
    return (
      <>
        <Button
          tier="plain"
          disabled={busy}
          onClick={() => {
            if (confirm(t("orders.cancelThisOrderConfirm"))) run(() => cancelOrder(supabase, order.id, user.id));
          }}
          className="flex items-center gap-1.5 text-[--status-danger]"
        >
          <Ban size={15} /> {t("common.cancel")}
        </Button>
        <Button tier="tinted" disabled={busy} onClick={() => run(() => markPacked(supabase, order.id, user.id, user.full_name))} className="flex items-center gap-1.5">
          <Check size={15} /> {t("orders.markPacked")}
        </Button>
        <Button
          tier="primary"
          disabled={busy}
          onClick={() =>
            run(approve)
          }
          className="flex items-center gap-1.5"
        >
          <Check size={15} /> {t("orders.approveNowSkipPicking")}
        </Button>
      </>
    );
  }

  if (order.status === "picking" && isWarehouse) {
    return (
      <Button tier="primary" disabled={busy} onClick={() => run(() => markPacked(supabase, order.id, user.id, user.full_name))} className="flex items-center gap-1.5">
        <Check size={15} /> {t("orders.markPacked")}
      </Button>
    );
  }

  // Packed is the warehouse's own handover point, so the warehouse can take
  // it back — a box found wrong is found by the person who packed it.
  if (order.status === "packed" && (isWarehouse || isManager)) {
    return (
      <>
        <Button
          tier="plain"
          disabled={busy}
          onClick={() => run(reopen)}
          className="flex items-center gap-1.5"
        >
          <RotateCcw size={15} /> {t("orders.reopenForRepacking")}
        </Button>
        {isManager && (
          <Button
            tier="primary"
            disabled={busy}
            onClick={() =>
              run(approve)
            }
          >
            {t("orders.approve")}
          </Button>
        )}
      </>
    );
  }

  // "accepted" has no Warehouse-visible action yet (picking hasn't been
  // sent to a waiting queue) — Manager can still cancel or jump straight to
  // approval from here.
  if (order.status === "accepted" && isManager) {
    return (
      <>
        <Button
          tier="plain"
          disabled={busy}
          onClick={() => {
            if (confirm(t("orders.cancelThisOrderConfirm"))) run(() => cancelOrder(supabase, order.id, user.id));
          }}
          className="flex items-center gap-1.5 text-[--status-danger]"
        >
          <Ban size={15} /> {t("orders.cancelOrder")}
        </Button>
        <Button
          tier="tinted"
          disabled={busy}
          onClick={() =>
            run(approve)
          }
          className="flex items-center gap-1.5"
        >
          <Check size={15} /> {t("orders.approveNowSkipPicking")}
        </Button>
      </>
    );
  }

  if (order.status === "approved" && (isWarehouse || isManager)) {
    if (confirmUnapprove) {
      return (
        <>
          <Button tier="plain" onClick={() => setConfirmUnapprove(false)}>{t("orders.neverMind")}</Button>
          <Button tier="danger" disabled={busy} onClick={() => run(unapprove)}>
            {t("orders.confirmUndoApproval")}
          </Button>
        </>
      );
    }
    return (
      <>
        {isManager && (
          <Button
            tier="plain"
            disabled={busy}
            onClick={() => setConfirmUnapprove(true)}
            className="flex items-center gap-1.5 text-[--status-danger]"
            title={t("orders.undoApprovalHint")}
          >
            <Undo2 size={15} /> {t("orders.undoApproval")}
          </Button>
        )}
        {isWarehouse && (
          <Button
            tier="plain"
            disabled={busy}
            onClick={() =>
              run(async () => {
                // Where the admin has switched this request off, the warehouse
                // reopens the order itself. Otherwise it goes to the managers,
                // who are told by requestEdit.
                if (approvals.orderEdits) await requestEdit(supabase, order.id, user.id);
                else await reopenOrderWithoutApproval(supabase, order.id);
              })
            }
            className="flex items-center gap-1.5"
          >
            <FileEdit size={15} /> {approvals.orderEdits ? t("orders.requestEdit") : t("orders.reopenForEdit")}
          </Button>
        )}
      </>
    );
  }

  // The salesman asks for an edit to their own approved order, as on the
  // phone (owner, 2026-10-12). Always a request, whatever the admin's switch
  // says: reopening puts stock back and clears an invoice's totals, and the
  // switch hands that to the warehouse, not to a salesman (2026-09-19).
  if (order.status === "approved" && isSalesman && order.salesman_id === user.id) {
    return (
      <Button
        tier="plain"
        disabled={busy}
        onClick={() => run(() => requestEdit(supabase, order.id, user.id))}
        className="flex items-center gap-1.5"
      >
        <FileEdit size={15} /> {t("orders.requestEdit")}
      </Button>
    );
  }

  if (order.status === "edit_requested" && isManager) {
    return (
      <>
        <Button
          tier="plain"
          disabled={busy}
          onClick={() => run(() => denyEditRequest(supabase, order.id, user.id))}
        >
          {t("orders.deny")}
        </Button>
        <Button
          tier="primary"
          disabled={busy}
          onClick={() =>
            run(async () => {
              const res = await fetch("/api/orders/grant-edit", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ orderId: order.id }),
              });
              const data = await res.json();
              if (!res.ok) throw new Error(data.error ?? t("orders.failed"));
            })
          }
        >
          {t("orders.grantEdit")}
        </Button>
      </>
    );
  }

  return null;
}
