"use client";

import { toast } from "@/lib/toast";
import { t } from "@/lib/i18n";
import { ProductPhotoZoom } from "./ProductPhotoZoom";
import { Fragment, useEffect, useState, useCallback, useMemo, useRef } from "react";
import { List, Search, Plus, Minus, Package, GalleryHorizontal, Images, Pencil, SlidersHorizontal, Folder, ChevronLeft } from "lucide-react";
import { supabaseBrowser } from "@/lib/supabase/client";
import { fetchProducts, createProduct, updateProduct, fetchProductInsights, fetchSoldTotals, fetchLastSoldPrice, resolveProductFigures, linkStock, unlinkStock, fetchCombo, addComboPart, removeComboPart, setComboPartQty, comboSets, type ComboPart, type ProductInsight, type SoldTotal, type LastSoldPrice, type StockGroupMember } from "@/lib/queries/products";
import type { Product } from "@/lib/types/db";
import { formatAed } from "@/lib/money";
import { EmptyState, SkeletonList } from "@/components/ui/Empty";
import Button from "@/components/ui/Button";
import ExportLink from "@/components/ui/ExportLink";
import Sheet from "@/components/ui/Sheet";
import { Label, TextInput } from "@/components/ui/Field";
import BarcodeScanButton from "@/components/ui/BarcodeScanButton";
import ImportCsvButton from "@/components/ui/ImportCsvButton";
import ScanArticlesButton from "./ScanArticlesButton";
import { PRODUCT_ALIASES } from "@/lib/importAliases";
import { usePreferences } from "@/lib/hooks/usePreferences";
import type { AppUser } from "@/lib/types/db";
import NewOrderSheet from "@/components/orders/NewOrderSheet";
import DrivePhotoBrowser from "./DrivePhotoBrowser";
import ProductsSummary from "./ProductsSummary";
import CountryStock, { SHOW_COUNTRY_STOCK } from "./CountryStock";
import { calendarDaysSince } from "@/lib/grn";
import { ExtraSection, GrnTable } from "@/components/products/ProductExtras";
import ReceiveStock from "./ReceiveStock";
import { fetchOverseasTotals } from "@/lib/queries/countryStock";
import PinnableOptionsButton from "@/components/ui/PinnableOptions";
import { usePagination, Pagination } from "@/components/ui/Pagination";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { PRODUCT_SAMPLE_EXAMPLE, PRODUCT_SAMPLE_HEADERS } from "@/lib/importSamples";
import { hasCost } from "@/lib/articleCost";
import { friendlyError } from "@/lib/errors";
import { DateRangePicker, presetToRange, rangeInstants, rangeLabel, type RangePreset, type SaleRange } from "@/components/ui/DateRangePicker";

type SortKey = "none" | "sku" | "price_asc" | "price_desc" | "stock_asc" | "lowStock" | "soldQty" | "soldValue";
// Sorts that need sold totals for the whole catalogue (fetchSoldTotals).
const SOLD_SORTS: SortKey[] = ["soldQty", "soldValue"];
const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: "sku", label: t("products.sortSku") },
  { key: "price_asc", label: t("products.sortPriceAsc") },
  { key: "price_desc", label: t("products.sortPriceDesc") },
  { key: "stock_asc", label: t("products.sortStockAsc") },
  { key: "lowStock", label: t("products.sortLowStock") },
  { key: "soldQty", label: t("products.sortSoldQty") },
  { key: "soldValue", label: t("products.sortSoldValue") },
];

type ViewMode = "list" | "gallery" | "photos";
const VIEW_MODES: { key: ViewMode; label: string; icon: typeof List }[] = [
  { key: "list", label: t("products.viewModeList"), icon: List },
  { key: "gallery", label: t("products.viewModeGallery"), icon: GalleryHorizontal },
  // The Drive photo library, browsed as folders — an extra way in alongside
  // List and Gallery, not a replacement for either.
  { key: "photos", label: t("products.viewModePhotos"), icon: Images },
];

// No threshold was specified in any design doc — 10 units is a reasonable
// documented default for "running low" until Manager feedback tunes it.
const LOW_STOCK_THRESHOLD = 10;
// The most of one product a combo set may hold (RUN-ME-40's check).
const COMBO_MAX_QTY = 999;

// Adjust View (§Products, §Next Updates: "Adjust View must apply to ALL
// view types with an expanded field list") — which optional columns show,
// individually toggleable across List/Icon/Gallery/Column, plus a few named
// default views that set a whole column set at once. SKU/Description/Price
// stay as fixed identity fields — only these are optional. VAC/VAC China/
// SAD/SHD/Sale/Sold/GP come from fetchProductInsights (Manager-only,
// batch-fetched only when one of these is active — see insightColumns).
type ColumnKey =
  | "category"
  | "brand"
  | "cost"
  | "stock_on_hand"
  | "rack_location"
  | "barcode"
  | "default_qty"
  | "vac"
  | "vacChina"
  | "sad"
  | "shd"
  | "sale"
  | "sold"
  | "gp";
const ALL_COLUMNS: ColumnKey[] = [
  "category",
  "brand",
  "cost",
  "stock_on_hand",
  "rack_location",
  "barcode",
  "default_qty",
  "vac",
  "vacChina",
  "sad",
  "shd",
  "sale",
  "sold",
  "gp",
];
const INSIGHT_COLUMNS: ColumnKey[] = ["vac", "vacChina", "sad", "shd", "sale", "sold", "gp"];
const COLUMN_LABELS: Record<ColumnKey, string> = {
  category: t("products.category"),
  brand: t("products.brand"),
  cost: t("products.cost"),
  stock_on_hand: t("products.stockOnHand"),
  rack_location: t("products.rack"),
  barcode: t("products.barcode"),
  default_qty: t("products.defaultQty"),
  vac: t("products.vac"),
  vacChina: t("products.vacChina"),
  sad: t("products.sad"),
  shd: t("products.shd"),
  sale: t("products.sale"),
  sold: t("products.sold"),
  gp: t("products.gp"),
};

// The sold-items period (owner 2026-11-30: "sort option for sold items,
// value sold … time period and date period"). Shared by the Sale/Sold
// columns and the two sold sorts so they always show the same numbers.
// -1 / -3 are DateRangePicker's Month-to-date / Last-month sentinels.
const SOLD_RANGE_PRESETS: RangePreset[] = [
  { label: t("ui.range30Days"), days: 30 },
  { label: t("products.range60Days"), days: 60 },
  { label: t("products.range90Days"), days: 90 },
  { label: t("products.rangeThisMonth"), days: -1 },
  { label: t("ui.rangeLastMonth"), days: -3 },
];

// Sale/Sold column headers carry the active period (§Products:
// "Adjust View columns need date/time range adjustability").
function columnLabel(col: ColumnKey, range: SaleRange): string {
  if (col === "sale" || col === "sold")
    return t("products.columnWithPeriod", { label: COLUMN_LABELS[col], period: rangeLabel(range, SOLD_RANGE_PRESETS) });
  return COLUMN_LABELS[col];
}
const PRODUCT_VIEWS: { key: string; label: string; columns: ColumnKey[] }[] = [
  // §Products mockup draws the default list as SKU / Description / Price /
  // VAC / GP / Sale / Sold / Stock. The insight columns are batch-fetched
  // for the rows on screen only (capped at 150), so this stays affordable
  // on the full catalogue.
  { key: "default", label: t("products.presetDefault"), columns: ["vac", "gp", "sale", "sold", "stock_on_hand"] },
  { key: "stockMovement", label: t("products.presetStockMovement"), columns: ["stock_on_hand", "rack_location", "default_qty"] },
  { key: "pricing", label: t("products.presetPricing"), columns: ["cost"] },
  { key: "salesInsight", label: t("products.presetSalesInsight"), columns: ["sale", "sold", "gp", "shd"] },
  { key: "all", label: t("products.presetAllColumns"), columns: ALL_COLUMNS },
];

interface CustomProductView {
  key: string;
  label: string;
  columns: ColumnKey[];
}

function AdjustViewPopover({
  activeColumns,
  activeViewKey,
  customViews,
  onSelectView,
  onToggleColumn,
  onSaveCustom,
  onDeleteCustom,
  insightRange,
  onChangeInsightRange,
}: {
  activeColumns: ColumnKey[];
  activeViewKey: string | undefined;
  customViews: CustomProductView[];
  onSelectView: (view: { key: string; columns: ColumnKey[] }) => void;
  onToggleColumn: (col: ColumnKey) => void;
  onSaveCustom: (name: string) => void;
  onDeleteCustom: (key: string) => void;
  insightRange: SaleRange;
  onChangeInsightRange: (range: SaleRange) => void;
}) {
  const [open, setOpen] = useState(false);
  const [namingPreset, setNamingPreset] = useState(false);
  const [presetName, setPresetName] = useState("");

  function savePreset() {
    const name = presetName.trim();
    if (!name) return;
    onSaveCustom(name);
    setPresetName("");
    setNamingPreset(false);
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="p-2.5 rounded-full border border-hairline text-secondary hover:text-accent"
        aria-label={t("products.adjustView")}
        title={t("products.adjustView")}
      >
        <SlidersHorizontal size={16} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="absolute end-0 mt-2 w-72 glass rounded-card shadow-floating z-20 p-3">
            <div className="text-caption text-secondary font-semibold mb-1.5">{t("products.defaultViews")}</div>
            <div className="flex flex-wrap gap-1.5 mb-3">
              {PRODUCT_VIEWS.map((v) => (
                <button
                  key={v.key}
                  onClick={() => onSelectView(v)}
                  className={`px-2.5 py-1 rounded-card text-caption font-medium border ${
                    activeViewKey === v.key ? "bg-accent text-white border-accent" : "border-hairline text-secondary"
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {customViews.length > 0 && (
              <>
                <div className="text-caption text-secondary font-semibold mb-1.5">{t("products.yourPresets")}</div>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  {customViews.map((v) => (
                    <span key={v.key} className="inline-flex items-center">
                      <button
                        onClick={() => onSelectView(v)}
                        className={`ps-2.5 pe-1.5 py-1 rounded-l-card text-caption font-medium border ${
                          activeViewKey === v.key ? "bg-accent text-white border-accent" : "border-hairline text-secondary"
                        }`}
                      >
                        {v.label}
                      </button>
                      <button
                        onClick={() => onDeleteCustom(v.key)}
                        aria-label={t("products.deletePreset", { name: v.label })}
                        className={`pe-2 ps-0.5 py-1 rounded-r-card text-caption border border-l-0 ${
                          activeViewKey === v.key ? "bg-accent text-white border-accent" : "border-hairline text-secondary"
                        }`}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </>
            )}

            <div className="text-caption text-secondary font-semibold mb-1.5">{t("products.columns")}</div>
            {ALL_COLUMNS.map((col) => (
              <label key={col} className="flex items-center gap-2 py-1 text-subhead">
                <input
                  type="checkbox"
                  checked={activeColumns.includes(col)}
                  onChange={() => onToggleColumn(col)}
                />
                {columnLabel(col, insightRange)}
              </label>
            ))}

            {(activeColumns.includes("sale") || activeColumns.includes("sold")) && (
              <div className="pt-2 mt-1 border-t border-hairline">
                <div className="text-caption text-secondary font-semibold mb-1.5">{t("products.saleSoldWindow")}</div>
                <DateRangePicker range={insightRange} onChange={onChangeInsightRange} presets={SOLD_RANGE_PRESETS} />
              </div>
            )}

            <div className="pt-2 mt-2 border-t border-hairline">
              {namingPreset ? (
                <div className="flex items-center gap-1.5">
                  <input
                    autoFocus
                    value={presetName}
                    onChange={(e) => setPresetName(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && savePreset()}
                    placeholder={t("products.presetName")}
                    className="flex-1 min-w-0 px-2 py-1 rounded-inner border border-hairline bg-canvas text-caption"
                  />
                  <Button tier="tinted" onClick={savePreset}>{t("common.save")}</Button>
                </div>
              ) : (
                <Button
                  tier="tinted"
                  onClick={() => setNamingPreset(true)}
                  className="w-full"
                >
                  {t("products.saveCurrentAsPreset")}
                </Button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function ProductsView({ isManager, user }: { isManager: boolean; user: AppUser }) {
  const [view, setView] = useState<ViewMode>("list");
  // Products for an order are picked here, where the photos, prices and stock
  // are, rather than through a search box inside the order sheet.
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [orderFrom, setOrderFrom] = useState<Product[] | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<Product | "new" | null>(null);
  const [viewing, setViewing] = useState<Product | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [insights, setInsights] = useState<Map<string, ProductInsight>>(new Map());
  const [insightRange, setInsightRange] = useState<SaleRange>(() => presetToRange(90));
  // Whole-catalogue sold totals for the sold sorts, cached per period
  // ("from|to") so flipping between the two sorts or back to a period
  // already seen costs no second fetch.
  const [soldTotals, setSoldTotals] = useState<Map<string, Map<string, SoldTotal>>>(new Map());
  const [soldLoading, setSoldLoading] = useState(false);
  const soldKey = `${insightRange.from}|${insightRange.to}`;
  const currentSold = soldTotals.get(soldKey);
  const [sortKey, setSortKey] = useState<SortKey>("none");
  const { preferences, update: updatePrefs } = usePreferences();
  const pinnedSorts = preferences.pinnedProductSort ?? [];
  const customViews = useMemo(
    () => (preferences.productCustomViews ?? []) as CustomProductView[],
    [preferences.productCustomViews]
  );
  const activeView =
    PRODUCT_VIEWS.find((v) => v.key === preferences.productView) ??
    customViews.find((v) => v.key === preferences.productView) ??
    PRODUCT_VIEWS[0];
  const activeColumns = (preferences.productColumns as ColumnKey[] | undefined) ?? activeView.columns;

  // Two passes on purpose. The first screenful arrives on its own and the
  // page is usable straight away; the rest of the catalogue follows and
  // replaces it a moment later, so search, sort and the filters still work
  // across everything. A thousand rows in one go is what made this page sit
  // there doing nothing.
  const load = useCallback(async () => {
    setLoading(true);
    const supabase = supabaseBrowser();
    const term = search || undefined;

    const firstPage = await fetchProducts(supabase, { search: term, limit: 50 });
    setProducts(firstPage);
    setLoading(false);

    if (firstPage.length === 50) {
      const everything = await fetchProducts(supabase, { search: term });
      // A newer search may have landed while this was in flight.
      setProducts((current) => (current === firstPage ? everything : current));
    }
  }, [search]);

  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  // After this page changes the catalogue — a save, an import, a stock link —
  // the summary card is read again along with the list. A search only
  // narrows the list, so it goes through `load` and leaves the summary be.
  const [summaryKey, setSummaryKey] = useState(0);

  // Stock in other countries (RUN-ME-41), manager-only: one total per
  // product, shown beside the UAE figure. Read again with the summary.
  const [overseas, setOverseas] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    if (!SHOW_COUNTRY_STOCK || !isManager) return;
    fetchOverseasTotals().then(setOverseas).catch(() => {});
  }, [isManager, summaryKey]);
  const reload = useCallback(() => {
    setSummaryKey((k) => k + 1);
    return load();
  }, [load]);

  const visibleProducts = useMemo(() => {
    let base = products;
    if (sortKey === "lowStock") {
      return base.filter((p) => p.stock_on_hand != null && p.stock_on_hand < LOW_STOCK_THRESHOLD);
    }
    if (sortKey === "sku") return [...base].sort((a, b) => a.sku.localeCompare(b.sku));
    if (sortKey === "price_asc") return [...base].sort((a, b) => a.price - b.price);
    if (sortKey === "price_desc") return [...base].sort((a, b) => b.price - a.price);
    if (sortKey === "stock_asc") {
      return [...base].sort((a, b) => (a.stock_on_hand ?? Infinity) - (b.stock_on_hand ?? Infinity));
    }
    if (SOLD_SORTS.includes(sortKey) && currentSold) {
      // Highest first; nothing sold in the period goes to the bottom.
      const pick = (id: string) => {
        const tot = currentSold.get(id);
        if (!tot) return -Infinity;
        return sortKey === "soldQty" ? tot.qty : tot.value;
      };
      return [...base].sort((a, b) => pick(b.id) - pick(a.id) || a.sku.localeCompare(b.sku));
    }
    return base;
  }, [products, sortKey, search, currentSold]);

  // Fetch sold totals only while a sold sort is on, once per period.
  useEffect(() => {
    if (!isManager || !SOLD_SORTS.includes(sortKey) || currentSold) return;
    let cancelled = false;
    setSoldLoading(true);
    fetchSoldTotals(supabaseBrowser(), rangeInstants(insightRange))
      .then((map) => {
        if (!cancelled) setSoldTotals((prev) => new Map(prev).set(soldKey, map));
      })
      .catch((e) => {
        if (!cancelled) toast.error(friendlyError(e));
      })
      .finally(() => {
        if (!cancelled) setSoldLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isManager, sortKey, soldKey, currentSold, insightRange]);

  // 1,300+ rows rendered at once is what made scrolling stick — and on this
  // page every row also fires a photo request. Fifty at a time by default.
  const pager = usePagination(visibleProducts, 50);
  const pagedProducts = pager.visible;

  // Gallery browses by category folder first (§iPhone mockup). A search
  // skips the folder level — you're looking for a product, not a category.
  const [galleryCategory, setGalleryCategory] = useState<string | null>(null);
  const galleryFolders = useMemo(() => {
    if (search.trim()) return [];
    const counts = new Map<string, number>();
    for (const p of visibleProducts) {
      const name = p.category ?? "Uncategorised";
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [visibleProducts, search]);
  const galleryProducts = useMemo(
    () =>
      galleryCategory === null
        ? pagedProducts
        : pagedProducts.filter((p) => (p.category ?? "Uncategorised") === galleryCategory),
    [pagedProducts, galleryCategory]
  );

  // Batch-fetch VAC/SAD/Sale/Sold/GP insights for whatever's currently on
  // screen when one of those columns is toggled on — capped at 150 rows so
  // an unfiltered "all products" list (1000+ SKUs) can't trigger a huge
  // purchases+order_items join; narrow via search/category to see insights
  // on a bigger set.
  useEffect(() => {
    if (!isManager) return;
    const needsInsights = activeColumns.some((c) => INSIGHT_COLUMNS.includes(c));
    if (!needsInsights) return;
    if (pagedProducts.length === 0) return;
    // Only for the rows actually on screen. This used to bail out entirely
    // above 150 products, so the insight columns silently stayed empty on a
    // full catalogue; paging means the request is always small enough to run.
    const missingIds = pagedProducts.filter((p) => !insights.has(p.id)).map((p) => p.id);
    if (missingIds.length === 0) return;
    fetchProductInsights(supabaseBrowser(), missingIds, rangeInstants(insightRange)).then((map) => {
      setInsights((prev) => new Map([...prev, ...map]));
    });
  }, [isManager, activeColumns, pagedProducts, insights, insightRange]);

  // Cached insight values are specific to the lookback window they were
  // fetched with — switching 30d/60d/90d invalidates the whole cache so the
  // effect above refetches everything currently on screen.
  function changeInsightRange(range: SaleRange) {
    setInsightRange(range);
    setInsights(new Map());
  }

  function toggleSelected(id: string) {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function toggleExpand(p: Product) {
    if (expandedId === p.id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(p.id);
    if (isManager && !insights.has(p.id)) {
      const map = await fetchProductInsights(supabaseBrowser(), [p.id], rangeInstants(insightRange));
      setInsights((prev) => new Map([...prev, ...map]));
    }
  }

  // Icon/Gallery/Column tiles open a read-only detail page (§Next Updates:
  // "new product-detail page layout") instead of jumping straight to the
  // edit form — editing is a deliberate action from inside that page now.
  async function openDetail(p: Product) {
    setViewing(p);
    if (isManager && !insights.has(p.id)) {
      const map = await fetchProductInsights(supabaseBrowser(), [p.id], rangeInstants(insightRange));
      setInsights((prev) => new Map([...prev, ...map]));
    }
  }

  return (
    <div className="p-4 md:p-6 max-w-[1600px] mx-auto">
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <h1 className="text-large-title font-bold">{t("nav.products")}</h1>
        <div className="flex items-center gap-4 flex-wrap">
          {isManager && (
            <ImportCsvButton
              endpoint="/api/products/import"
              onImported={reload}
              askStockMode
              aliases={PRODUCT_ALIASES}
              sample={{
                // Header labels match your Articles & Stock V5.0.xlsx STOCK
                // sheet exactly, so that sheet (or a copy of it) can be
                // uploaded as-is — no reformatting needed.
                filename: "products_sample.csv",
                headers: PRODUCT_SAMPLE_HEADERS,
            example: PRODUCT_SAMPLE_EXAMPLE,
              }}
            />
          )}
        {isManager && <ExportLink type="products" />}
          {/* A supplier invoice read straight into the catalogue, so a
              delivery of new lines doesn't have to be typed twice. */}
          {isManager && <ScanArticlesButton onAdded={reload} isAdmin={user.role === "admin"} />}
          {isManager && (
            <Button tier="primary" onClick={() => setEditing("new")} className="flex items-center gap-1.5">
              <Plus size={16} /> {t("products.addProduct")}
            </Button>
          )}
        </div>
      </div>

      {isManager && <ProductsSummary refreshKey={summaryKey} />}

      <div className="flex items-center gap-2 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={15} className="absolute start-3 top-1/2 -translate-y-1/2 text-secondary" />
          <input
            className="w-full ps-9 pe-3.5 py-2.5 rounded-card border border-hairline bg-surface text-subhead outline-none focus:border-accent"
            placeholder={t("products.searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <BarcodeScanButton onScan={(value) => setSearch(value)} />
        <button
          onClick={() => {
            setSelecting((v) => !v);
            setSelected([]);
          }}
          aria-pressed={selecting}
          className={`px-3 py-2 rounded-card border text-caption font-semibold whitespace-nowrap transition-colors ${
            selecting ? "bg-accent text-white border-accent" : "border-hairline text-secondary hover:text-primary"
          }`}
        >
          {selecting ? t("common.cancel") : t("products.select")}
        </button>
        {isManager && (
          <PinnableOptionsButton
            options={SORT_OPTIONS}
            active={sortKey}
            pinned={pinnedSorts}
            onSelect={(key) => setSortKey(key as SortKey)}
            onTogglePin={(key) =>
              updatePrefs({
                pinnedProductSort: pinnedSorts.includes(key)
                  ? pinnedSorts.filter((k) => k !== key)
                  : [...pinnedSorts, key],
              })
            }
          />
        )}
        {isManager && SOLD_SORTS.includes(sortKey) && (
          <div className="flex items-center gap-1.5">
            <DateRangePicker range={insightRange} onChange={changeInsightRange} presets={SOLD_RANGE_PRESETS} />
            {soldLoading && <span className="text-caption text-secondary">{t("products.soldLoading")}</span>}
          </div>
        )}
        {isManager && (
          <AdjustViewPopover
            activeColumns={activeColumns}
            activeViewKey={preferences.productColumns ? undefined : activeView.key}
            customViews={customViews}
            insightRange={insightRange}
            onChangeInsightRange={changeInsightRange}
            onSelectView={(v) => updatePrefs({ productView: v.key, productColumns: v.columns })}
            onToggleColumn={(col) =>
              updatePrefs({
                productColumns: activeColumns.includes(col)
                  ? activeColumns.filter((c) => c !== col)
                  : [...activeColumns, col],
              })
            }
            onSaveCustom={(name) => {
              const key = `custom-${Date.now()}`;
              const next = [...customViews, { key, label: name, columns: activeColumns }];
              updatePrefs({ productCustomViews: next, productView: key, productColumns: undefined });
            }}
            onDeleteCustom={(key) => {
              const next = customViews.filter((v) => v.key !== key);
              const patch: Partial<typeof preferences> = { productCustomViews: next };
              if (preferences.productView === key) patch.productView = undefined;
              updatePrefs(patch);
            }}
          />
        )}
        <SegmentedControl
          layoutId="products-view-mode"
          value={view}
          onChange={setView}
          segments={VIEW_MODES.map(({ key, label, icon: Icon }) => ({
            key,
            title: t("products.viewModeTitle", { label }),
            icon: <Icon size={16} />,
          }))}
        />
      </div>

      {isManager && pinnedSorts.length > 0 && (
        <div className="flex items-center gap-2 mb-4 flex-wrap">
          {SORT_OPTIONS.filter((s) => pinnedSorts.includes(s.key)).map((s) => (
            <button
              key={s.key}
              onClick={() => setSortKey(s.key)}
              className={`px-3.5 py-1.5 rounded-card border text-caption font-medium transition ${
                sortKey === s.key ? "bg-accent text-white border-accent" : "border-hairline text-secondary"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}

      {view === "photos" ? (
        // Browses the Drive folder tree itself, the way the phone's
        // PhotoBrowserView does. It is not driven by the catalogue list —
        // hence its own loading/empty handling and its own search box — but
        // what it picks goes into the same NewOrderSheet the other views use.
        <DrivePhotoBrowser onStartOrder={(picked) => setOrderFrom(picked)} />
      ) : loading ? (
        <SkeletonList rows={6} />
      ) : visibleProducts.length === 0 ? (
        <EmptyState icon={Package} title={t("products.noneFound")} />
      ) : view === "gallery" && galleryCategory === null && galleryFolders.length > 0 ? (
        // §iPhone mockup: Gallery opens on a grid of category folders,
        // three across on a phone. Tapping one drills into its products.
        <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {galleryFolders.map((f) => (
            <button
              key={f.name}
              onClick={() => setGalleryCategory(f.name)}
              className="flex flex-col items-center gap-1.5 group"
            >
              <div className="w-full aspect-square rounded-card bg-canvas border border-hairline grid place-items-center text-secondary group-hover:border-accent/50 group-hover:text-accent transition">
                <Folder size={40} strokeWidth={1.5} />
              </div>
              <span className="text-caption font-semibold text-center leading-tight line-clamp-2">
                {f.name}
              </span>
              <span className="text-[10px] text-secondary tabular-nums -mt-1">{f.count}</span>
            </button>
          ))}
        </div>
      ) : view === "gallery" ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {galleryCategory !== null && (
            <button
              onClick={() => setGalleryCategory(null)}
              className="sm:col-span-2 flex items-center gap-1.5 text-subhead font-semibold text-accent -mb-1 self-start"
            >
              <ChevronLeft size={16} /> {t("products.allCategories")}
            </button>
          )}
          {galleryProducts.map((p) => (
            <button
              key={p.id}
              onClick={() => openDetail(p)}
              className="text-left bg-surface border border-hairline rounded-card overflow-hidden hover:border-accent/50 transition flex"
            >
              <div className="w-36 h-36 bg-canvas relative shrink-0">
                <img
                  src={`/api/product-photo?sku=${encodeURIComponent(p.sku)}&w=288`}
                  alt={p.name}
                  className="w-full h-full object-cover"
                  onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <div className="p-4 flex flex-col justify-center min-w-0">
                <div className="text-caption font-semibold text-secondary">{p.sku}</div>
                <div className="text-headline font-semibold truncate">{p.name}</div>
                {(p.brand || p.category) && (
                  <div className="text-caption text-secondary truncate mt-0.5">
                    {[p.brand, p.category].filter(Boolean).join(" · ")}
                  </div>
                )}
                <div className="text-title font-bold tabular-nums mt-2">{formatAed(p.price)}</div>
                {isManager && p.stock_on_hand != null && (
                  <div className="text-caption text-secondary tabular-nums mt-1">{t("products.sohWithColon", { value: p.stock_on_hand })}</div>
                )}
                {isManager && (overseas.get(p.id) ?? 0) > 0 && (
                  <div className="text-caption text-secondary tabular-nums">
                    {t("countryStock.overseasWithColon", { n: overseas.get(p.id) ?? 0 })}
                  </div>
                )}
                {isManager && (
                  <ExtraFieldsLine product={p} columns={activeColumns} insight={insights.get(p.id)} insightRange={insightRange} />
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="bg-surface border border-hairline rounded-card overflow-x-auto">
          <table className="w-full text-subhead">
            <thead>
              <tr className="text-caption text-secondary uppercase text-left border-b border-hairline">
                {selecting && (
                  <th className="ps-4 py-3 font-medium">
                    <input
                      type="checkbox"
                      aria-label={t("products.selectAllOnPage")}
                      checked={pagedProducts.length > 0 && pagedProducts.every((p) => selected.includes(p.id))}
                      onChange={(e) =>
                        setSelected(
                          e.target.checked
                            ? // Add this page to whatever is already picked, so
                              // paging through does not lose earlier choices.
                              [...new Set([...selected, ...pagedProducts.map((p) => p.id)])]
                            : selected.filter((id) => !pagedProducts.some((p) => p.id === id))
                        )
                      }
                    />
                  </th>
                )}
                <th className="px-4 py-3 font-medium">{t("products.sku")}</th>
                <th className="px-4 py-3 font-medium">{t("products.name")}</th>
                <th className="px-4 py-3 font-medium text-right tabular-nums whitespace-nowrap">{t("products.price")}</th>
                {/* Managers reach stock through their configurable columns;
                    everyone else gets it here, because knowing whether there
                    is any is not a manager-only concern. */}
                {!isManager && (
                  <th className="px-4 py-3 font-medium text-right tabular-nums whitespace-nowrap">{t("products.stock")}</th>
                )}
                {isManager &&
                  activeColumns.map((col) => (
                    <th key={col} className="px-4 py-3 font-medium text-right tabular-nums whitespace-nowrap">
                      {columnLabel(col, insightRange)}
                    </th>
                  ))}
                {isManager && <th className="px-4 py-3 font-medium text-right" aria-label={t("common.edit")} />}
              </tr>
            </thead>
            <tbody>
              {pagedProducts.map((p) => {
                const isExpanded = expandedId === p.id;
                const insight = insights.get(p.id);
                const figures = resolveProductFigures(p, insight);
                return (
                  <Fragment key={p.id}>
                    <tr
                      className="border-b border-hairline last:border-0 hover:bg-black/[0.02] dark:hover:bg-white/[0.03] cursor-pointer"
                      onClick={() => (selecting ? toggleSelected(p.id) : toggleExpand(p))}
                    >
                      {selecting && (
                        <td className="ps-4 py-3">
                          <input
                            type="checkbox"
                            checked={selected.includes(p.id)}
                            onChange={() => toggleSelected(p.id)}
                            onClick={(e) => e.stopPropagation()}
                            aria-label={t("products.selectSku", { sku: p.sku })}
                          />
                        </td>
                      )}
                      <td className="px-4 py-3 font-medium whitespace-nowrap">{p.sku}</td>
                      <td className="px-4 py-3">{p.name}</td>
                      <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">{formatAed(p.price)}</td>
                      {!isManager && (
                        <td className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                          {p.stock_on_hand ?? t("common.notSet")}
                        </td>
                      )}
                      {isManager &&
                        activeColumns.map((col) => (
                          <td key={col} className="px-4 py-3 text-right tabular-nums whitespace-nowrap">
                            {renderProductColumn(p, col, insight)}
                            {col === "stock_on_hand" && (overseas.get(p.id) ?? 0) > 0 && (
                              <div className="text-caption text-secondary">
                                {t("countryStock.overseas", { n: overseas.get(p.id) ?? 0 })}
                              </div>
                            )}
                          </td>
                        ))}
                      {isManager && (
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setEditing(p);
                            }}
                            className="text-secondary hover:text-accent"
                            aria-label={t("products.editProduct")}
                          >
                            <Pencil size={14} />
                          </button>
                        </td>
                      )}
                    </tr>
                    {isExpanded && (
                      <tr className="bg-canvas border-b border-hairline last:border-0">
                        <td
                          // SKU, name, price, then either the manager's
                          // configurable columns plus the edit cell, or the
                          // stock column everyone else gets. The tick column
                          // counts too while selecting.
                          colSpan={
                            (isManager ? 4 + activeColumns.length : 4) + (selecting ? 1 : 0)
                          }
                          className="px-4 py-3"
                        >
                          {p.brand && (
                            <div className="text-caption text-secondary mb-2">{t("products.brandWithValue", { value: p.brand })}</div>
                          )}
                          {p.category && (
                            <div className="text-caption text-secondary mb-2">{t("products.categoryWithValue", { value: p.category })}</div>
                          )}
                          {p.rack_location && (
                            <div className="text-caption text-secondary mb-2">{t("products.rackWithValue", { value: p.rack_location })}</div>
                          )}
                          {isManager && (
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                              <ExpandStat label={t("products.vacLandingCost")} value={figures.vac != null ? formatAed(figures.vac) : t("common.notSet")} />
                              <ExpandStat label={t("products.vacChinaYen")} value={figures.vacChina != null ? `¥${figures.vacChina.toFixed(2)}` : t("common.notSet")} />
                              <ExpandStat label={t("products.sadDaysSinceArrival")} value={figures.sad != null ? t("products.daysShort", { days: figures.sad }) : t("common.notSet")} />
                              <ExpandStat label={t("products.shdDaysOfCover")} value={figures.shd != null ? t("products.daysShort", { days: figures.shd.toFixed(0) }) : t("common.notSet")} />
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Paging belongs to the catalogue list; the Drive browser pages its
          own folders. */}
      {view !== "photos" && <Pagination {...pager} noun={t("products.nounPlural")} />}

      {isManager && editing && (
        <ProductEditor
          // Without a key React reuses the same instance when you go from
          // editing a product straight to "Add product", so the useState
          // initializers never re-run and the new-product form opens
          // prefilled with the previous product's data.
          key={editing === "new" ? "new" : editing.id}
          product={editing === "new" ? null : editing}
          isAdmin={user.role === "admin"}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
          // Sharing stock is written the moment it's picked, not on Save, so
          // the list behind the sheet is refreshed straight away — Cancel
          // afterwards must not leave it showing the old grouping.
          onLinksChanged={reload}
        />
      )}

      {/* Sits above the list while picking, so the count and the way out are
          always in reach rather than at the bottom of 1,300 rows. */}
      {/* Hidden in the Drive browser, which puts its own picked-photo bar in
          the same place — two bars would sit on top of each other. */}
      {view !== "photos" && selecting && selected.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pointer-events-none">
          <div className="max-w-[1600px] mx-auto flex justify-center">
            <div className="pointer-events-auto flex items-center gap-4 px-4 py-3 rounded-full shadow-overlay bg-surface border border-hairline">
              <span className="text-subhead font-semibold tabular-nums">
                {t("products.nSelected", { n: selected.length })}
              </span>
              <button
                onClick={() => setSelected([])}
                className="text-caption text-secondary hover:text-primary"
              >
                {t("products.clear")}
              </button>
              <button
                onClick={() => {
                  const picked = products.filter((p) => selected.includes(p.id));
                  if (picked.length === 0) return;
                  setOrderFrom(picked);
                }}
                className="px-4 py-2 rounded-full bg-accent text-white text-caption font-semibold"
              >
                {t("products.startOrder")}
              </button>
            </div>
          </div>
        </div>
      )}

      {orderFrom && (
        <NewOrderSheet
          user={user}
          initialProducts={orderFrom}
          onClose={() => setOrderFrom(null)}
          onCreated={() => {
            setOrderFrom(null);
            setSelecting(false);
            setSelected([]);
          }}
        />
      )}

      {viewing && (
        <ProductDetailSheet
          key={viewing.id}
          product={viewing}
          insight={insights.get(viewing.id)}
          isManager={isManager}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditing(viewing);
            setViewing(null);
          }}
        />
      )}

    </div>
  );
}

function ReadOnlyField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="px-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead tabular-nums text-secondary">
        {value}
      </div>
    </div>
  );
}

// A figure that computes itself unless the manager types one. Empty means
// "use the computed value", and the computed value is shown as the
// placeholder so it's clear what you'd be overriding.
function OverrideField({
  label,
  value,
  derived,
  suffix,
  onChange,
}: {
  label: string;
  value: string;
  derived: string | null;
  suffix?: string;
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <div className="relative">
        <TextInput
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={value}
          placeholder={derived ?? t("common.notSet")}
          onChange={(e) => onChange(e.target.value)}
        />
        {suffix && (
          <span className="absolute end-3 top-1/2 -translate-y-1/2 text-caption text-secondary pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      <p className="text-caption text-secondary mt-1">
        {value.trim() !== ""
          ? derived
            ? t("products.overridingComputed", { value: derived })
            : t("products.overriding")
          : derived
            ? t("products.computedValue", { value: derived })
            : t("products.notEnoughHistory")}
      </p>
    </div>
  );
}

function ProductEditor({
  product,
  isAdmin,
  onClose,
  onSaved,
  onLinksChanged,
}: {
  product: Product | null;
  isAdmin: boolean;
  onClose: () => void;
  onSaved: () => void;
  onLinksChanged: () => void;
}) {
  const [form, setForm] = useState({
    sku: product?.sku ?? "",
    name: product?.name ?? "",
    category: product?.category ?? "",
    brand: product?.brand ?? "",
    price: product?.price ?? 0,
    cost: product?.cost ?? 0,
    default_qty: product?.default_qty ?? 12,
    rack_location: product?.rack_location ?? "",
    barcode: product?.barcode ?? "",
    stock_on_hand: product?.stock_on_hand ?? 0,
    is_active: product?.is_active ?? true,
    // The Extra section. Everything but the bottle cleansers is made in
    // China (owner, 2026-12-25), so a new product starts there.
    supplier: product?.supplier ?? "",
    country_of_origin: product ? (product.country_of_origin ?? "") : t("products.countryOfOriginDefault"),
    carton_qty: product?.carton_qty != null ? String(product.carton_qty) : "",
    carton_cbm: product?.carton_cbm != null ? String(product.carton_cbm) : "",
    carton_weight_kg: product?.carton_weight_kg != null ? String(product.carton_weight_kg) : "",
    hs_code: product?.hs_code ?? "",
    // Blank string = "no override, keep computing it".
    vac_override: product?.vac_override != null ? String(product.vac_override) : "",
    vac_china_override: product?.vac_china_override != null ? String(product.vac_china_override) : "",
    stock_arrival_date: product?.stock_arrival_date ?? "",
    stock_holding_days_override:
      product?.stock_holding_days_override != null ? String(product.stock_holding_days_override) : "",
  });
  const [saving, setSaving] = useState(false);
  // A new article needs a cost, and an article that has one keeps it
  // (lib/articleCost.ts). A manager is stopped at the field; an admin is asked
  // once, below the price, and may go ahead. An article with no cost yet is
  // edited as before.
  const guardsCost = !product || hasCost(product.cost);
  const [costError, setCostError] = useState(false);
  const [askNoCost, setAskNoCost] = useState(false);
  // §Products: "when adding a new image during product creation, the
  // Additional Details section doesn't show — should follow the design."
  // The photo is uploaded on save (it's filed in Drive under the SKU, so it
  // needs the final SKU). Additional Details is always shown.
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [brands, setBrands] = useState<string[]>([]);
  const [suppliers, setSuppliers] = useState<string[]>([]);
  // VAC / VAC (China) / stock arrival + holding days are computed from
  // purchase history (purchases.landing_cost / china_cost / grn_date) and
  // stock ÷ avg monthly sold. `insight` is that computed baseline — it's
  // shown as the placeholder behind each override box so you can see what
  // you'd be replacing.
  const [insight, setInsight] = useState<ProductInsight | null>(null);
  // Shared stock. `members` is every other product on this product's shelf;
  // `catalogue` is what the search box below picks from. Linking writes at
  // once (it touches two rows and the database adopts the figure), so it is
  // not part of the form that Save sends.
  const [catalogue, setCatalogue] = useState<Product[]>([]);
  const [members, setMembers] = useState<StockGroupMember[]>([]);
  const [linkSearch, setLinkSearch] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  // Combo (RUN-ME-39): the products this one is a set of, how many of each
  // (RUN-ME-40), and the combos this one is a part of. Written at once, like
  // shared stock.
  const [comboParts, setComboParts] = useState<ComboPart[]>([]);
  const [partOf, setPartOf] = useState<StockGroupMember[]>([]);
  const [comboReady, setComboReady] = useState(false);
  const [comboQuantities, setComboQuantities] = useState(false);
  const [comboSearch, setComboSearch] = useState("");
  const [comboBusy, setComboBusy] = useState(false);
  // What the combo costs — its parts' costs × their quantities, added up
  // (RUN-ME-43). While the product carries that figure the cost box is not
  // typed: the database sets it. null (a part with no cost yet, or RUN-ME-43
  // not run) leaves the box as it was. A combo made before RUN-ME-43 keeps
  // the cost it had (owner, 2026-11-15: "leave them, don't change the
  // cost"), so opening one does not put the total into the form; its box
  // stays typeable until its parts or their costs next change.
  const [comboCost, setComboCost] = useState<number | null>(null);
  const isCombo = comboParts.length > 0;
  const costWorkedOut = isCombo && comboCost != null && Math.abs(Number(form.cost) - comboCost) < 0.000001;

  function takeComboCost(next: number | null) {
    setComboCost(next);
    if (next != null) setForm((f) => ({ ...f, cost: next }));
  }

  // A combo is a shelf (RUN-ME-39): linking this product to a combo's SKU,
  // or taking it off one, changes what it is made of — so this is re-read
  // after every shared-stock change as well as on open.
  const reloadCombo = useCallback(() => {
    if (!product) return;
    fetchCombo(product.id)
      .then((c) => {
        setComboParts(c.parts);
        setPartOf(c.partOf);
        setComboReady(c.ready);
        setComboQuantities(c.quantities);
        setComboCost(c.parts.length > 0 ? c.comboCost : null);
      })
      .catch(() => {});
  }, [product]);

  useEffect(() => {
    reloadCombo();
  }, [reloadCombo]);

  // Again after stock is received, so the new GRN shows.
  const loadInsight = useCallback(() => {
    if (!product) return;
    fetchProductInsights(supabaseBrowser(), [product.id], rangeInstants(presetToRange(90)))
      .then((m) => setInsight(m.get(product.id) ?? null))
      .catch(() => {});
  }, [product]);

  useEffect(() => {
    const supabase = supabaseBrowser();
    fetchProducts(supabase, {})
      .then((all) => {
        setCatalogue(all);
        setCategories([...new Set(all.map((p) => p.category).filter(Boolean) as string[])].sort());
        setBrands([...new Set(all.map((p) => p.brand).filter(Boolean) as string[])].sort());
        setSuppliers([...new Set(all.map((p) => p.supplier).filter(Boolean) as string[])].sort());
      })
      .catch(() => {});
    if (product) {
      loadInsight();
      if (product.stock_group_id) {
        fetchProducts(supabase, { stockGroupId: product.stock_group_id, activeOnly: false })
          .then((group) => setMembers(group.filter((p) => p.id !== product.id)))
          .catch(() => {});
      }
    }
  }, [product, loadInsight]);

  // Candidates to put under this stock: anything in the catalogue that is
  // not this product and not already on the shelf. Capped so the sheet
  // stays a sheet and not a second product list.
  const linkCandidates = useMemo(() => {
    const term = linkSearch.trim().toLowerCase();
    if (!term || !product) return [];
    const taken = new Set([product.id, ...members.map((m) => m.id)]);
    return catalogue
      .filter((p) => !taken.has(p.id))
      .filter((p) => p.sku.toLowerCase().includes(term) || p.name.toLowerCase().includes(term))
      .slice(0, 8);
  }, [linkSearch, catalogue, members, product]);

  // The picked product joins THIS product's stock and takes this product's
  // figure — "add another product under the same shared stock". Shown at
  // once, taken back if the write fails.
  async function addUnderThisStock(picked: Product) {
    if (!product || linkBusy) return;
    const before = members;
    // Shown at once, taken back if the server refuses.
    // The shelf keeps the higher of the two figures (RUN-ME-39) — or, on a
    // combo shelf, the combo's own, which the server's answer confirms.
    const shelfFigure = isCombo
      ? product.stock_on_hand
      : product.stock_on_hand == null
        ? picked.stock_on_hand
        : picked.stock_on_hand == null
          ? product.stock_on_hand
          : Math.max(product.stock_on_hand, picked.stock_on_hand);
    setMembers([...before, { id: picked.id, sku: picked.sku, stock_on_hand: shelfFigure }]);
    setLinkSearch("");
    setLinkBusy(true);
    try {
      // Whatever `picked` already shares stock with joins too: the answer
      // lists the whole merged shelf (RUN-ME-39 link_stock).
      const result = await linkStock(picked.id, product.id);
      setMembers(result.members.filter((m) => m.id !== product.id));
      // This product's figure may have gone up to the shelf's. The form
      // still holds the one it opened with, and Save writes it — which would
      // put the shelf back to the lower figure. Take the shelf's.
      const self = result.members.find((m) => m.id === product.id);
      if (self) setForm((f) => ({ ...f, stock_on_hand: self.stock_on_hand ?? 0 }));
      // Every SKU on the shelf now carries one cost (RUN-ME-43): this
      // product's, unless it had none or the shelf is a combo. Take it, so
      // Save does not write the form's old figure over the whole shelf.
      if (result.cost != null) setForm((f) => ({ ...f, cost: result.cost ?? f.cost }));
      reloadCombo();
      onLinksChanged();
    } catch (e) {
      setMembers(before);
      toast.error(e instanceof Error ? e.message : t("products.shareStockFailed"));
    } finally {
      setLinkBusy(false);
    }
  }

  // Taking a product off the shelf: it keeps today's figure and counts on
  // its own from here. `id` may be this product itself, which clears the
  // whole list from this side.
  async function takeOffThisStock(id: string) {
    if (!product || linkBusy) return;
    const before = members;
    setMembers(id === product.id ? [] : before.filter((m) => m.id !== id));
    setLinkBusy(true);
    try {
      await unlinkStock(id);
      reloadCombo();
      onLinksChanged();
    } catch (e) {
      setMembers(before);
      toast.error(e instanceof Error ? e.message : t("products.stopSharingStockFailed"));
    } finally {
      setLinkBusy(false);
    }
  }

  // Candidates for the combo: not this product, not already in it, not a SKU
  // sharing its stock. The server refuses a combo inside a combo.
  const comboCandidates = useMemo(() => {
    const term = comboSearch.trim().toLowerCase();
    if (!term || !product) return [];
    const taken = new Set([product.id, ...comboParts.map((p) => p.id), ...members.map((m) => m.id)]);
    return catalogue
      .filter((p) => !taken.has(p.id))
      .filter((p) => p.sku.toLowerCase().includes(term) || p.name.toLowerCase().includes(term))
      .slice(0, 8);
  }, [comboSearch, catalogue, comboParts, members, product]);

  async function changeComboPart(part: ComboPart, adding: boolean) {
    if (!product || comboBusy) return;
    const before = comboParts;
    const beforeStock = form.stock_on_hand;
    const next = adding ? [...before, part] : before.filter((p) => p.id !== part.id);
    // Shown at once, taken back if the write fails.
    setComboParts(next);
    if (next.length > 0) setForm((f) => ({ ...f, stock_on_hand: comboSets(next) ?? f.stock_on_hand }));
    setComboSearch("");
    setComboBusy(true);
    try {
      const result = adding
        ? await addComboPart(product.id, part.id)
        : await removeComboPart(product.id, part.id);
      setComboParts(result.parts);
      if (result.comboStock != null) setForm((f) => ({ ...f, stock_on_hand: result.comboStock ?? 0 }));
      takeComboCost(result.parts.length > 0 ? result.comboCost : null);
      onLinksChanged();
    } catch (e) {
      setComboParts(before);
      setForm((f) => ({ ...f, stock_on_hand: beforeStock }));
      toast.error(
        e instanceof Error ? e.message : t(adding ? "products.comboAddFailed" : "products.comboRemoveFailed")
      );
    } finally {
      setComboBusy(false);
    }
  }

  // − and + on a part (RUN-ME-40): how many of it go into one set. Shown at
  // once; taps on the same part are gathered for a moment and the final
  // number is written, so tapping + three times is one write, not three.
  // A refused write puts the part back to its last saved number.
  const qtyTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pendingQty = useRef(new Map<string, number>());
  const savedQty = useRef(new Map<string, number>());
  const qtySeq = useRef(0);

  async function sendComboQty(partId: string, qty: number) {
    if (!product) return;
    qtyTimers.current.delete(partId);
    const seq = ++qtySeq.current;
    try {
      const result = await setComboPartQty(product.id, partId, qty);
      savedQty.current.delete(partId);
      // Only the newest answer, and only once nothing else is waiting, so a
      // slow reply cannot put back a number the owner has already changed.
      if (seq === qtySeq.current && qtyTimers.current.size === 0) {
        setComboParts(result.parts);
        if (result.comboStock != null) setForm((f) => ({ ...f, stock_on_hand: result.comboStock ?? 0 }));
        takeComboCost(result.parts.length > 0 ? result.comboCost : null);
      }
      onLinksChanged();
    } catch (e) {
      const saved = savedQty.current.get(partId);
      savedQty.current.delete(partId);
      if (saved != null) {
        setComboParts((parts) => {
          const next = parts.map((p) => (p.id === partId ? { ...p, qty: saved } : p));
          setForm((f) => ({ ...f, stock_on_hand: comboSets(next) ?? f.stock_on_hand }));
          return next;
        });
      }
      toast.error(e instanceof Error ? e.message : t("products.comboQtyFailed"));
    }
  }

  // Closing the sheet straight after a tap still writes it.
  const sendComboQtyRef = useRef(sendComboQty);
  sendComboQtyRef.current = sendComboQty;
  useEffect(() => {
    const timers = qtyTimers.current;
    const pending = pendingQty.current;
    return () => {
      for (const [partId, timer] of [...timers]) {
        clearTimeout(timer);
        const qty = pending.get(partId);
        pending.delete(partId);
        if (qty != null) void sendComboQtyRef.current(partId, qty);
      }
    };
  }, []);

  function stepComboQty(part: ComboPart, delta: number) {
    if (!product) return;
    const qty = Math.min(COMBO_MAX_QTY, Math.max(1, part.qty + delta));
    if (qty === part.qty) return;
    if (!savedQty.current.has(part.id)) savedQty.current.set(part.id, part.qty);
    const next = comboParts.map((p) => (p.id === part.id ? { ...p, qty } : p));
    setComboParts(next);
    setForm((f) => ({ ...f, stock_on_hand: comboSets(next) ?? f.stock_on_hand }));
    clearTimeout(qtyTimers.current.get(part.id));
    pendingQty.current.set(part.id, qty);
    qtyTimers.current.set(
      part.id,
      setTimeout(() => {
        pendingQty.current.delete(part.id);
        void sendComboQty(part.id, qty);
      }, 400)
    );
  }

  const grossProfit = (Number(form.price) || 0) - (Number(form.cost) || 0);
  const grossProfitPct = Number(form.price) > 0 ? Math.round((grossProfit / Number(form.price)) * 100) : 0;
  // Derived baseline only — the typed override lives in form state, so this
  // deliberately passes no override, and goes through the shared resolver so
  // its units can't drift from the list's again.
  const stockHoldingDays = resolveProductFigures(
    { stock_on_hand: Number(form.stock_on_hand) },
    insight ?? undefined
  ).shd;

  // The GRNs behind the stock and the date in the form, as they stand now. Not
  // for a combo: its stock is its parts'.
  const grn =
    product && insight && comboReady && !isCombo
      ? resolveProductFigures(
          { stock_on_hand: Number(form.stock_on_hand), stock_arrival_date: form.stock_arrival_date || null },
          insight
        ).grn
      : null;
  const beforeGrns = grn && grn.batches.some((b) => b.received != null)
    ? (grn.batches.find((b) => b.received == null)?.left ?? 0)
    : 0;

  function choosePhoto(file: File) {
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
  }

  async function save(confirmNoCost = false) {
    if (guardsCost && !hasCost(form.cost) && !confirmNoCost) {
      if (isAdmin) {
        setAskNoCost(true);
      } else {
        setCostError(true);
        document.getElementById("product-cost")?.focus();
      }
      return;
    }
    setAskNoCost(false);
    setSaving(true);
    const supabase = supabaseBrowser();
    try {
      // An empty override box means "clear it, go back to computing this",
      // which is a real null write — not a field to omit.
      const num = (v: string) => (v.trim() === "" ? null : Number(v));
      const payload = {
        ...form,
        category: form.category || null,
        brand: form.brand.trim() || null,
        vac_override: num(form.vac_override),
        vac_china_override: num(form.vac_china_override),
        stock_arrival_date: form.stock_arrival_date || null,
        stock_holding_days_override: num(form.stock_holding_days_override),
        supplier: form.supplier.trim() || null,
        country_of_origin: form.country_of_origin.trim() || null,
        carton_qty: num(form.carton_qty),
        carton_cbm: num(form.carton_cbm),
        carton_weight_kg: num(form.carton_weight_kg),
        hs_code: form.hs_code.trim() || null,
      };
      const result = product
        ? await updateProduct(supabase, product.id, payload, { confirmNoCost })
        : await createProduct(supabase, payload, { confirmNoCost });
      if (result?.overridesDropped) {
        toast.error(t("products.overridesDropped"));
      }
      if (result?.brandDropped) toast.error(t("products.brandDropped"));
      if (result?.extrasDropped) toast.error(t("products.extrasDropped"));

      if (photo) {
        const body = new FormData();
        body.set("photo", photo);
        body.set("sku", form.sku.trim());
        const res = await fetch("/api/products/upload-photo", { method: "POST", body });
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          // The product itself saved fine — surface the photo failure
          // without pretending the whole save failed.
          toast.error(
            t("products.photoUploadFailed", { error: data.error ?? t("products.unknownErrorLower") })
          );
        }
      }
      onSaved();
    } catch (e) {
      toast.error(friendlyError(e, product ? t("products.updateFailed") : t("products.createFailed")));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open
      onClose={onClose}
      title={product ? t("products.editProduct") : t("products.addProduct")}
      footer={
        <>
          <Button tier="plain" onClick={onClose}>{t("common.cancel")}</Button>
          <Button tier="primary" onClick={() => save()} disabled={saving || !form.sku || !form.name}>
            {saving ? t("common.saving") : t("common.save")}
          </Button>
        </>
      }
    >
      <Label>{t("products.photo")}</Label>
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) choosePhoto(f);
        }}
      />
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => photoInputRef.current?.click()}
          className="w-20 h-20 rounded-card border border-dashed border-hairline grid place-items-center overflow-hidden shrink-0 hover:border-accent/50 transition-colors"
          aria-label={photoPreview ? t("products.changePhoto") : t("products.addPhoto")}
        >
          {photoPreview ? (
            <img src={photoPreview} alt="" className="w-full h-full object-cover" />
          ) : product ? (
            <img
              src={`/api/product-photo?sku=${encodeURIComponent(product.sku)}&w=256`}
              alt=""
              className="w-full h-full object-cover"
              onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
            />
          ) : (
            <Plus size={18} className="text-secondary" />
          )}
        </button>
        <div className="text-caption text-secondary">
          {photo ? photo.name : t("products.photoHint")}
        </div>
      </div>

      {/* Card 1 — identity. Category sits here in the mockup, not down in
          Additional Details, and offers the existing categories. */}
      <div className="mt-4">
        <Label>{t("products.sku")}</Label>
        <TextInput value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} />
        <Label>{t("products.description")}</Label>
        <TextInput value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("products.category")}</Label>
            <input
              list="product-categories"
              className="w-full px-3.5 py-2.5 rounded-card border border-hairline bg-surface text-subhead outline-none focus:border-accent"
              placeholder={t("products.categoryPlaceholder")}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
            <datalist id="product-categories">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>
          <div>
            <Label>{t("products.brand")}</Label>
            <input
              list="product-brands"
              className="w-full px-3.5 py-2.5 rounded-card border border-hairline bg-surface text-subhead outline-none focus:border-accent"
              placeholder={t("products.brandPlaceholder")}
              aria-label={t("products.brand")}
              value={form.brand}
              onChange={(e) => setForm({ ...form, brand: e.target.value })}
            />
            <datalist id="product-brands">
              {brands.map((b) => (
                <option key={b} value={b} />
              ))}
            </datalist>
          </div>
        </div>
      </div>

      {/* Card 2 — Details */}
      <div className="mt-5 pt-4 border-t border-hairline">
        <div className="text-headline font-bold mb-2">{t("products.details")}</div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("products.priceAed")}</Label>
            <TextInput type="number" value={form.price} onChange={(e) => setForm({ ...form, price: Number(e.target.value) })} />
          </div>
          <div>
            <Label>{t("products.costAed")}</Label>
            {/* A combo's cost is its parts' total and is not typed: the
                database sets it (RUN-ME-43). */}
            <TextInput
              id="product-cost"
              type="number"
              value={form.cost}
              readOnly={costWorkedOut}
              aria-readonly={costWorkedOut || undefined}
              aria-invalid={costError || undefined}
              aria-describedby={
                costError
                  ? "product-cost-error"
                  : costWorkedOut
                    ? "combo-cost-hint"
                    : members.length > 0
                      ? "shared-cost-hint"
                      : undefined
              }
              className={`tabular-nums${costError ? " !border-[--status-danger]" : ""}`}
              onChange={(e) => {
                if (costWorkedOut) return;
                setForm({ ...form, cost: Number(e.target.value) });
                setCostError(false);
                setAskNoCost(false);
              }}
            />
            {costError && (
              <p id="product-cost-error" role="alert" className="text-caption text-[--status-danger] mt-1">
                {product ? t("products.costCantBeClearedHint") : t("products.costRequiredHint")}
              </p>
            )}
            {!costError && costWorkedOut && (
              <p id="combo-cost-hint" className="text-caption text-secondary mt-1">
                {t("products.comboStockHint")}
              </p>
            )}
            {!costError && !costWorkedOut && members.length > 0 && (
              <p id="shared-cost-hint" className="text-caption text-secondary mt-1">
                {t("products.sharedCostHint")}
              </p>
            )}
          </div>
        </div>
        {askNoCost && (
          <div
            role="alertdialog"
            aria-live="polite"
            className="mt-2 rounded-card border border-[--status-warning] bg-[--status-warning]/10 p-3"
          >
            <p className="text-subhead font-semibold">{t("products.noCostTitle")}</p>
            <p className="text-caption text-secondary mt-1">{t("products.noCostBody")}</p>
            <div className="flex items-center justify-end gap-2 mt-2.5">
              <Button tier="plain" type="button" className="min-h-11" disabled={saving} onClick={() => setAskNoCost(false)}>
                {t("common.cancel")}
              </Button>
              <Button tier="primary" type="button" className="min-h-11" disabled={saving} onClick={() => save(true)}>
                {t("products.noCostConfirm")}
              </Button>
            </div>
          </div>
        )}
        {/* Computed from price − cost, with its margin on the right, as drawn. */}
        <Label>{t("products.grossProfit")}</Label>
        <div className="flex items-center justify-between px-3.5 py-2.5 rounded-card border border-hairline bg-canvas">
          <span className="text-subhead tabular-nums">{grossProfit.toFixed(2)}</span>
          <span className="text-subhead text-secondary tabular-nums">{grossProfitPct}%</span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("products.defaultQuantity")}</Label>
            <TextInput type="number" value={form.default_qty} onChange={(e) => setForm({ ...form, default_qty: Number(e.target.value) })} />
          </div>
          <div>
            <Label>{t("products.stockOnHand")}</Label>
            {/* A combo's figure is the lowest of its parts and is not typed:
                the server ignores it on Save (RUN-ME-39). */}
            <TextInput
              type="number"
              min={0}
              value={form.stock_on_hand}
              readOnly={isCombo}
              aria-readonly={isCombo || undefined}
              aria-describedby={isCombo ? "combo-stock-hint" : undefined}
              className="tabular-nums"
              onChange={(e) => {
                if (isCombo) return;
                setForm({ ...form, stock_on_hand: Math.max(0, Number(e.target.value) || 0) });
              }}
            />
            {isCombo && (
              <p id="combo-stock-hint" className="text-caption text-secondary mt-1">
                {t("products.comboStockHint")}
              </p>
            )}
          </div>
          <div>
            <Label>{t("products.rack")}</Label>
            <TextInput value={form.rack_location} onChange={(e) => setForm({ ...form, rack_location: e.target.value })} />
          </div>
          <div>
            <Label>{t("products.barcode")}</Label>
            <TextInput value={form.barcode} onChange={(e) => setForm({ ...form, barcode: e.target.value })} />
          </div>
        </div>

        {/* Shared stock — other SKUs that are the same physical shelf. Only
            for a saved product: linking needs an id on both sides. */}
        {product && (
          <div>
            <Label>{t("products.sharedStock")}</Label>
            <p className="text-caption text-secondary mb-2">
              {t("products.sharedStockHint")}
            </p>
            {members.length > 0 && (
              <ul className="rounded-card border border-hairline bg-canvas divide-y divide-hairline mb-2">
                {members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-3 ps-3.5 pe-1 min-h-11">
                    <span className="text-subhead truncate">{m.sku}</span>
                    <Button
                      tier="plain"
                      type="button"
                      className="min-h-11 shrink-0"
                      disabled={linkBusy}
                      onClick={() => takeOffThisStock(m.id)}
                      aria-label={t("products.stopSharingWith", { sku: m.sku })}
                    >
                      {t("common.remove")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <TextInput
              value={linkSearch}
              placeholder={t("products.linkStockPlaceholder")}
              disabled={linkBusy}
              onChange={(e) => setLinkSearch(e.target.value)}
              aria-label={t("products.linkStockLabel")}
            />
            {linkCandidates.length > 0 && (
              <ul className="rounded-card border border-hairline bg-surface divide-y divide-hairline mt-1 overflow-hidden">
                {linkCandidates.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      className="w-full flex items-center justify-between gap-3 px-3.5 min-h-11 text-start hover:bg-primary/[0.04] transition-colors"
                      onClick={() => addUnderThisStock(p)}
                    >
                      <span className="text-subhead truncate">
                        <span className="font-semibold">{p.sku}</span>
                        <span className="text-secondary"> · {p.name}</span>
                      </span>
                      <span className="text-caption text-secondary tabular-nums shrink-0">
                        {t("products.soh", { value: p.stock_on_hand ?? t("common.notSet") })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {linkSearch.trim() !== "" && linkCandidates.length === 0 && (
              <p className="text-caption text-secondary mt-1">{t("products.noOtherProductMatches")}</p>
            )}

            {members.length > 0 && (
              <Button
                tier="plain"
                type="button"
                className="mt-1 min-h-11"
                disabled={linkBusy}
                onClick={() => takeOffThisStock(product.id)}
              >
                {t("products.takeOffSharedStock")}
              </Button>
            )}
          </div>
        )}

        {/* Receive stock (RUN-ME-56): stock up, cost becomes the average.
            Only for a saved product that is not a combo (a combo's stock
            and cost come from its parts). */}
        {product && comboReady && !isCombo && (
          <ReceiveStock
            productId={product.id}
            stockOnHand={product.stock_on_hand}
            cost={product.cost}
            onReceived={(stock, cost) => {
              setForm((f) => ({ ...f, stock_on_hand: stock, cost }));
              loadInsight();
              onLinksChanged();
            }}
          />
        )}

        {/* Stock in other countries (RUN-ME-41). Only for a saved product,
            and not for a combo: combos sell from the UAE only. A move into
            or out of the UAE changes Stock on hand at once, so the form
            takes the new figure and Save does not write the old one back. */}
        {SHOW_COUNTRY_STOCK && product && comboReady && !isCombo && (
          <CountryStock
            productId={product.id}
            onUaeChanged={(uae) => setForm((f) => ({ ...f, stock_on_hand: uae ?? f.stock_on_hand }))}
            onChanged={onLinksChanged}
          />
        )}

        {/* Combo — this product is sold as one of each product listed. Only
            for a saved product, and only once RUN-ME-39 is in the database. */}
        {product && comboReady && (
          <div>
            <Label>{t("products.combo")}</Label>
            <p className="text-caption text-secondary mb-2">{t("products.comboHint")}</p>
            {partOf.length > 0 ? (
              <p className="text-caption text-secondary">
                {t("products.comboPartOf", { names: partOf.map((p) => p.sku).join(", ") })}
              </p>
            ) : (
              <>
                {comboParts.length > 0 && (
                  <ul className="rounded-card border border-hairline bg-canvas divide-y divide-hairline mb-2">
                    {comboParts.map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 ps-3.5 pe-1 min-h-11">
                        <span className="text-subhead truncate">{p.sku}</span>
                        <span className="flex items-center gap-2 shrink-0">
                          <span className="text-caption text-secondary tabular-nums">
                            {t("products.soh", { value: p.stock_on_hand ?? t("common.notSet") })}
                          </span>
                          {/* How many of this product go into one set (RUN-ME-40).
                              Not shown until that SQL is in the database. */}
                          {comboQuantities && (
                            <span className="flex items-center">
                              <button
                                type="button"
                                className="min-w-11 min-h-11 grid place-items-center rounded-inner disabled:opacity-40"
                                disabled={comboBusy || p.qty <= 1}
                                onClick={() => stepComboQty(p, -1)}
                                aria-label={t("products.comboQtyLess", { sku: p.sku })}
                              >
                                <span className="w-7 h-7 rounded-inner border border-hairline grid place-items-center">
                                  <Minus size={13} aria-hidden />
                                </span>
                              </button>
                              <span
                                className="min-w-7 text-center text-subhead font-semibold tabular-nums"
                                aria-label={t("products.comboQtyLabel", { sku: p.sku })}
                                aria-live="polite"
                              >
                                {p.qty}
                              </span>
                              <button
                                type="button"
                                className="min-w-11 min-h-11 grid place-items-center rounded-inner disabled:opacity-40"
                                disabled={comboBusy || p.qty >= COMBO_MAX_QTY}
                                onClick={() => stepComboQty(p, 1)}
                                aria-label={t("products.comboQtyMore", { sku: p.sku })}
                              >
                                <span className="w-7 h-7 rounded-inner border border-hairline grid place-items-center">
                                  <Plus size={13} aria-hidden />
                                </span>
                              </button>
                            </span>
                          )}
                          <Button
                            tier="plain"
                            type="button"
                            className="min-h-11"
                            disabled={comboBusy}
                            onClick={() => changeComboPart(p, false)}
                            aria-label={t("products.comboRemovePart", { sku: p.sku })}
                          >
                            {t("common.remove")}
                          </Button>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <TextInput
                  value={comboSearch}
                  placeholder={t("products.comboSearchPlaceholder")}
                  disabled={comboBusy}
                  onChange={(e) => setComboSearch(e.target.value)}
                  aria-label={t("products.comboSearchLabel")}
                />
                {comboCandidates.length > 0 && (
                  <ul className="rounded-card border border-hairline bg-surface divide-y divide-hairline mt-1 overflow-hidden">
                    {comboCandidates.map((p) => (
                      <li key={p.id}>
                        <button
                          type="button"
                          className="w-full flex items-center justify-between gap-3 px-3.5 min-h-11 text-start hover:bg-primary/[0.04] transition-colors"
                          onClick={() => changeComboPart({ id: p.id, sku: p.sku, stock_on_hand: p.stock_on_hand, qty: 1 }, true)}
                        >
                          <span className="text-subhead truncate">
                            <span className="font-semibold">{p.sku}</span>
                            <span className="text-secondary"> · {p.name}</span>
                          </span>
                          <span className="text-caption text-secondary tabular-nums shrink-0">
                            {t("products.soh", { value: p.stock_on_hand ?? t("common.notSet") })}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {comboSearch.trim() !== "" && comboCandidates.length === 0 && (
                  <p className="text-caption text-secondary mt-1">{t("products.noOtherProductMatches")}</p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Card 3 — Additional Details. Each of the four is worked out from
          purchase and sales history by default; typing here overrides that
          one figure for this product. Clearing the box hands it back to the
          computed value. */}
      <div className="mt-5 pt-4 border-t border-hairline">
        <div className="text-headline font-bold mb-1">{t("products.additionalDetails")}</div>
        <p className="text-caption text-secondary mb-2">
          {t("products.additionalDetailsHint")}
        </p>
        <div className="grid grid-cols-2 gap-3">
          <OverrideField
            label={t("products.vac")}
            suffix="AED"
            value={form.vac_override}
            derived={insight?.vac != null ? formatAed(insight.vac) : null}
            onChange={(v) => setForm({ ...form, vac_override: v })}
          />
          <div>
            <Label>{t("products.stockArrivalDate")}</Label>
            <TextInput
              type="date"
              aria-label={t("products.stockArrivalDate")}
              value={form.stock_arrival_date}
              onChange={(e) => setForm({ ...form, stock_arrival_date: e.target.value })}
            />
            <p className="text-caption text-secondary mt-1">
              {beforeGrns > 0
                ? t("products.grnDateBefore", { n: beforeGrns })
                : form.stock_arrival_date
                ? t("products.daysAgo", { days: calendarDaysSince(form.stock_arrival_date) })
                : grn?.averageDays != null
                ? t("products.computedAverageGrnDays", { days: grn.averageDays })
                : insight?.sad != null
                  ? t("products.computedDaysSinceGrn", { days: insight.sad })
                  : t("products.noPurchaseHistory")}
            </p>
          </div>
          <OverrideField
            label={t("products.stockHoldingDays")}
            value={form.stock_holding_days_override}
            derived={stockHoldingDays != null ? stockHoldingDays.toFixed(0) : null}
            onChange={(v) => setForm({ ...form, stock_holding_days_override: v })}
          />
        </div>
        {grn && <GrnTable grn={grn} />}
      </div>

      {/* Extra — closed until opened. RMB cost is the figure that was called
          VAC (China) in Additional Details (owner, 2026-12-25). */}
      <ExtraSection>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label>{t("products.supplier")}</Label>
            <TextInput
              list="product-suppliers"
              placeholder={t("products.supplierPlaceholder")}
              aria-label={t("products.supplier")}
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
            />
            <datalist id="product-suppliers">
              {suppliers.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </div>
          <div>
            <Label>{t("products.countryOfOrigin")}</Label>
            <TextInput
              list="product-countries"
              aria-label={t("products.countryOfOrigin")}
              value={form.country_of_origin}
              onChange={(e) => setForm({ ...form, country_of_origin: e.target.value })}
            />
            <datalist id="product-countries">
              <option value={t("products.countryOfOriginDefault")} />
              <option value={t("products.countryOfOriginUae")} />
            </datalist>
          </div>
          <OverrideField
            label={t("products.vacChinaParen")}
            suffix="¥"
            value={form.vac_china_override}
            derived={insight?.vacChina != null ? `¥${insight.vacChina.toFixed(2)}` : null}
            onChange={(v) => setForm({ ...form, vac_china_override: v })}
          />
          <div>
            <Label>{t("products.cartonQty")}</Label>
            <TextInput
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              className="tabular-nums"
              aria-label={t("products.cartonQty")}
              value={form.carton_qty}
              onChange={(e) => setForm({ ...form, carton_qty: e.target.value })}
            />
          </div>
          <div>
            <Label>{t("products.cartonCbm")}</Label>
            <TextInput
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              className="tabular-nums"
              aria-label={t("products.cartonCbm")}
              value={form.carton_cbm}
              onChange={(e) => setForm({ ...form, carton_cbm: e.target.value })}
            />
          </div>
          <div>
            <Label>{t("products.cartonWeight")}</Label>
            <TextInput
              type="number"
              min="0"
              step="any"
              inputMode="decimal"
              className="tabular-nums"
              aria-label={t("products.cartonWeight")}
              value={form.carton_weight_kg}
              onChange={(e) => setForm({ ...form, carton_weight_kg: e.target.value })}
            />
          </div>
          <div>
            <Label>{t("products.hsCode")}</Label>
            <TextInput
              className="tabular-nums"
              aria-label={t("products.hsCode")}
              value={form.hs_code}
              onChange={(e) => setForm({ ...form, hs_code: e.target.value })}
            />
          </div>
        </div>
      </ExtraSection>

      <label className="flex items-center justify-end gap-2 mt-5 text-subhead">
        <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} />
        {t("products.active")}
      </label>
    </Sheet>
  );
}

function renderProductColumn(p: Product, col: ColumnKey, insight?: ProductInsight): string {
  switch (col) {
    case "category":
      return p.category ?? t("products.noValue");
    case "brand":
      return p.brand ?? t("products.noValue");
    case "cost":
      return p.cost != null ? formatAed(p.cost) : t("products.noValue");
    case "stock_on_hand":
      return p.stock_on_hand != null ? String(p.stock_on_hand) : t("products.noValue");
    case "rack_location":
      return p.rack_location ?? t("products.noValue");
    case "barcode":
      return p.barcode ?? t("products.noValue");
    case "default_qty":
      return String(p.default_qty);
    case "vac": {
      const f = resolveProductFigures(p, insight);
      return f.vac != null ? formatAed(f.vac) : t("products.noValue");
    }
    case "vacChina": {
      const f = resolveProductFigures(p, insight);
      return f.vacChina != null ? `¥${f.vacChina.toFixed(2)}` : t("products.noValue");
    }
    case "sad": {
      const f = resolveProductFigures(p, insight);
      return f.sad != null ? t("products.daysShort", { days: f.sad }) : t("products.noValue");
    }
    case "shd": {
      const f = resolveProductFigures(p, insight);
      return f.shd != null ? t("products.daysShort", { days: f.shd.toFixed(0) }) : t("products.noValue");
    }
    case "sale":
      return insight ? formatAed(insight.sale90d) : t("products.noValue");
    case "sold":
      return insight ? String(insight.sold90d) : t("products.noValue");
    case "gp": {
      if (!insight) return t("products.noValue");
      const unitCost = resolveProductFigures(p, insight).vac ?? p.cost ?? null;
      if (unitCost == null) return t("products.noValue");
      const gp = insight.sale90d - unitCost * insight.sold90d;
      return formatAed(gp);
    }
  }
}

// Extra Adjust-View columns rendered as a compact line on Icon/Gallery/
// Column tiles (§Next Updates: "Adjust View must apply to ALL view types")
// — "stock_on_hand" is skipped since those tiles already show it as "SOH".
function ExtraFieldsLine({
  product,
  columns,
  insight,
  insightRange,
}: {
  product: Product;
  columns: ColumnKey[];
  insight?: ProductInsight;
  insightRange: SaleRange;
}) {
  const shown = columns.filter((c) => c !== "stock_on_hand");
  if (shown.length === 0) return null;
  return (
    <div className="text-caption text-secondary truncate mt-0.5">
      {shown
        .map((c) =>
          t("products.columnLabelValue", {
            label: columnLabel(c, insightRange),
            value: renderProductColumn(product, c, insight),
          })
        )
        .join(" · ")}
    </div>
  );
}

function ExpandStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-caption text-secondary">{label}</div>
      <div className="text-subhead font-semibold tabular-nums">{value}</div>
    </div>
  );
}

// Read-only product detail page (§Next Updates: "new product-detail page
// layout" + "zoomable enlarged product image on click") — reachable from
// every view (icon/gallery/column tiles), separate from the edit form so
// non-Managers can look up a product without an edit affordance in front
// of them, and so Managers get a deliberate "Edit" step rather than
// landing straight in a form.
function ProductDetailSheet({
  product,
  insight,
  isManager,
  onClose,
  onEdit,
}: {
  product: Product;
  insight: ProductInsight | undefined;
  isManager: boolean;
  onClose: () => void;
  onEdit: () => void;
}) {
  const [zoomed, setZoomed] = useState(false);
  const [lastSold, setLastSold] = useState<LastSoldPrice | null | undefined>(undefined);
  // The other SKUs on this product's shelf, if it shares one. Everyone who
  // may see the stock figure may see whose it also is.
  const [sharedWith, setSharedWith] = useState<string[]>([]);
  // What a combo is made of (RUN-ME-39), or the combos this product is in.
  const [combo, setCombo] = useState<{ parts: string[]; partOf: string[] }>({ parts: [], partOf: [] });
  // Only the zoom viewer gets the original — often several MB straight from
  // Drive, ~5 s to open a product (owner, 2026-12-18). The sheet shows Drive's
  // 1024-px rendering, same shape, a fraction of the bytes.
  const photoUrl = `/api/product-photo?sku=${encodeURIComponent(product.sku)}`;
  const sheetPhotoUrl = `${photoUrl}&w=1024`;

  useEffect(() => {
    if (!isManager) return;
    setLastSold(undefined);
    fetchLastSoldPrice(supabaseBrowser(), product.id).then(setLastSold);
  }, [isManager, product.id]);

  useEffect(() => {
    setSharedWith([]);
    if (!product.stock_group_id) return;
    fetchProducts(supabaseBrowser(), { stockGroupId: product.stock_group_id, activeOnly: false })
      .then((group) => setSharedWith(group.filter((p) => p.id !== product.id).map((p) => p.sku)))
      .catch(() => {});
  }, [product.id, product.stock_group_id]);

  useEffect(() => {
    setCombo({ parts: [], partOf: [] });
    fetchCombo(product.id)
      .then((c) =>
        setCombo({
          parts: c.parts.map((p) => (p.qty > 1 ? t("products.comboPartWithQty", { qty: p.qty, sku: p.sku }) : p.sku)),
          partOf: c.partOf.map((p) => p.sku),
        })
      )
      .catch(() => {});
  }, [product.id]);

  return (
    <>
      <Sheet
        open
        onClose={onClose}
        title={product.sku}
        footer={isManager ? <Button tier="primary" onClick={onEdit}>{t("products.editProduct")}</Button> : undefined}
      >
        <button
          onClick={() => setZoomed(true)}
          className="relative block w-full min-h-[120px] bg-white rounded-card overflow-hidden mb-4 cursor-zoom-in"
          aria-label={t("products.zoomImage")}
        >
          {/* The whole photo, not a crop; tap for the pinch-zoom viewer. */}
          <img
            src={sheetPhotoUrl}
            alt={product.name}
            className="block w-full h-auto max-h-[75vh] object-contain"
            onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
          />
        </button>

        {/* Same three cards as the editor, read-only — the mockup's detail
            view is the edit form with the fields locked. */}
        <div>
          <Label>{t("products.sku")}</Label>
          <div className="px-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead">{product.sku}</div>
          <Label>{t("products.description")}</Label>
          <div className="px-3.5 py-2.5 rounded-card border border-hairline bg-canvas text-subhead">{product.name}</div>
          <div className="grid grid-cols-2 gap-3">
            <ReadOnlyField label={t("products.category")} value={product.category ?? t("common.notSet")} />
            <ReadOnlyField label={t("products.brand")} value={product.brand ?? t("common.notSet")} />
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-hairline">
          <div className="text-headline font-bold mb-2">{t("products.details")}</div>
          <div className="grid grid-cols-2 gap-3">
            <ReadOnlyField label={t("products.priceAed")} value={formatAed(product.price)} />
            {isManager && <ReadOnlyField label={t("products.costAed")} value={product.cost != null ? formatAed(product.cost) : t("common.notSet")} />}
          </div>
          {isManager && product.cost != null && (
            <>
              <Label>{t("products.grossProfit")}</Label>
              <div className="flex items-center justify-between px-3.5 py-2.5 rounded-card border border-hairline bg-canvas">
                <span className="text-subhead tabular-nums">{(product.price - product.cost).toFixed(2)}</span>
                <span className="text-subhead text-secondary tabular-nums">
                  {product.price > 0 ? Math.round(((product.price - product.cost) / product.price) * 100) : 0}%
                </span>
              </div>
            </>
          )}
          <div className="grid grid-cols-2 gap-3">
            <ReadOnlyField label={t("products.defaultQuantity")} value={String(product.default_qty ?? t("common.notSet"))} />
            <ReadOnlyField
              label={t("products.stockOnHand")}
              value={product.stock_on_hand != null ? String(product.stock_on_hand) : t("common.notSet")}
            />
            <ReadOnlyField label={t("products.rack")} value={product.rack_location ?? t("common.notSet")} />
            <ReadOnlyField label={t("products.barcode")} value={product.barcode ?? t("common.notSet")} />
          </div>
          {sharedWith.length > 0 && (
            <p className="text-caption text-secondary mt-2">
              {t("products.stockSharedWith", { names: sharedWith.join(", ") })}
            </p>
          )}
          {combo.parts.length > 0 && (
            <p className="text-caption text-secondary mt-2">
              {t("products.comboOf", { names: combo.parts.join(" + ") })}
            </p>
          )}
          {combo.partOf.length > 0 && (
            <p className="text-caption text-secondary mt-2">
              {t("products.comboPartOf", { names: combo.partOf.join(", ") })}
            </p>
          )}
          {isManager && lastSold !== undefined && (
            <p className="text-caption text-secondary mt-2">
              {lastSold
                ? lastSold.customerName
                  ? t("products.lastSoldToCustomer", {
                      price: formatAed(lastSold.price),
                      customer: lastSold.customerName,
                      date: new Date(lastSold.date).toLocaleDateString(),
                    })
                  : t("products.lastSold", {
                      price: formatAed(lastSold.price),
                      date: new Date(lastSold.date).toLocaleDateString(),
                    })
                : t("products.notSoldYet")}
            </p>
          )}
        </div>

        {isManager && (
          <div className="mt-5 pt-4 border-t border-hairline">
            <div className="text-headline font-bold mb-1">{t("products.additionalDetails")}</div>
            <p className="text-caption text-secondary mb-2">
              {t("products.additionalDetailsReadHint")}
            </p>
            <div className="grid grid-cols-2 gap-3">
              {(() => {
                const f = resolveProductFigures(product, insight ?? undefined);
                const mark = (on: boolean) => (on ? t("products.enteredSuffix") : "");
                return (
                  <>
                    <ReadOnlyField
                      label={`${t("products.vac")}${mark(f.overridden.vac)}`}
                      value={f.vac != null ? formatAed(f.vac) : t("common.notSet")}
                    />
                    <ReadOnlyField
                      label={`${t("products.stockArrivalDays")}${mark(f.overridden.sad)}`}
                      value={f.sad != null ? String(f.sad) : t("common.notSet")}
                    />
                    <ReadOnlyField
                      label={`${t("products.stockHoldingDays")}${mark(f.overridden.shd)}`}
                      value={f.shd != null ? f.shd.toFixed(0) : t("common.notSet")}
                    />
                  </>
                );
              })()}
            </div>
            {insight && combo.parts.length === 0 && <GrnTable grn={resolveProductFigures(product, insight).grn} />}
          </div>
        )}

        {isManager && (
          <ExtraSection>
            <div className="grid grid-cols-2 gap-3">
              <ReadOnlyField label={t("products.supplier")} value={product.supplier ?? t("common.notSet")} />
              <ReadOnlyField label={t("products.countryOfOrigin")} value={product.country_of_origin ?? t("common.notSet")} />
              {(() => {
                const f = resolveProductFigures(product, insight ?? undefined);
                return (
                  <ReadOnlyField
                    label={`${t("products.vacChinaParen")}${f.overridden.vacChina ? t("products.enteredSuffix") : ""}`}
                    value={f.vacChina != null ? `¥${f.vacChina.toFixed(2)}` : t("common.notSet")}
                  />
                );
              })()}
              <ReadOnlyField label={t("products.cartonQty")} value={String(product.carton_qty ?? t("common.notSet"))} />
              <ReadOnlyField label={t("products.cartonCbm")} value={String(product.carton_cbm ?? t("common.notSet"))} />
              <ReadOnlyField label={t("products.cartonWeight")} value={String(product.carton_weight_kg ?? t("common.notSet"))} />
              <ReadOnlyField label={t("products.hsCode")} value={product.hs_code ?? t("common.notSet")} />
            </div>
          </ExtraSection>
        )}

        <div className="flex items-center justify-end gap-2 mt-5 text-subhead">
          <span className={product.is_active ? "text-accent font-semibold" : "text-secondary"}>
            {product.is_active ? t("products.active") : t("products.inactive")}
          </span>
        </div>
      </Sheet>

      {zoomed && <ProductPhotoZoom src={photoUrl} alt={product.name} onClose={() => setZoomed(false)} />}
    </>
  );
}
