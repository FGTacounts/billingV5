"use client";

import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { t } from "@/lib/i18n";
import type { GrnStock } from "@/lib/grn";

/** 2026-12-05 → 5 Dec 2026. The day itself, whatever this clock's zone. */
function dayText(isoDate: string): string {
  return new Date(`${isoDate}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

// How many sold-out GRNs stay on the list under the ones still in stock.
const SOLD_OUT_SHOWN = 3;

// Which GRNs the stock on the shelf came from, oldest (sold first) at the
// top, and the sum behind Stock arrival days (lib/grn.ts). Owner, 2026-12-25:
// "Both the dates should be shown and fixed to the equations".
export function GrnTable({ grn }: { grn: GrnStock }) {
  const inStock = grn.batches.filter((b) => b.left > 0);
  const soldOut = grn.batches.filter((b) => b.left === 0).slice(-SOLD_OUT_SHOWN);
  const rows = [...soldOut, ...inStock];
  if (rows.length === 0) return null;
  const dated = inStock.filter((b) => b.days != null);
  const pieces = dated.reduce((sum, b) => sum + b.left, 0);

  return (
    <div className="mt-3">
      <p className="text-caption font-semibold text-secondary">{t("grn.title")}</p>
      <p className="text-caption text-secondary mb-1.5">{t("grn.hint")}</p>
      <div className="rounded-card border border-hairline bg-canvas overflow-hidden">
        <table className="w-full text-subhead tabular-nums">
          <thead>
            <tr className="text-caption text-secondary border-b border-hairline">
              <th scope="col" className="text-start font-semibold px-3.5 py-2">{t("grn.date")}</th>
              <th scope="col" className="text-end font-semibold px-2 py-2">{t("grn.received")}</th>
              <th scope="col" className="text-end font-semibold px-2 py-2">{t("grn.left")}</th>
              <th scope="col" className="text-end font-semibold px-3.5 py-2">{t("grn.days")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((b, i) => (
              <tr key={i} className={`border-b border-hairline last:border-0${b.left === 0 ? " text-secondary" : ""}`}>
                <td className="px-3.5 py-2">{b.date ? dayText(b.date) : t("grn.noDate")}</td>
                <td className="text-end px-2 py-2">{b.received ?? t("products.noValue")}</td>
                <td className="text-end px-2 py-2">{b.left === 0 ? t("grn.soldOut") : b.left}</td>
                <td className="text-end px-3.5 py-2">{b.days ?? t("products.noValue")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {grn.averageDays != null && dated.length > 1 && (
        <p className="text-caption text-secondary tabular-nums mt-1.5">
          {t("grn.formula", {
            sum: dated.map((b) => t("grn.formulaPart", { left: b.left, days: b.days as number })).join(" + "),
            pieces,
            days: grn.averageDays,
          })}
        </p>
      )}
    </div>
  );
}

// Closed by default, opened by a tap (owner, 2026-12-25: "EXTRA (CLOSED BY
// DEFAULT, EXPANDABLE)").
export function ExtraSection({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mt-5 pt-2 border-t border-hairline">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
        className="w-full min-h-11 flex items-center justify-between gap-3 text-start"
      >
        <span className="text-headline font-bold">{t("products.extra")}</span>
        <ChevronDown
          size={18}
          aria-hidden
          className={`text-secondary transition-transform duration-200 motion-reduce:transition-none${open ? " rotate-180" : ""}`}
        />
      </button>
      {/* Hidden, not removed: what was typed stays while it is closed. */}
      <div id={id} hidden={!open}>
        {children}
      </div>
    </div>
  );
}
