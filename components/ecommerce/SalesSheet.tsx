"use client";

import { useEffect, useMemo, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { SkeletonList } from "@/components/ui/Empty";
import { Label, TextInput } from "@/components/ui/Field";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import { billed, formatAed, toAed, toFils } from "@/lib/money";
import { dubaiToday, invoiceDateFor, type EcommerceLine } from "@/lib/ecommerce";
import { addSales, fetchSalesSetup, type Page, type SalesSetup } from "@/lib/queries/ecommerce";
import { monthName, shortDate } from "@/lib/ecommerce-names";
import { toast } from "@/lib/toast";

const CUSTOMERS_SHOWN = 6;

// The month's amounts become one invoice, whenever the manager says so.
export default function SalesSheet({
  page,
  name,
  month,
  lines,
  onClose,
  onAdded,
}: {
  page: Page;
  name: string;
  month: string;
  lines: EcommerceLine[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [setup, setSetup] = useState<SalesSetup | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [salesmanId, setSalesmanId] = useState("");
  const [date, setDate] = useState(() => invoiceDateFor(month, dubaiToday()));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (lines.length === 0) return;
    let live = true;
    fetchSalesSetup(page.marketplace).then(
      (s) => {
        if (!live) return;
        setSetup(s);
        setCustomerId(s.customer_id);
        setSalesmanId(s.salesman_id);
      },
      (e) => live && setFailed(friendlyError(e, t("ecommerce.failed")))
    );
    return () => {
      live = false;
    };
    // Asked once, when the sheet opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chosen = lines.filter((l) => !left.has(l.id));
  const customer = setup?.customers.find((c) => c.id === customerId);
  const subtotal = toAed(chosen.reduce((n, l) => n + toFils(l.received ?? 0), 0));
  const sums = billed(subtotal, customer?.vat_rate ?? 0);

  const matches = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    return (setup?.customers ?? [])
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.code ?? "").toLowerCase().includes(q))
      .slice(0, CUSTOMERS_SHOWN);
  }, [setup, customerSearch]);

  function toggle(id: string) {
    setLeft((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  async function make() {
    if (!customerId) return void toast.error(t("ecommerce.pickCustomer"));
    if (!date || date > dubaiToday()) return void toast.error(t("ecommerce.dateInvalid"));
    setBusy(true);
    try {
      const r = await addSales(page, {
        month,
        lines: chosen.map((l) => l.id),
        customer_id: customerId,
        salesman_id: salesmanId,
        date,
      });
      toast.success(t("ecommerce.salesAdded", { invoice: r.invoice_number, total: formatAed(r.total) }));
      onAdded();
    } catch (e) {
      toast.error(friendlyError(e, t("ecommerce.failed")));
      setBusy(false);
    }
  }

  const title = t("ecommerce.salesTitle", { page: name, month: monthName(month) });
  if (lines.length === 0) {
    return (
      <Sheet open onClose={onClose} title={title} footer={<Button onClick={onClose}>{t("common.close")}</Button>}>
        <p className="text-subhead text-secondary">{t("ecommerce.salesNone")}</p>
      </Sheet>
    );
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            tier="primary"
            className="mp-cta"
            onClick={make}
            disabled={busy || !setup || !customerId || !salesmanId || chosen.length === 0}
          >
            {busy ? t("ecommerce.making") : t("ecommerce.makeInvoice")}
          </Button>
        </>
      }
    >
      <p className="text-subhead text-secondary">{t("ecommerce.salesHint")}</p>
      {failed ? (
        <p role="alert" className="text-subhead mt-4">
          {failed}
        </p>
      ) : !setup ? (
        <SkeletonList rows={4} />
      ) : (
        <>
          <div className="grid sm:grid-cols-3 gap-x-4">
            <div className="min-w-0">
              <Label>{t("ecommerce.customer")}</Label>
              {customer ? (
                <div className="flex items-center justify-between gap-2 min-h-[42px] ps-3.5 pe-1 rounded-card border border-hairline bg-canvas">
                  <span className="text-subhead font-semibold truncate">{customer.name}</span>
                  <Button tier="plain" className="!px-3 !py-1.5" onClick={() => setCustomerId(null)}>
                    {t("ecommerce.changeCustomer")}
                  </Button>
                </div>
              ) : (
                <TextInput
                  value={customerSearch}
                  placeholder={t("ecommerce.findCustomer")}
                  aria-label={t("ecommerce.findCustomer")}
                  onChange={(e) => setCustomerSearch(e.target.value)}
                />
              )}
            </div>
            <div>
              <Label>{t("ecommerce.salesperson")}</Label>
              <select
                value={salesmanId}
                aria-label={t("ecommerce.salesperson")}
                onChange={(e) => setSalesmanId(e.target.value)}
                className="w-full px-3.5 min-h-[42px] rounded-card border border-hairline bg-canvas text-subhead"
              >
                {setup.sellers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label>{t("ecommerce.invoiceDate")}</Label>
              <TextInput
                type="date"
                value={date}
                max={dubaiToday()}
                aria-label={t("ecommerce.invoiceDate")}
                onChange={(e) => setDate(e.target.value)}
                className="tabular-nums"
              />
            </div>
          </div>

          {!customer && (
            <ul className="mt-2 rounded-inner border border-hairline bg-surface overflow-hidden">
              {matches.length === 0 && (
                <li className="px-4 py-3 text-subhead text-secondary">{t("ecommerce.noCustomer")}</li>
              )}
              {matches.map((c) => (
                <li key={c.id} className="border-b border-hairline last:border-b-0">
                  <button
                    onClick={() => setCustomerId(c.id)}
                    className="w-full min-h-[44px] px-4 flex items-center justify-between gap-3 text-start hover:bg-accent/12 hover:!opacity-100"
                  >
                    <span className="text-subhead truncate">{c.name}</span>
                    <span className="text-caption text-secondary tabular-nums">{c.code}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-4 rounded-inner border border-hairline bg-surface overflow-hidden">
            <label className="flex items-center gap-3 px-4 min-h-[44px] border-b border-hairline text-caption font-semibold text-secondary">
              <input
                type="checkbox"
                className="w-4 h-4 accent-[--accent]"
                checked={chosen.length === lines.length}
                ref={(el) => {
                  if (el) el.indeterminate = chosen.length > 0 && chosen.length < lines.length;
                }}
                onChange={() => setLeft(chosen.length === lines.length ? new Set(lines.map((l) => l.id)) : new Set())}
              />
              {t("ecommerce.selectAll", { count: lines.length })}
            </label>
            <ul className="max-h-[320px] overflow-y-auto">
              {lines.map((l) => (
                <li key={l.id} className="border-b border-hairline last:border-b-0">
                  <label className="flex items-center gap-3 px-4 py-2 min-h-[44px]">
                    <input
                      type="checkbox"
                      className="w-4 h-4 shrink-0 accent-[--accent]"
                      checked={!left.has(l.id)}
                      onChange={() => toggle(l.id)}
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block text-subhead font-semibold truncate">{l.sku}</span>
                      <span className="block text-caption text-secondary tabular-nums truncate">
                        {[
                          shortDate(l.billed_on),
                          l.sold_qty == null
                            ? t("ecommerce.allSold", { qty: l.qty })
                            : t("ecommerce.partSold", { sold: l.sold_qty, qty: l.qty }),
                          l.order_ref,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="text-subhead tabular-nums">{formatAed(l.received ?? 0)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>

          <dl className="mt-4 ms-auto max-w-[320px] grid grid-cols-2 gap-y-1 text-subhead tabular-nums">
            <dt className="text-secondary">{t("ecommerce.received")}</dt>
            <dd className="text-end">{formatAed(sums.subtotal)}</dd>
            {customer && (
              <>
                <dt className="text-secondary">
                  {t("ecommerce.vat", { percent: Math.round(customer.vat_rate * 10000) / 100 })}
                </dt>
                <dd className="text-end">{formatAed(sums.vatAmount)}</dd>
                <dt className="font-semibold">{t("ecommerce.invoiceTotal")}</dt>
                <dd className="text-end font-semibold">{formatAed(sums.total)}</dd>
              </>
            )}
          </dl>
        </>
      )}
    </Sheet>
  );
}
