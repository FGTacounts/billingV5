import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { comboRefusal, fetchComboIds } from "@/lib/combos-server";
import { supabaseCaller } from "@/lib/supabase/server";
import { cleanDashPlaceholder, dedupeSkus } from "@/lib/importAliases";
import { parseSheetDate, parseSheetNumber } from "@/lib/sheetValues";
import { EXTRA_KEYS, isMissingBrandColumn, isMissingExtraColumn } from "@/lib/products-server";
import { hasCost, listSkus, noCostVerdict } from "@/lib/articleCost";

export const runtime = "nodejs";
// A sheet now arrives in batches (ImportCsvButton), but each batch still
// reads, writes and links; the default limit cut long ones off with a page
// that is not JSON, which reached the owner as a bare "Import failed".
export const maxDuration = 60;

// Raw row shape as parsed from the uploaded sheet — header names vary by
// source (§Products: "support for all kinds of spreadsheet formats"), so
// the client normalizes headers before posting here, but we still accept
// both `name` and `description` as aliases since older exports use `name`.
interface ImportRow {
  sku?: string;
  name?: string;
  description?: string;
  category?: string;
  brand?: string;
  price?: number | string;
  cost?: number | string;
  default_qty?: number | string;
  barcode?: string | null;
  rack_location?: string | null;
  is_active?: boolean | string;
  stock_on_hand?: number | string;
  vac_override?: number | string;
  vac_china_override?: number | string;
  stock_arrival_date?: string;
  stock_holding_days_override?: number | string;
  supplier?: string;
  country_of_origin?: string;
  carton_qty?: number | string;
  carton_cbm?: number | string;
  carton_weight_kg?: number | string;
  hs_code?: string | number;
  shared_stock?: string;
  combo_of?: string;
}

// "TTS101, 2x TTS102" -> [{sku, qty}]. Commas, semicolons or new lines split.
function parseSkuList(v: unknown): { sku: string; qty: number }[] {
  return String(v ?? "")
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      const m = s.match(/^(\d+)\s*[x×*]\s*(.+)$/i);
      return m ? { sku: m[2].trim(), qty: Math.max(1, Number(m[1])) } : { sku: s, qty: 1 };
    });
}

const OVERRIDE_COLS = ["vac_override", "vac_china_override", "stock_arrival_date", "stock_holding_days_override"] as const;

// Manager-only bulk import (§Products) — service-role so the write goes
// through regardless of the caller's own RLS-restricted column access,
// same reasoning as every other write route in this app. Upserts on `sku`
// (the natural unique key) rather than inserting blind, so re-importing an
// updated price list corrects existing rows instead of duplicating them.
//
// Only the sku is required to accept a row, plus a description when the SKU
// is new (§Products: "if the user doesn't fill in all data, only require the
// essential items... the rest can be done by auto") — price/cost/stock default to 0, default_qty
// to 12 (matching the product editor's own default), category/rack/barcode
// to null, is_active to true.
//
// Those defaults are for a NEW product. For a SKU we already hold, a column
// the sheet leaves out — or a cell it leaves blank — keeps the value we have:
// a sheet of SKUs and new stock counts must not reset every price to zero.
// (Stock already worked this way; the rest of the columns now do too.)
export async function POST(req: NextRequest) {
  // Anything thrown below comes back as JSON with its message, so the toast
  // can say what happened instead of "Import failed".
  try {
    return await importProducts(req);
  } catch (e) {
    console.error("products/import", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

async function importProducts(req: NextRequest) {
  const user = await getAppUser();
  if (!user || (user.role !== "manager" && user.role !== "admin")) {
    return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
  }

  const { rows, stockMode = "keep", confirmed = false } = (await req.json()) as {
    rows: ImportRow[];
    // An admin has seen the warning about new articles with no cost.
    confirmed?: boolean;
    // What to do with stock on SKUs that already exist:
    //   keep    leave the stock we already have (safe default)
    //   replace use the number in the file
    //   add     add the file's number to what is already there
    stockMode?: "keep" | "replace" | "add";
  };
  if (!Array.isArray(rows) || rows.length === 0) {
    return NextResponse.json({ error: t("products.noRowsToImport") }, { status: 400 });
  }

  const stated = (v: unknown) => v !== undefined && v !== null && String(v).trim() !== "";
  // Only the SKU is needed to read a row. A description is needed only to
  // CREATE a product: a SKU we already hold keeps its description when the
  // sheet leaves it out, like every other column. Asking for it on every row
  // refused a sheet of article codes and new stock counts outright — "Every
  // row needs at least a SKU and description" — for products that already
  // had one (2026-11-07).
  // Cells that were filled in but could not be read: the value held is kept,
  // and the toast names them. They used to be skipped without a word.
  const unread: string[] = [];
  // Carton figures: above zero, or not stated.
  const positive = (v: unknown) => {
    const n = parseSheetNumber(v);
    return n !== null && n > 0 ? n : null;
  };
  const text = (v: unknown) => (stated(v) ? cleanDashPlaceholder(String(v)) || null : null);
  for (const r of rows) {
    const sku = r.sku?.trim();
    if (!sku) continue;
    const check = (label: string, v: unknown, read: (v: unknown) => unknown) => {
      if (stated(v) && cleanDashPlaceholder(String(v)) && read(v) === null) unread.push(`${sku} ${label} "${String(v).trim().slice(0, 30)}"`);
    };
    check("PRICE", r.price, parseSheetNumber);
    check("Cost", r.cost, parseSheetNumber);
    check("Stock", r.stock_on_hand, parseSheetNumber);
    check("Default Qty", r.default_qty, parseSheetNumber);
    check("VAC", r.vac_override, parseSheetNumber);
    check("RMB Cost", r.vac_china_override, parseSheetNumber);
    check("GRN Date", r.stock_arrival_date, parseSheetDate);
    check("Stock Holding Days", r.stock_holding_days_override, parseSheetNumber);
    check("Ctn Qty", r.carton_qty, positive);
    check("CBM", r.carton_cbm, positive);
    check("Weight (kg)", r.carton_weight_kg, positive);
  }
  const holdingDays = (v: unknown) => {
    const n = parseSheetNumber(v);
    return n === null ? null : Math.max(0, Math.round(n));
  };
  const clean = dedupeSkus(
    rows
      .map((r) => ({ ...r, sku: r.sku?.trim(), description: (r.description ?? r.name)?.trim() || null }))
      .filter((r): r is ImportRow & { sku: string; description: string | null } => !!r.sku)
      .map((r) => ({
        sku: r.sku,
        description: r.description,
        // null on every optional column below means "the sheet did not say".
        Product_category: stated(r.category) ? String(r.category).trim() : null,
        brand: stated(r.brand) ? String(r.brand).trim() : null,
        price: parseSheetNumber(r.price),
        cost: parseSheetNumber(r.cost),
        default_qty: parseSheetNumber(r.default_qty) || null,
        barcode: stated(r.barcode) ? String(r.barcode).trim() : null,
        // A lone "-" is this catalog's placeholder for "no rack" (§Products
        // schema notes) — treat it as no value, not the literal text "-".
        rack_location: cleanDashPlaceholder(r.rack_location) || null,
        is_active: stated(r.is_active)
          ? !["false", "no", "0", "inactive"].includes(String(r.is_active).trim().toLowerCase())
          : null,
        // The old code wrote 0 for a blank cell, so importing a price list
        // with no stock column silently zeroed the whole catalogue.
        stock_on_hand: parseSheetNumber(r.stock_on_hand),
        // The product form's manager fields. Blank keeps what is held.
        vac_override: parseSheetNumber(r.vac_override),
        vac_china_override: parseSheetNumber(r.vac_china_override),
        stock_arrival_date: parseSheetDate(r.stock_arrival_date),
        stock_holding_days_override: holdingDays(r.stock_holding_days_override),
        supplier: text(r.supplier),
        country_of_origin: text(r.country_of_origin),
        carton_qty: positive(r.carton_qty) === null ? null : Math.max(1, Math.round(positive(r.carton_qty)!)),
        carton_cbm: positive(r.carton_cbm),
        carton_weight_kg: positive(r.carton_weight_kg),
        hs_code: text(r.hs_code),
        shared_stock: parseSkuList(r.shared_stock),
        combo_of: parseSkuList(r.combo_of),
      }))
  );

  if (clean.length === 0) {
    return NextResponse.json({ error: t("products.rowsNeedSku") }, { status: 400 });
  }

  const admin = supabaseAdmin();

  // Look up what we already hold for these SKUs, so an import can top stock
  // up rather than overwrite it, and so a blank stock cell leaves the
  // existing quantity alone instead of zeroing it.
  const skus = clean.map((r) => r.sku);
  // null: the article is known but no count is kept for it.
  const existingStock = new Map<string, number | null>();
  type Held = {
    id: string;
    sku: string;
    description: string | null;
    stock_on_hand: number | null;
    Product_category: string | null;
    brand?: string | null;
    price: number;
    cost: number;
    default_qty: number;
    barcode: string | null;
    rack_location: string | null;
    is_active: boolean;
    vac_override?: number | null;
    vac_china_override?: number | null;
    stock_arrival_date?: string | null;
    stock_holding_days_override?: number | null;
    stock_group_id?: string | null;
  } & Partial<Record<(typeof EXTRA_KEYS)[number], string | number | null>>;
  // The override columns exist once their migration has run; until then the
  // import still works and simply leaves them out (as /api/products does).
  let hasOverrides = true;
  // Likewise brand, until RUN-ME-57.
  let hasBrand = true;
  // Likewise the Extra section, until RUN-ME-58.
  let hasExtras = true;
  const held = new Map<string, Held>();
  for (let i = 0; i < skus.length; i += 500) {
    const base = 'id, sku, description, stock_on_hand, "Product_category", price, cost, default_qty, barcode, rack_location, is_active';
    const read = (cols: string) => admin.from("products").select(cols).in("sku", skus.slice(i, i + 500));
    const wantedCols = () =>
      [base, ...(hasBrand ? ["brand"] : []), ...(hasExtras ? EXTRA_KEYS : []), ...(hasOverrides ? [...OVERRIDE_COLS, "stock_group_id"] : [])].join(", ");
    let { data, error: heldErr } = await read(wantedCols());
    if (heldErr && hasExtras && isMissingExtraColumn(heldErr)) {
      hasExtras = false;
      ({ data, error: heldErr } = await read(wantedCols()));
    }
    if (heldErr && hasBrand && isMissingBrandColumn(heldErr)) {
      hasBrand = false;
      ({ data, error: heldErr } = await read(wantedCols()));
    }
    if (heldErr && hasOverrides && /column|does not exist/i.test(heldErr.message)) {
      hasOverrides = false;
      ({ data, error: heldErr } = await read(wantedCols()));
    }
    // Without this every existing SKU would be taken for new, and its stock,
    // price and cost overwritten from the sheet or with 0.
    if (heldErr) return NextResponse.json({ error: heldErr.message }, { status: 500 });
    for (const row of (data ?? []) as unknown as Held[]) {
      existingStock.set(row.sku, row.stock_on_hand ?? null);
      held.set(row.sku, row);
    }
  }

  // A NEW SKU has to be called something; one with no description is left
  // out and named, and the rest of the sheet still imports. Dropped before
  // the cost check, so nobody is asked about the cost of a row that will not
  // be written anyway.
  const noDescription = clean.filter((r) => !held.has(r.sku) && !r.description).map((r) => r.sku);
  const described = clean.filter((r) => held.has(r.sku) || !!r.description);
  if (described.length === 0) {
    return NextResponse.json(
      { error: t("products.descriptionRequiredSkus", { skus: listSkus(noDescription) }), code: "description_required", skus: noDescription },
      { status: 422 }
    );
  }

  // A NEW SKU needs a cost, and a SKU that has a cost does not lose it to a
  // 0 in the sheet (lib/articleCost.ts); a blank cell already keeps it. A
  // manager's sheet still imports everything else — a new SKU with no cost
  // is left out, a cleared cost is kept — and the toast names them. An admin
  // is asked first.
  const noCost = described.filter((r) => !held.has(r.sku) && !hasCost(r.cost)).map((r) => r.sku);
  const clearing = described
    .filter((r) => r.cost !== null && !hasCost(r.cost) && hasCost(held.get(r.sku)?.cost))
    .map((r) => r.sku);
  const verdict = noCostVerdict(user.role, noCost.length + clearing.length, confirmed === true);
  if (verdict === "confirm") {
    const said = [
      noCost.length > 0 ? t("products.noCostSkusBody", { skus: listSkus(noCost) }) : "",
      clearing.length > 0 ? t("products.clearCostSkusBody", { skus: listSkus(clearing) }) : "",
    ];
    return NextResponse.json(
      { error: said.filter(Boolean).join(" "), needsConfirmation: "no_cost", skus: [...noCost, ...clearing] },
      { status: 409 }
    );
  }
  const refused = new Set(verdict === "refuse" ? noCost : []);
  const keptCost = new Set(verdict === "refuse" ? clearing : []);
  const accepted = described
    .filter((r) => !refused.has(r.sku))
    // null is "the sheet did not say", which keeps what we hold.
    .map((r) => (keptCost.has(r.sku) ? { ...r, cost: null } : r));
  if (accepted.length === 0) {
    return NextResponse.json(
      { error: t("products.costRequiredSkus", { skus: listSkus(noCost) }), code: "cost_required", skus: noCost },
      { status: 422 }
    );
  }

  // A combo's stock is worked out from its parts (RUN-ME-39), and moving it
  // moves every part, so a sheet never sets it: an exported figure that has
  // gone stale would otherwise be read as that many sets sold or delivered.
  let combos: Set<string>;
  try {
    combos = await fetchComboIds(admin, [...held.values()].map((h) => h.id));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }

  // "Add to stock" for an article we hold is stock arriving: a GRN. It goes
  // through receive_stock_many (RUN-ME-58), as Receive stock does, so the GRN
  // keeps its own date and cost, the stock already there keeps its date, and
  // the cost becomes the average. SKUs sharing one shelf are one pile: the
  // last of them in the sheet is the one that counts, as it always was.
  type Receipt = { sku: string; product_id: string; qty: number; unit_cost: number | null; grn_date: string | null };
  const receiptByShelf = new Map<string, Receipt>();
  if (stockMode === "add") {
    for (const r of accepted) {
      const was = held.get(r.sku);
      const qty = Math.round(r.stock_on_hand ?? 0);
      if (!was || combos.has(was.id) || qty < 1) continue;
      receiptByShelf.set(was.stock_group_id ?? was.id, {
        sku: r.sku,
        product_id: was.id,
        qty,
        unit_cost: hasCost(r.cost) ? r.cost : null,
        grn_date: r.stock_arrival_date,
      });
    }
  }
  const receipts = [...receiptByShelf.values()];

  const toPayload = (r: (typeof accepted)[number], receiving: boolean) => {
    const known = existingStock.get(r.sku);
    const isNew = known === undefined;
    const isComboRow = !isNew && combos.has(held.get(r.sku)!.id);
    // Stock, cost and GRN date of a row that is a receipt are not written
    // here: receive_stock_many does it.
    const held_ = held.get(r.sku);
    const isReceipt = receiving && !!held_ && !isComboRow && receiptByShelf.has(held_.stock_group_id ?? held_.id)
      && Math.round(r.stock_on_hand ?? 0) >= 1;
    const fromFile = isComboRow || isReceipt ? null : r.stock_on_hand;

    // An article with no count stays without one unless the sheet gives it.
    let stock: number | null;
    if (isNew) {
      stock = fromFile ?? 0;
    } else if (fromFile == null) {
      stock = known; // file said nothing — keep what we have
    } else if (stockMode === "add") {
      stock = (known ?? 0) + fromFile;
    } else if (stockMode === "replace") {
      stock = fromFile;
    } else {
      stock = known; // "keep"
    }
    // What the sheet did not say: what we already hold for this SKU, or the
    // new-product default.
    const was = held.get(r.sku);
    // Never negative — an "add" of a negative cell, or a replace with one,
    // settles at zero.
    return {
      sku: r.sku,
      // Only an existing SKU can arrive here without one (see noDescription).
      description: r.description ?? was?.description ?? "",
      Product_category: r.Product_category ?? was?.Product_category ?? null,
      price: r.price ?? was?.price ?? 0,
      // cost is NOT NULL on this table (confirmed live) — null would
      // violate the constraint and fail the whole row.
      cost: (isReceipt ? null : r.cost) ?? was?.cost ?? 0,
      default_qty: r.default_qty ?? was?.default_qty ?? 12,
      barcode: r.barcode ?? was?.barcode ?? null,
      rack_location: r.rack_location ?? was?.rack_location ?? null,
      is_active: r.is_active ?? was?.is_active ?? true,
      stock_on_hand: stock == null ? null : Math.max(0, stock),
      ...(hasBrand ? { brand: r.brand ?? was?.brand ?? null } : {}),
      ...(hasOverrides
        ? {
            vac_override: r.vac_override ?? was?.vac_override ?? null,
            vac_china_override: r.vac_china_override ?? was?.vac_china_override ?? null,
            stock_arrival_date: (isReceipt ? null : r.stock_arrival_date) ?? was?.stock_arrival_date ?? null,
            stock_holding_days_override: r.stock_holding_days_override ?? was?.stock_holding_days_override ?? null,
          }
        : {}),
      ...(hasExtras
        ? Object.fromEntries(
            EXTRA_KEYS.map((k) => [
              k,
              // A new article is from China unless the sheet says otherwise,
              // as in the product form (owner, 2026-12-25).
              r[k] ?? was?.[k] ?? (k === "country_of_origin" && isNew ? "China" : null),
            ])
          )
        : {}),
    };
  };

  const write = (receiving: boolean) =>
    admin.from("products").upsert(accepted.map((r) => toPayload(r, receiving)), { onConflict: "sku" });
  const { error } = await write(receipts.length > 0);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });

  if (receipts.length > 0) {
    // As the caller, so the function's own manager check applies.
    const { error: receiveErr } = await supabaseCaller().rpc("receive_stock_many", {
      p_rows: receipts.map(({ sku: _sku, ...line }) => line),
    });
    if (receiveErr?.code === "PGRST202") {
      // RUN-ME-58 not run: add to the count as before.
      const { error: plain } = await write(false);
      if (plain) return NextResponse.json({ error: plain.message }, { status: 400 });
    } else if (receiveErr) {
      return NextResponse.json({ error: t("products.receiveFailedAfterImport", { error: receiveErr.message }) }, { status: 400 });
    }
  }

  // Shared stock and combo parts named on the sheet. Only ADDED: a blank cell,
  // or a SKU left off the list, takes no link away (do that in the product).
  const linkProblems: string[] = [];
  const wanted = accepted.filter((r) => r.shared_stock.length > 0 || r.combo_of.length > 0);
  if (wanted.length > 0) {
    const named = [...new Set(wanted.flatMap((r) => [r.sku, ...r.shared_stock.map((x) => x.sku), ...r.combo_of.map((x) => x.sku)]))];
    const idOf = new Map<string, string>();
    for (let i = 0; i < named.length; i += 500) {
      const { data } = await admin.from("products").select("id, sku").in("sku", named.slice(i, i + 500));
      for (const row of (data ?? []) as { id: string; sku: string }[]) idOf.set(row.sku.toLowerCase(), row.id);
    }
    const find = (sku: string) => idOf.get(sku.toLowerCase());
    const caller = supabaseCaller();
    for (const r of wanted) {
      const me = find(r.sku);
      if (!me) continue;
      for (const { sku } of r.shared_stock) {
        const partner = find(sku);
        if (!partner) { linkProblems.push(`${r.sku}: ${sku} not found`); continue; }
        if (partner === me) continue;
        const { error: e } = await caller.rpc("link_stock", { p_product: me, p_partner: partner });
        if (e) linkProblems.push(`${r.sku} + ${sku}: ${comboRefusal(e.message)}`);
      }
      for (const { sku, qty } of r.combo_of) {
        const part = find(sku);
        if (!part) { linkProblems.push(`${r.sku}: ${sku} not found`); continue; }
        const { error: e } = await admin
          .from("product_combo_parts")
          .upsert({ combo_id: me, part_id: part }, { onConflict: "combo_id,part_id", ignoreDuplicates: true });
        if (e) { linkProblems.push(`${r.sku} ← ${sku}: ${comboRefusal(e.message)}`); continue; }
        if (qty > 1) {
          const { error: q } = await admin.from("product_combo_parts").update({ qty }).eq("combo_id", me).eq("part_id", part);
          if (q) linkProblems.push(`${r.sku} ← ${qty}x${sku}: ${q.message}`);
        }
      }
    }
  }

  const updated = accepted.filter((r) => existingStock.has(r.sku)).length;
  return NextResponse.json({
    ok: true,
    count: accepted.length,
    created: accepted.length - updated,
    updated,
    // ImportCsvButton appends this sentence to the toast.
    note:
      [
        noDescription.length > 0 ? t("products.descriptionRequiredSkipped", { skus: listSkus(noDescription) }) : "",
        refused.size > 0 ? t("products.costRequiredSkipped", { skus: listSkus([...refused]) }) : "",
        keptCost.size > 0 ? t("products.costKeptSkus", { skus: listSkus([...keptCost]) }) : "",
        unread.length > 0
          ? t("products.cellsNotRead", {
              cells: `${unread.slice(0, 5).join("; ")}${unread.length > 5 ? ` (+${unread.length - 5})` : ""}`,
            })
          : "",
        !hasExtras && accepted.some((r) => EXTRA_KEYS.some((k) => r[k] != null)) ? t("products.extrasDropped") : "",
        !hasBrand && accepted.some((r) => r.brand) ? t("products.brandDropped") : "",
        linkProblems.length > 0 ? `Not linked: ${linkProblems.slice(0, 5).join("; ")}${linkProblems.length > 5 ? ` (+${linkProblems.length - 5} more)` : ""}.` : "",
      ]
        .filter(Boolean)
        .join(" ") || undefined,
  });
}
