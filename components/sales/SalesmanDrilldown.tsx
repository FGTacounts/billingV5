"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  fetchSaleTrend,
  salesmanAvgGpPercent,
  orderItemCounts,
  localDateKey,
  type DailyPoint,
} from "@/lib/queries/dashboard";
import { fetchMonthlyTargets, FALLBACK_MONTHLY_TARGET } from "@/lib/queries/targets";
import { fetchOrders, type OrderRow } from "@/lib/queries/orders";
import { BILLED_STATUSES } from "@/lib/billedStatuses";
import { type LeaderboardEntry } from "@/lib/queries/sales";
import {
  DateRangePicker,
  presetToRange,
  rangeInstants,
  rangeLabel,
  REPORT_RANGE_PRESETS,
  SALE_RANGE_PRESETS,
  type SaleRange,
} from "@/components/ui/DateRangePicker";
import { downloadTableXlsx } from "@/lib/spreadsheet";
import { formatAed, formatCompact, toAed, toFils } from "@/lib/money";
import { t } from "@/lib/i18n";
import Sheet from "@/components/ui/Sheet";
import { Card } from "@/components/ui/Card";
import { TrendLineChart } from "@/components/ui/charts";

export function ExpandedStatRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-1">
      <span className="text-subhead font-semibold">{label}:</span>
      <span className="text-headline font-bold tabular-nums text-accent">{value}</span>
    </div>
  );
}

export function EmptyStateInline({ text }: { text: string }) {
  return <div className="text-center text-subhead text-secondary py-8">{text}</div>;
}

function SkeletonRows() {
  return (
    <div className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 skeleton rounded-card" />
      ))}
    </div>
  );
}

// Individual salesman drill-down (§Next Updates mockup: clicking a
// salesman row in the goal table opens their own trend + orders) — shared
// between the Dashboard's leaderboard widget and the Sales page's own Goal
// table, both of which open the same detail Sheet on row click.
export function SalesmanDrilldown({
  entry,
  rank,
  onClose,
}: {
  entry: LeaderboardEntry;
  // Position in the leaderboard — the green badge left of the name in the
  // mockup. Omitted when opened from somewhere without a ranking.
  rank?: number;
  onClose: () => void;
}) {
  const [trend, setTrend] = useState<DailyPoint[]>([]);
  const [prevTrend, setPrevTrend] = useState<DailyPoint[]>([]);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [itemCounts, setItemCounts] = useState<Record<string, number>>({});
  const [gpPct, setGpPct] = useState<number | null>(null);
  // Any period, not just the four presets: the shared picker also takes a
  // custom from/to, and Last month is offered so a whole month's sale can be
  // downloaded (owner, 2026-12-01).
  const [range, setRange] = useState<SaleRange>(() => presetToRange(30));
  const [target, setTarget] = useState(FALLBACK_MONTHLY_TARGET);
  // Everything below the chart used to read from `entry`, which is always
  // the current month to date no matter what this picker says. Pick Year to
  // date and only the graph changed. These follow the range instead.
  const [rangeSale, setRangeSale] = useState(0);
  // Potential sale: this salesman's orders still on their way — new
  // (pending) plus everything the warehouse holds (waiting/accepted/picking/
  // packed). Same definition as the Orders page's Potential total, so not
  // tied to the range picker: these are open today whatever their date.
  const [potential, setPotential] = useState(0);
  const [potentialCount, setPotentialCount] = useState(0);
  const [rangeDays, setRangeDays] = useState(30);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const supabase = supabaseBrowser();
      // Local midnight to local end-of-day. `new Date("2026-09-04")` is UTC
      // midnight, so the plain form cut today off the end of every window —
      // the orders and the GP% quietly stopped a few hours short.
      const { from, to } = rangeInstants(range);
      const rangeMs = to.getTime() - from.getTime();
      const prevTo = new Date(from.getTime() - 1);
      const prevFrom = new Date(prevTo.getTime() - rangeMs);
      const counted = BILLED_STATUSES;
      const [tr, ptr, ords, gp, open] = await Promise.all([
        fetchSaleTrend(supabase, { salesmanId: entry.salesmanId, from: new Date(from), to }),
        fetchSaleTrend(supabase, { salesmanId: entry.salesmanId, from: prevFrom, to: prevTo }),
        // The orders that make up the figure beside them: same window, same
        // statuses the sale total counts, rather than the latest twelve of
        // anything at any date.
        fetchOrders(supabase, {
          salesmanId: entry.salesmanId,
          status: counted,
          from,
          to,
          limit: 2000,
        }),
        salesmanAvgGpPercent(supabase, entry.salesmanId, from, to).catch(() => null),
        fetchOrders(supabase, {
          salesmanId: entry.salesmanId,
          status: ["pending", "waiting", "accepted", "picking", "packed"],
          limit: 1000,
        }).catch(() => [] as OrderRow[]),
      ]);
      const counts = await orderItemCounts(supabase, ords.map((o) => o.id));
      const targets = await fetchMonthlyTargets(supabase);
      if (cancelled) return;
      setTarget(targets.forUser(entry.salesmanId));
      // Summed from the same daily series the chart draws, so the number and
      // the line can never disagree.
      setRangeSale(tr.reduce((sum, p) => sum + p.value, 0));
      // `to` is already the end of its day, so the difference is the whole
      // inclusive span — adding one would count a thirty-first day.
      setRangeDays(Math.max(1, Math.round((to.getTime() - from.getTime()) / 86400000)));
      setTrend(tr);
      setPrevTrend(ptr);
      setOrders(ords);
      setItemCounts(counts);
      setGpPct(gp);
      setPotential(toAed(open.reduce((sum, o) => sum + toFils(Number(o.total ?? 0)), 0)));
      setPotentialCount(open.length);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [entry.salesmanId, range.from, range.to]);

  // The goal is a monthly one, so a window longer than a month is measured
  // against proportionally more of it — Year to date against nine months of
  // goal, not one. Anything a month or shorter keeps the full monthly
  // figure, which is how the leaderboard has always read it.
  const monthsInRange = Math.max(1, rangeDays / 30.4375);
  const periodTarget = Math.round(target * monthsInRange);
  const pct = periodTarget > 0 ? (rangeSale / periodTarget) * 100 : 0;
  const rangeLabelText = rangeLabel(range, DRILLDOWN_PRESETS);

  // The orders behind the Sale figure, one row each, as an Excel sheet.
  function downloadSale() {
    const head = ["Date", "Invoice", "Customer code", "Customer", "Items", "Subtotal", "VAT", "Total"];
    const rows: (string | number)[][] = orders.map((o) => [
      localDateKey(new Date((o as { billed_at?: string }).billed_at ?? o.created_at)),
      o.invoice_number ?? "",
      o.customer?.code ?? "",
      o.customer?.name ?? o.new_customer_note ?? "",
      itemCounts[o.id] ?? 0,
      Number(o.subtotal ?? 0),
      Number(o.vat_amount ?? 0),
      Number(o.total ?? 0),
    ]);
    const sum = (k: "subtotal" | "vat_amount" | "total") =>
      toAed(orders.reduce((a, o) => a + toFils(Number(o[k] ?? 0)), 0));
    rows.push(["", "", "", "Total", "", sum("subtotal"), sum("vat_amount"), sum("total")]);
    const safeName = entry.name.replace(/[^\w-]+/g, "-");
    void downloadTableXlsx(`Sale-${safeName}-${range.from}-to-${range.to}.xlsx`, head, rows);
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={entry.name}
      // §mockup: rank badge left of the name, range picker on the right.
      titlePrefix={
        rank !== undefined ? (
          <span className="w-7 h-7 shrink-0 rounded-full bg-accent/15 text-accent grid place-items-center text-subhead font-bold tabular-nums">
            {rank}
          </span>
        ) : undefined
      }
      headerExtra={<DateRangePicker range={range} onChange={setRange} presets={DRILLDOWN_PRESETS} />}
    >
      {loading ? (
        <SkeletonRows />
      ) : (
        <div className="grid lg:grid-cols-[1fr_320px] gap-4 items-start">
          <Card className="p-4">
            <div className="text-title font-bold mb-3">{t("sales.sale")}</div>
            <TrendLineChart
              values={trend.map((t) => t.value)}
              compareValues={prevTrend.map((t) => t.value)}
              height={260}
              showAverage
            />
            <div className="mt-2 flex items-center gap-4 text-caption text-secondary">
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-accent" /> {rangeLabelText}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-3 h-0.5 rounded-full bg-secondary/50" /> {t("sales.previousPeriod")}
              </span>
            </div>
          </Card>

          <div className="flex flex-col gap-3">
            {/* Sale — label + % stacked left, big number right */}
            <Card className="p-4 flex items-end justify-between gap-3">
              <div>
                <div className="text-title font-bold leading-tight">{t("sales.sale")}</div>
                <div className="text-caption text-secondary">{rangeLabelText}</div>
                <div className="text-headline font-bold tabular-nums text-accent">{Math.round(pct)}%</div>
              </div>
              <div className="text-title font-bold tabular-nums text-accent truncate">
                {formatAed(rangeSale)}
              </div>
            </Card>

            {/* Three across, as drawn */}
            <Card className="p-4 grid grid-cols-3 gap-2">
              <MiniStat label={t("sales.pctToGoal")} value={`${Math.round(pct)}%`} />
              <MiniStat
                label={monthsInRange > 1 ? t("sales.goalPeriod") : t("sales.goal")}
                value={formatCompact(periodTarget)}
                align="center"
              />
              <MiniStat
                label={t("sales.amountLeftLabel")}
                value={formatCompact(Math.max(0, periodTarget - rangeSale))}
                align="right"
              />
            </Card>

            <Card className="p-4 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <div className="text-title font-bold leading-tight">{t("orders.potentialTotal")}</div>
                <div className="text-caption text-secondary">{t("sales.openOrdersCount", { n: potentialCount })}</div>
              </div>
              <div className="text-headline font-bold tabular-nums text-accent whitespace-nowrap shrink-0">{formatAed(potential)}</div>
            </Card>

            <Card className="p-4 flex items-center justify-between gap-3">
              <span className="text-title font-bold">{t("sales.avgGpPct")}</span>
              <span className="text-title font-bold tabular-nums text-accent">
                {gpPct === null ? t("common.notSet") : `${Math.round(gpPct)}%`}
              </span>
            </Card>

            <Card className="p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-title font-bold">{t("nav.orders")}</span>
                <div className="flex items-center gap-3">
                  {orders.length > 0 && (
                    <button
                      onClick={downloadSale}
                      className="text-caption font-semibold text-accent hover:underline"
                    >
                      {t("orders.downloadExcel")}
                    </button>
                  )}
                  <span className="text-subhead font-semibold tabular-nums text-secondary">
                    {orders.length}
                  </span>
                </div>
              </div>
              {orders.length === 0 ? (
                <EmptyStateInline text={t("sales.noOrdersInRange", { range: rangeLabelText.toLowerCase() })} />
              ) : (
                <div className="flex flex-col gap-1.5 max-h-[300px] overflow-y-auto">
                  {orders.map((o) => (
                    <div
                      key={o.id}
                      className="flex items-center justify-between gap-2 rounded-inner bg-canvas px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="text-subhead font-semibold truncate">
                          {o.customer?.name ?? o.new_customer_note ?? t("sales.unnamedCustomer")}
                        </div>
                        <div className="text-[10px] text-secondary">{o.customer?.code}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-subhead font-bold tabular-nums">{formatAed(o.total ?? 0)}</div>
                        <div className="text-[10px] text-secondary tabular-nums">
                          {t("sales.nItems", { n: itemCounts[o.id] ?? 0 })}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      )}
    </Sheet>
  );
}

const DRILLDOWN_PRESETS = [...SALE_RANGE_PRESETS, REPORT_RANGE_PRESETS[1]];

function MiniStat({
  label,
  value,
  align = "left",
}: {
  label: string;
  value: string;
  align?: "left" | "center" | "right";
}) {
  const cls = align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left";
  return (
    <div className={cls}>
      <div className="text-caption text-secondary font-semibold">{label}</div>
      <div className="text-headline font-bold tabular-nums text-accent truncate">{value}</div>
    </div>
  );
}
