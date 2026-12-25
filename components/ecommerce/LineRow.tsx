"use client";

import { memo, useEffect, useState } from "react";
import { Undo2 } from "lucide-react";
import { Pill } from "@/components/ui/Badge";
import { t } from "@/lib/i18n";
import { formatAed } from "@/lib/money";
import { parseSheetNumber } from "@/lib/sheetValues";
import { lineState, type EcommerceLine } from "@/lib/ecommerce";
import { shortDate } from "@/lib/ecommerce-names";
import { toast } from "@/lib/toast";

// One product billed. On a wide screen a table row; on a phone two rows, the
// product and then its figures.
const COLUMNS =
  "xl:grid-cols-[84px_minmax(0,1fr)_minmax(0,190px)_52px_84px_132px_132px_44px] xl:gap-x-4 xl:items-center";

export function LineHeadings() {
  const heads = [
    ["ecommerce.colDate", ""],
    ["ecommerce.colArticle", ""],
    ["ecommerce.colOrder", ""],
    ["ecommerce.colQty", "text-end"],
    ["ecommerce.colSold", "text-end"],
    ["ecommerce.colReceived", "text-end"],
    ["ecommerce.colStatus", ""],
  ] as const;
  return (
    <div aria-hidden className={`hidden xl:grid px-4 py-2.5 border-b border-hairline ${COLUMNS}`}>
      {heads.map(([key, align]) => (
        <span key={key} className={`text-caption font-semibold text-secondary ${align}`}>
          {t(key)}
        </span>
      ))}
    </div>
  );
}

const INPUT =
  "w-full min-h-[44px] xl:min-h-[36px] px-3 rounded-chip border border-hairline bg-canvas text-subhead text-end tabular-nums outline-none focus:border-accent focus:ring-2 focus:ring-accent/20 transition";

function LineRow({
  line,
  onSave,
  onPutBack,
}: {
  line: EcommerceLine;
  onSave: (line: EcommerceLine, received: number | null, sold: number | null) => void;
  onPutBack: (line: EcommerceLine) => void;
}) {
  const state = lineState(line);
  const open = state === "waiting" || state === "ready";
  const soldNow = String(line.sold_qty ?? line.qty);
  const receivedNow = line.received == null ? "" : line.received.toFixed(2);
  const [sold, setSold] = useState(soldNow);
  const [received, setReceived] = useState(receivedNow);
  useEffect(() => setSold(soldNow), [soldNow]);
  useEffect(() => setReceived(receivedNow), [receivedNow]);

  function commit() {
    let amount: number | null = null;
    if (received.trim()) {
      const n = parseSheetNumber(received);
      if (n === null || n < 0) {
        toast.error(t("ecommerce.receivedInvalid"));
        return setReceived(receivedNow);
      }
      amount = Math.round(n * 100) / 100;
    }
    const pieces = sold.trim() ? parseSheetNumber(sold) : line.qty;
    if (pieces === null || !Number.isInteger(pieces) || pieces < 1 || pieces > line.qty) {
      toast.error(t("ecommerce.soldInvalid", { max: line.qty }));
      return setSold(soldNow);
    }
    const some = pieces === line.qty ? null : pieces;
    setReceived(amount == null ? "" : amount.toFixed(2));
    setSold(String(pieces));
    if (amount !== line.received || some !== line.sold_qty) onSave(line, amount, some);
  }

  const field = {
    onBlur: commit,
    onFocus: (e: React.FocusEvent<HTMLInputElement>) => e.currentTarget.select(),
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") e.currentTarget.blur();
    },
  };

  return (
    <li
      className={`grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] gap-x-3 gap-y-2 items-end px-4 py-3 xl:py-2 border-b border-hairline last:border-b-0 ${COLUMNS}`}
    >
      <span className="hidden xl:block text-caption text-secondary tabular-nums">{shortDate(line.billed_on)}</span>
      <div className="col-span-3 xl:col-span-1 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <span className="text-subhead font-semibold truncate">{line.sku}</span>
          <span className="xl:hidden shrink-0">
            <Status line={line} />
          </span>
        </div>
        <div className="text-caption text-secondary truncate">{line.description}</div>
        <div className="xl:hidden text-caption text-secondary tabular-nums">
          {[shortDate(line.billed_on), t("ecommerce.pieces", { count: line.qty }), line.order_ref]
            .filter(Boolean)
            .join(" · ")}
        </div>
        {line.note && <div className="text-caption text-secondary truncate">{line.note}</div>}
      </div>
      <span className="hidden xl:block text-caption text-secondary tabular-nums truncate" title={line.order_ref ?? undefined}>
        {line.order_ref ?? t("common.notSet")}
      </span>
      <span className="hidden xl:block text-subhead tabular-nums text-end">{line.qty}</span>
      <label className="block xl:text-end">
        <span className="xl:hidden block text-caption text-secondary mb-1">{t("ecommerce.colSold")}</span>
        {open ? (
          <input
            {...field}
            inputMode="numeric"
            value={sold}
            onChange={(e) => setSold(e.target.value)}
            aria-label={t("ecommerce.soldFor", { sku: line.sku, line: line.line_no })}
            className={INPUT}
          />
        ) : (
          <span className="text-subhead tabular-nums">{line.qty}</span>
        )}
      </label>
      <label className="block xl:text-end">
        <span className="xl:hidden block text-caption text-secondary mb-1">{t("ecommerce.colReceived")}</span>
        {open ? (
          <input
            {...field}
            inputMode="decimal"
            value={received}
            placeholder={t("common.notSet")}
            onChange={(e) => setReceived(e.target.value)}
            aria-label={t("ecommerce.receivedFor", { sku: line.sku, line: line.line_no })}
            className={INPUT}
          />
        ) : (
          <span className="text-subhead font-semibold tabular-nums">{formatAed(line.received ?? 0)}</span>
        )}
      </label>
      <span className="hidden xl:block">
        <Status line={line} />
      </span>
      {open ? (
        <button
          onClick={() => onPutBack(line)}
          title={t("ecommerce.putBack")}
          aria-label={t("ecommerce.putBackFor", { sku: line.sku })}
          className="w-11 h-11 xl:h-9 grid place-items-center rounded-chip text-secondary hover:text-accent hover:bg-accent/12"
        >
          <Undo2 size={17} />
        </button>
      ) : (
        <span />
      )}
    </li>
  );
}

function Status({ line }: { line: EcommerceLine }) {
  const state = lineState(line);
  if (state === "sold") {
    return <Pill tone="accent">{t("ecommerce.addedTo", { invoice: line.order?.invoice_number ?? "" })}</Pill>;
  }
  if (state === "returned") {
    return (
      <span title={t("ecommerce.returnedHint")}>
        <Pill tone="danger">{t("ecommerce.state.returned")}</Pill>
      </span>
    );
  }
  return <Pill tone={state === "ready" ? "info" : "neutral"}>{t(`ecommerce.state.${state}`)}</Pill>;
}

export default memo(LineRow);
