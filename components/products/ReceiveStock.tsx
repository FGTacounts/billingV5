"use client";

import { useState } from "react";
import { t } from "@/lib/i18n";
import { toast } from "@/lib/toast";
import { formatAed } from "@/lib/money";
import Button from "@/components/ui/Button";
import { Label, TextInput } from "@/components/ui/Field";

// Receive stock (RUN-ME-56). New stock arriving at a cost: the shelf goes up
// and the cost becomes the weighted average of what was there and what came
// in (owner, 2026-12-18: "make it automatic average"). Written the moment it
// is confirmed, like stock in other countries; the editor then takes the new
// stock and cost so Save does not write the old ones back.

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** The same sum the database does, to show before it is confirmed. */
export function averageCost(onShelf: number | null, cost: number | null, qty: number, unitCost: number): number {
  const have = Math.max(onShelf ?? 0, 0);
  if (have === 0 || cost == null || cost <= 0) return Math.round(unitCost * 100) / 100;
  return Math.round(((have * cost + qty * unitCost) / (have + qty)) * 100) / 100;
}

export default function ReceiveStock({
  productId,
  stockOnHand,
  cost,
  onReceived,
}: {
  productId: string;
  /** The stock and cost saved on the product now. */
  stockOnHand: number | null;
  cost: number | null;
  onReceived: (stockOnHand: number, cost: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qty, setQty] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [date, setDate] = useState(today);
  // What the database holds: the props as saved, then each receipt's answer.
  const [saved, setSaved] = useState({ stock: stockOnHand, cost });

  const q = /^\d+$/.test(qty.trim()) ? Number(qty.trim()) : NaN;
  const c = Number(unitCost.trim());
  const ready = Number.isInteger(q) && q >= 1 && unitCost.trim() !== "" && Number.isFinite(c) && c > 0;

  async function save() {
    if (!Number.isInteger(q) || q < 1) return toast.error(t("receiveStock.qtyInvalid"));
    if (!(Number.isFinite(c) && c > 0)) return toast.error(t("receiveStock.costInvalid"));
    setBusy(true);
    try {
      const res = await fetch("/api/products/receive", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, qty: q, unitCost: c, grnDate: date }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; stockOnHand?: number; cost?: number };
      if (!res.ok || data.stockOnHand == null || data.cost == null) {
        throw new Error(data.error ?? t("receiveStock.failed"));
      }
      setSaved({ stock: data.stockOnHand, cost: data.cost });
      onReceived(data.stockOnHand, data.cost);
      toast.success(t("receiveStock.done", { qty: q, stock: data.stockOnHand, cost: formatAed(data.cost) }));
      setOpen(false);
      setQty("");
      setUnitCost("");
      setDate(today());
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("receiveStock.failed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Label>{t("receiveStock.title")}</Label>
      <p className="text-caption text-secondary mb-2">{t("receiveStock.hint")}</p>
      {!open ? (
        <Button tier="tinted" type="button" className="min-h-11" onClick={() => setOpen(true)}>
          {t("receiveStock.open")}
        </Button>
      ) : (
        <div className="rounded-card border border-hairline bg-canvas p-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>{t("receiveStock.qty")}</Label>
              <TextInput
                inputMode="numeric"
                className="tabular-nums"
                value={qty}
                aria-label={t("receiveStock.qty")}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>
            <div>
              <Label>{t("receiveStock.unitCost")}</Label>
              <TextInput
                inputMode="decimal"
                className="tabular-nums"
                value={unitCost}
                aria-label={t("receiveStock.unitCost")}
                onChange={(e) => setUnitCost(e.target.value)}
              />
            </div>
          </div>
          <Label>{t("receiveStock.date")}</Label>
          <TextInput
            type="date"
            value={date}
            aria-label={t("receiveStock.date")}
            onChange={(e) => setDate(e.target.value)}
          />
          {ready && (
            <p className="text-caption text-secondary tabular-nums mt-2" aria-live="polite">
              {t("receiveStock.preview", {
                qty: Math.max(saved.stock ?? 0, 0) + q,
                cost: formatAed(averageCost(saved.stock, saved.cost, q, c)),
              })}
            </p>
          )}
          <div className="flex items-center justify-end gap-2 mt-3">
            <Button tier="plain" type="button" className="min-h-11" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button tier="primary" type="button" className="min-h-11" disabled={busy || !ready} onClick={save}>
              {t("receiveStock.confirm")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
