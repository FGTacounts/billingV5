"use client";

import { useMemo, useState } from "react";
import Sheet from "@/components/ui/Sheet";
import Button from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import { formatAed } from "@/lib/money";
import { undoSales } from "@/lib/queries/ecommerce";
import { lineState, type EcommerceInvoice, type EcommerceLine } from "@/lib/ecommerce";
import { shortDate } from "@/lib/ecommerce-names";
import { toast } from "@/lib/toast";

// The invoices this month's lines went on.
export default function InvoiceList({
  lines,
  onOpen,
  onUndone,
}: {
  lines: EcommerceLine[];
  onOpen: (orderId: string) => void;
  onUndone: () => void;
}) {
  const [undoing, setUndoing] = useState<EcommerceInvoice | null>(null);
  const [busy, setBusy] = useState(false);
  const invoices = useMemo(() => {
    const by = new Map<string, { order: EcommerceInvoice; count: number }>();
    for (const l of lines) {
      if (!l.order || lineState(l) !== "sold") continue;
      const have = by.get(l.order.id);
      if (have) have.count++;
      else by.set(l.order.id, { order: l.order, count: 1 });
    }
    return [...by.values()].sort((a, b) => (b.order.billed_at ?? "").localeCompare(a.order.billed_at ?? ""));
  }, [lines]);

  if (invoices.length === 0) return null;

  async function undo(order: EcommerceInvoice) {
    setBusy(true);
    try {
      await undoSales(order.id);
      toast.success(t("ecommerce.undone", { invoice: order.invoice_number ?? "" }));
      setUndoing(null);
      onUndone();
    } catch (e) {
      toast.error(friendlyError(e, t("ecommerce.failed")));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-6">
      <h2 className="text-headline font-semibold mb-2">{t("ecommerce.invoices")}</h2>
      <Card className="overflow-hidden">
        <ul>
          {invoices.map(({ order, count }) => (
            <li key={order.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 border-b border-hairline last:border-b-0">
              <div className="flex-1 min-w-[140px]">
                <div className="text-subhead font-semibold tabular-nums">
                  {t("ecommerce.invoiceNo", { invoice: order.invoice_number ?? "" })}
                </div>
                <div className="text-caption text-secondary tabular-nums">
                  {order.billed_at && `${shortDate(order.billed_at.slice(0, 10))} · `}
                  {t("ecommerce.lines", { count })}
                </div>
              </div>
              <span className="text-subhead font-semibold tabular-nums">{formatAed(order.total)}</span>
              <div className="flex items-center">
                <Button tier="plain" className="min-h-[44px] !text-accent" onClick={() => onOpen(order.id)}>
                  {t("ecommerce.openInvoice")}
                </Button>
                <Button tier="plain" className="min-h-[44px]" onClick={() => setUndoing(order)}>
                  {t("ecommerce.undo")}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </Card>

      {undoing && (
        <Sheet
          open
          onClose={() => setUndoing(null)}
          title={t("ecommerce.undoTitle", { invoice: undoing.invoice_number ?? "" })}
          footer={
            <>
              <Button tier="plain" onClick={() => setUndoing(null)}>
                {t("common.cancel")}
              </Button>
              <Button tier="danger" onClick={() => undo(undoing)} disabled={busy}>
                {t("ecommerce.undoAction")}
              </Button>
            </>
          }
        >
          <p className="text-subhead text-secondary">{t("ecommerce.undoBody")}</p>
        </Sheet>
      )}
    </section>
  );
}
