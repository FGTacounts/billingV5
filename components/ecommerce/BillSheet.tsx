"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { Label, TextInput } from "@/components/ui/Field";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import { dubaiToday, type ShortShelf } from "@/lib/ecommerce";
import { billProducts, wasAsked, type Page } from "@/lib/queries/ecommerce";
import { fetchProducts } from "@/lib/queries/products";
import { supabaseBrowser } from "@/lib/supabase/client";
import type { Product } from "@/lib/types/db";
import { toast } from "@/lib/toast";

type Found = Pick<Product, "id" | "sku" | "name" | "stock_on_hand">;
interface Row {
  key: number;
  product: Found;
  qty: string;
  order: string;
}

const SEARCH_WAIT_MS = 200;

// Products billed: they leave the shelf now, and wait here for their amount.
export default function BillSheet({
  open,
  onClose,
  page,
  name,
  onBilled,
}: {
  open: boolean;
  onClose: () => void;
  page: Page;
  name: string;
  onBilled: (month: string) => void;
}) {
  const [date, setDate] = useState(dubaiToday());
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<Found[] | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [short, setShort] = useState<ShortShelf[] | null>(null);
  const [busy, setBusy] = useState(false);
  const nextKey = useRef(1);
  const searchBox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = search.trim();
    setFound(null);
    if (!q) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const products = await fetchProducts(supabaseBrowser(), { search: q, limit: 8 });
        if (live) setFound(products);
      } catch (e) {
        if (live) toast.error(friendlyError(e, t("ecommerce.failed")));
      }
    }, SEARCH_WAIT_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [search]);

  // A second order for the same product is a line of its own.
  function add(product: Found) {
    setRows((r) => [...r, { key: nextKey.current++, product, qty: "1", order: "" }]);
    setSearch("");
    setShort(null);
    searchBox.current?.focus();
  }
  function change(key: number, values: Partial<Row>) {
    setRows((r) => r.map((x) => (x.key === key ? { ...x, ...values } : x)));
    setShort(null);
  }

  const quantities = rows.map((r) => Number(r.qty));
  const pieces = quantities.reduce((n, q) => n + (Number.isInteger(q) && q > 0 ? q : 0), 0);

  async function bill(allowShort: boolean) {
    if (rows.length === 0) return void toast.error(t("ecommerce.nothingToBill"));
    if (quantities.some((q) => !Number.isInteger(q) || q < 1)) return void toast.error(t("ecommerce.qtyInvalid"));
    if (!date || date > dubaiToday()) return void toast.error(t("ecommerce.dateInvalid"));
    setBusy(true);
    try {
      const r = await billProducts(
        page,
        rows.map((x) => ({
          product_id: x.product.id,
          qty: Number(x.qty),
          billed_on: date,
          order_ref: x.order.trim() || null,
        })),
        allowShort
      );
      if (wasAsked(r)) {
        if ("short" in r) setShort(r.short);
        return;
      }
      toast.success(t("ecommerce.billed", { count: pieces, page: name }));
      setRows([]);
      setShort(null);
      onClose();
      onBilled(date.slice(0, 7));
    } catch (e) {
      toast.error(friendlyError(e, t("ecommerce.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={t("ecommerce.billTitle", { page: name })}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            tier="primary"
            className="mp-cta tabular-nums"
            onClick={() => bill(short !== null)}
            disabled={busy || rows.length === 0}
          >
            {busy ? t("ecommerce.billing") : short ? t("ecommerce.billAnyway") : t("ecommerce.billAction", { count: pieces })}
          </Button>
        </>
      }
    >
      <p className="text-subhead text-secondary">{t("ecommerce.billHint")}</p>
      <div className="grid sm:grid-cols-[180px_minmax(0,1fr)] gap-x-4">
        <div>
          <Label>{t("ecommerce.billDate")}</Label>
          <TextInput
            type="date"
            value={date}
            max={dubaiToday()}
            aria-label={t("ecommerce.billDate")}
            onChange={(e) => setDate(e.target.value)}
            className="tabular-nums"
          />
        </div>
        <div>
          <Label>{t("ecommerce.findProduct")}</Label>
          <div className="relative">
            <Search size={16} aria-hidden className="absolute start-3.5 top-1/2 -translate-y-1/2 text-secondary" />
            <input
              ref={searchBox}
              autoFocus
              value={search}
              placeholder={t("ecommerce.findPlaceholder")}
              aria-label={t("ecommerce.findProduct")}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && found?.length) add(found[0]);
              }}
              className="w-full ps-10 pe-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition"
            />
          </div>
        </div>
      </div>

      {found && (
        <ul className="mt-2 rounded-inner border border-hairline bg-surface overflow-hidden">
          {found.length === 0 && <li className="px-4 py-3 text-subhead text-secondary">{t("ecommerce.noProduct")}</li>}
          {found.map((p) => (
            <li key={p.id} className="border-b border-hairline last:border-b-0">
              <button
                onClick={() => add(p)}
                className="w-full min-h-[44px] px-4 py-2 flex items-center justify-between gap-3 text-start hover:bg-accent/12 hover:!opacity-100"
              >
                <span className="min-w-0">
                  <span className="block text-subhead font-semibold truncate">{p.sku}</span>
                  <span className="block text-caption text-secondary truncate">{p.name}</span>
                </span>
                <Stock product={p} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {rows.length > 0 && (
        <ul className="mt-4 rounded-inner border border-hairline bg-surface overflow-hidden">
          {rows.map((r) => (
            <li
              key={r.key}
              className="grid grid-cols-[minmax(0,1fr)_88px_44px] sm:grid-cols-[minmax(0,1fr)_200px_88px_44px] gap-2 items-center px-4 py-2.5 border-b border-hairline last:border-b-0"
            >
              <div className="min-w-0 col-span-3 sm:col-span-1">
                <div className="flex items-center gap-2">
                  <span className="text-subhead font-semibold truncate">{r.product.sku}</span>
                  <Stock product={r.product} />
                </div>
                <div className="text-caption text-secondary truncate">{r.product.name}</div>
              </div>
              <TextInput
                value={r.order}
                placeholder={t("ecommerce.orderPlaceholder")}
                aria-label={t("ecommerce.orderFor", { sku: r.product.sku })}
                onChange={(e) => change(r.key, { order: e.target.value })}
              />
              <TextInput
                inputMode="numeric"
                value={r.qty}
                aria-label={t("ecommerce.qtyFor", { sku: r.product.sku })}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => change(r.key, { qty: e.target.value })}
                className="text-end tabular-nums"
              />
              <button
                onClick={() => {
                  setRows((all) => all.filter((x) => x.key !== r.key));
                  setShort(null);
                }}
                aria-label={t("ecommerce.removeRow", { sku: r.product.sku })}
                className="w-11 h-11 grid place-items-center rounded-chip text-secondary hover:text-primary"
              >
                <X size={17} />
              </button>
            </li>
          ))}
        </ul>
      )}

      {short && <ShortNotice short={short} />}
    </Sheet>
  );
}

function Stock({ product }: { product: Found }) {
  return (
    <span className="text-caption text-secondary tabular-nums whitespace-nowrap shrink-0">
      {product.stock_on_hand == null
        ? t("ecommerce.notCounted")
        : t("ecommerce.inStock", { count: product.stock_on_hand })}
    </span>
  );
}

export function ShortNotice({ short }: { short: ShortShelf[] }) {
  return (
    <div role="alert" className="mt-4 p-4 rounded-inner border border-danger/40 bg-danger/8">
      <div className="text-subhead font-semibold">{t("ecommerce.shortTitle")}</div>
      <ul className="mt-1">
        {short.map((s) => (
          <li key={s.sku} className="text-subhead tabular-nums">
            {t("ecommerce.shortLine", { sku: s.sku, need: s.need, have: s.have })}
          </li>
        ))}
      </ul>
      <p className="text-caption text-secondary mt-1.5">{t("ecommerce.shortHint")}</p>
    </div>
  );
}
