"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ShoppingCart } from "lucide-react";
import Button from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, SkeletonList } from "@/components/ui/Empty";
import { SummaryTile } from "@/components/ui/SummaryTile";
import { Pagination, usePagination } from "@/components/ui/Pagination";
import { friendlyError } from "@/lib/errors";
import { t } from "@/lib/i18n";
import { formatAed, toAed, toFils } from "@/lib/money";
import { invalidateOrderFacts } from "@/lib/queries/dashboard";
import { fetchEcommerceMonth, saveReceived, type MonthData } from "@/lib/queries/ecommerce";
import {
  CHANNELS,
  dubaiToday,
  lineState,
  MARKETPLACE_NAME,
  MARKETPLACES,
  type Channel,
  type EcommerceLine,
  type EcommerceMonth,
  type Marketplace,
} from "@/lib/ecommerce";
import { channelName, monthName, pageName } from "@/lib/ecommerce-names";
import type { AppUser } from "@/lib/types/db";
import { toast } from "@/lib/toast";
import LineRow, { LineHeadings } from "./LineRow";
import BillSheet from "./BillSheet";
import SalesSheet from "./SalesSheet";
import PutBackSheet from "./PutBackSheet";
import InvoiceList from "./InvoiceList";
import SheetFiles from "./SheetFiles";

// Loaded only when an invoice is opened: it is the biggest screen in the app.
const OrderDetail = dynamic(() => import("@/components/orders/OrderDetail"), { ssr: false });

export interface Place {
  marketplace: Marketplace;
  channel: Channel;
  month: string;
}

const keyOf = (p: Place) => `${p.marketplace}|${p.channel}|${p.month}`;

// On the server there is no layout to run before; React warns if asked to.
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function EcommerceView({ start, user }: { start: Place; user: AppUser }) {
  const [place, setPlace] = useState<Place>(start);
  // Every month already seen, so going back to one is instant while it is
  // read again behind.
  const [months, setMonths] = useState<EcommerceMonth[] | null>(null);
  const [seen, setSeen] = useState<Record<string, EcommerceLine[]>>({});
  const [ready, setReady] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [billing, setBilling] = useState(false);
  const [adding, setAdding] = useState(false);
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  const [puttingBack, setPuttingBack] = useState<EcommerceLine | null>(null);

  const here = keyOf(place);
  const lines = seen[here];

  // The whole page wears the marketplace's colours, the menu and the sheets
  // included: those are outside this component, under <body>.
  useBeforePaint(() => {
    document.body.dataset.marketplace = place.marketplace;
    return () => {
      delete document.body.dataset.marketplace;
    };
  }, [place.marketplace]);

  useEffect(() => {
    window.history.replaceState(null, "", `?${new URLSearchParams({ ...place })}`);
  }, [place]);

  // Only the newest read is shown: a slow answer must not overwrite a later one.
  const latest = useRef(0);
  const load = useCallback(async (p: Place) => {
    const mine = ++latest.current;
    setFailed(null);
    try {
      const data: MonthData = await fetchEcommerceMonth(
        { marketplace: p.marketplace, channel: p.channel },
        p.month
      );
      if (mine !== latest.current) return;
      setReady(data.ready);
      setMonths(data.months);
      setSeen((s) => ({ ...s, [keyOf(p)]: data.lines }));
    } catch (e) {
      if (mine === latest.current) setFailed(friendlyError(e, t("ecommerce.loadFailed")));
    }
  }, []);

  useEffect(() => {
    load(place);
  }, [load, place]);

  /** After anything that changes the shelf or the sales. */
  const changed = useCallback(
    (month?: string) => {
      invalidateOrderFacts();
      if (month && month !== place.month) setPlace((p) => ({ ...p, month }));
      else load(place);
    },
    [load, place]
  );

  // The amount shows at once; a refusal puts back what was there.
  const save = useCallback(
    async (line: EcommerceLine, received: number | null, sold_qty: number | null) => {
      const put = (values: Pick<EcommerceLine, "received" | "sold_qty">) =>
        setSeen((s) => ({
          ...s,
          [here]: (s[here] ?? []).map((l) => (l.id === line.id ? { ...l, ...values } : l)),
        }));
      put({ received, sold_qty });
      try {
        await saveReceived({ marketplace: place.marketplace, channel: place.channel }, line.id, received, sold_qty);
      } catch (e) {
        put({ received: line.received, sold_qty: line.sold_qty });
        toast.error(friendlyError(e, t("ecommerce.saveFailed")));
      }
    },
    [here, place.marketplace, place.channel]
  );

  const sums = useMemo(() => {
    const s = { pieces: 0, lines: 0, waiting: 0, waitingPieces: 0, ready: 0, readyFils: 0, sold: 0, soldFils: 0 };
    for (const l of lines ?? []) {
      const state = lineState(l);
      if (state === "returned") continue;
      s.lines++;
      s.pieces += l.qty;
      if (state === "waiting") {
        s.waiting++;
        s.waitingPieces += l.qty;
      } else if (state === "ready") {
        s.ready++;
        s.readyFils += toFils(l.received ?? 0);
      } else {
        s.sold++;
        s.soldFils += toFils(l.received ?? 0);
      }
    }
    return s;
  }, [lines]);

  // Paged by id, not by line: typing an amount changes the lines, and going
  // back to page one after every amount would lose the place.
  const idList = (lines ?? []).map((l) => l.id).join();
  const ids = useMemo(() => (idList ? idList.split(",") : []), [idList]);
  const pages = usePagination(ids);
  const byId = useMemo(() => new Map((lines ?? []).map((l) => [l.id, l])), [lines]);
  const readyLines = useMemo(() => (lines ?? []).filter((l) => lineState(l) === "ready"), [lines]);
  const page = { marketplace: place.marketplace, channel: place.channel };

  const waitingIn = (marketplace: Marketplace, channel?: Channel) =>
    (months ?? [])
      .filter((m) => m.marketplace === marketplace && (!channel || m.channel === channel))
      .reduce((n, m) => n + m.waiting, 0);

  const thisMonth = dubaiToday().slice(0, 7);
  const monthChips = useMemo(() => {
    const mine = (months ?? []).filter((m) => m.marketplace === place.marketplace && m.channel === place.channel);
    const by = new Map(mine.map((m) => [m.month, m]));
    for (const m of [thisMonth, place.month]) {
      if (!by.has(m)) by.set(m, { ...page, month: m, lines: 0, waiting: 0 });
    }
    return [...by.values()].sort((a, b) => b.month.localeCompare(a.month));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months, place, thisMonth]);

  return (
    <div data-marketplace={place.marketplace} className="text-primary min-h-full">
      <header>
        <div className="bg-[--mp-band] text-[--mp-band-ink] transition-colors duration-200">
          <div
            role="tablist"
            aria-label={t("ecommerce.marketplaceTabs")}
            className="max-w-[1600px] mx-auto px-4 md:px-6 flex gap-6"
          >
            {MARKETPLACES.map((m) => (
              <BandTab
                key={m}
                selected={m === place.marketplace}
                mark="--mp-mark"
                count={waitingIn(m)}
                onClick={() => setPlace((p) => ({ ...p, marketplace: m }))}
                className="text-title font-bold min-h-[60px]"
              >
                {/* Set as each writes its own name. */}
                {MARKETPLACE_NAME[m].toLowerCase()}
              </BandTab>
            ))}
          </div>
        </div>
        <div className="bg-[--mp-strip] text-[--mp-strip-ink] border-b border-hairline transition-colors duration-200">
          <div
            role="tablist"
            aria-label={t("ecommerce.channelTabs")}
            className="max-w-[1600px] mx-auto px-4 md:px-6 flex gap-6"
          >
            {CHANNELS.map((c) => (
              <BandTab
                key={c}
                selected={c === place.channel}
                mark="--mp-strip-mark"
                count={waitingIn(place.marketplace, c)}
                onClick={() => setPlace((p) => ({ ...p, channel: c }))}
                className="text-subhead font-semibold min-h-[44px]"
              >
                {channelName(place.marketplace, c)}
              </BandTab>
            ))}
          </div>
        </div>
      </header>

      <div className="p-4 md:p-6 max-w-[1600px] mx-auto">
        {!ready ? (
          <EmptyState icon={ShoppingCart} title={t("ecommerce.notEnabled")} />
        ) : (
          <>
            <div className="flex flex-col md:flex-row md:items-center gap-3 mb-4">
              <div
                role="group"
                aria-label={t("ecommerce.months")}
                className="flex gap-2 overflow-x-auto py-1 -my-1 px-1 -mx-1 flex-1 min-w-0"
              >
                {monthChips.map((m) => {
                  const on = m.month === place.month;
                  return (
                    <button
                      key={m.month}
                      aria-pressed={on}
                      onClick={() => setPlace((p) => ({ ...p, month: m.month }))}
                      className={`shrink-0 min-h-[44px] px-4 py-1.5 rounded-chip border text-start whitespace-nowrap hover:!opacity-100 ${
                        on ? "border-accent bg-accent/12" : "border-hairline bg-surface hover:border-accent/50"
                      }`}
                    >
                      <span className="block text-caption font-semibold">{monthName(m.month)}</span>
                      <span className="block text-caption text-secondary tabular-nums">
                        {m.lines === 0
                          ? t("ecommerce.monthEmpty")
                          : m.waiting === 0
                          ? t("ecommerce.monthAllAdded")
                          : t("ecommerce.monthWaiting", { count: m.waiting })}
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 shrink-0">
                <Button className="flex-1 md:flex-none min-h-[44px]" onClick={() => setAdding(true)} disabled={!lines}>
                  {t("ecommerce.addSales")}
                </Button>
                <Button tier="primary" className="mp-cta flex-1 md:flex-none min-h-[44px]" onClick={() => setBilling(true)}>
                  {t("ecommerce.billProducts")}
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4 [&>*]:bg-surface">
              <SummaryTile
                label={t("ecommerce.tileBilled")}
                value={lines && t("ecommerce.pieces", { count: sums.pieces })}
                sub={t("ecommerce.lines", { count: sums.lines })}
              />
              <SummaryTile
                label={t("ecommerce.tileWaiting")}
                value={lines && t("ecommerce.pieces", { count: sums.waitingPieces })}
                sub={t("ecommerce.lines", { count: sums.waiting })}
              />
              <SummaryTile
                label={t("ecommerce.tileReady")}
                value={lines && formatAed(toAed(sums.readyFils))}
                sub={t("ecommerce.lines", { count: sums.ready })}
              />
              <SummaryTile
                label={t("ecommerce.tileSold")}
                value={lines && formatAed(toAed(sums.soldFils))}
                sub={t("ecommerce.beforeVat")}
              />
            </div>

            {failed && (
              <div role="alert" className="flex items-center justify-between gap-3 mb-4 p-3 rounded-card border border-hairline bg-surface">
                <span className="text-subhead">{failed}</span>
                <Button onClick={() => load(place)}>{t("common.retry")}</Button>
              </div>
            )}

            <Card className="overflow-hidden">
              {!lines ? (
                failed ? null : <SkeletonList />
              ) : lines.length === 0 ? (
                <EmptyState
                  icon={ShoppingCart}
                  title={t("ecommerce.empty", { page: pageName(place), month: monthName(place.month) })}
                />
              ) : (
                <>
                  <LineHeadings />
                  <ul>
                    {pages.visible.map((id) => {
                      const line = byId.get(id);
                      return line && <LineRow key={id} line={line} onSave={save} onPutBack={setPuttingBack} />;
                    })}
                  </ul>
                </>
              )}
            </Card>
            {lines && <Pagination {...pages} noun={t("ecommerce.noun")} />}

            {lines && <InvoiceList lines={lines} onOpen={setOpenOrder} onUndone={() => changed()} />}

            <SheetFiles page={page} month={place.month} name={pageName(place)} onImported={changed} />
          </>
        )}
      </div>

      <BillSheet
        key={`bill|${place.marketplace}|${place.channel}`}
        open={billing}
        onClose={() => setBilling(false)}
        page={page}
        name={pageName(place)}
        onBilled={changed}
      />
      {adding && lines && (
        <SalesSheet
          page={page}
          name={pageName(place)}
          month={place.month}
          lines={readyLines}
          onClose={() => setAdding(false)}
          onAdded={() => {
            setAdding(false);
            changed();
          }}
        />
      )}
      {openOrder && (
        <OrderDetail orderId={openOrder} user={user} onClose={() => setOpenOrder(null)} onChanged={() => changed()} />
      )}
      {puttingBack && (
        <PutBackSheet
          line={puttingBack}
          onClose={() => setPuttingBack(null)}
          onDone={() => {
            setPuttingBack(null);
            changed();
          }}
        />
      )}
    </div>
  );
}

function BandTab({
  selected,
  mark,
  count,
  onClick,
  className,
  children,
}: {
  selected: boolean;
  /** The token the line under the open tab is drawn in. */
  mark: string;
  /** Lines not on an invoice yet. */
  count: number;
  onClick: () => void;
  className: string;
  children: React.ReactNode;
}) {
  return (
    <button
      role="tab"
      aria-selected={selected}
      onClick={onClick}
      className={`relative flex items-center gap-2 px-1 hover:!opacity-100 ${selected ? "" : "opacity-75"} ${className}`}
    >
      {children}
      {count > 0 && (
        <span
          title={t("ecommerce.monthWaiting", { count })}
          className="px-2 py-0.5 rounded-full border border-current text-caption font-semibold tabular-nums"
        >
          {count}
          <span className="sr-only"> {t("ecommerce.notAdded")}</span>
        </span>
      )}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 h-[3px] rounded-full transition-transform duration-200 ease-out origin-center"
        style={{ backgroundColor: `var(${mark})`, transform: selected ? "scaleX(1)" : "scaleX(0)" }}
      />
    </button>
  );
}
