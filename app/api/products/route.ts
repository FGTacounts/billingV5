import { NextRequest, NextResponse } from "next/server";
import { getAppUser } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { isCombo } from "@/lib/combos-server";
import {
  productFromRow,
  fetchProductsServer,
  isMissingBrandColumn,
  isMissingExtraColumn,
  EXTRA_KEYS,
} from "@/lib/products-server";
import type { Product } from "@/lib/types/db";
import { hasCost, noCostVerdict } from "@/lib/articleCost";

export const runtime = "nodejs";

// Service-role-backed CRUD for `products`, replacing both the direct
// RLS-enforced client writes (broken — see below) and the products_safe
// view (removed from the live schema entirely; confirmed via PostgREST
// introspection). Two problems this sidesteps at once:
//  1. products_safe / order_items_safe used to null out cost/stock for
//     non-Manager sessions — no view now, so that masking has to happen in
//     the column list this route selects, based on the caller's real role.
//  2. RLS on the raw `products` table depends on current_role_is(), which
//     still references the old auth_id column (see the security-fix SQL
//     delivered earlier, not yet run) — any direct client write against
//     `products` fails today regardless of role. Routing through here
//     bypasses that broken RLS the same way every other write in this app
//     already does.
export async function GET(req: NextRequest) {
  const user = await getAppUser();
  if (!user) return NextResponse.json({ error: t("common.unauthorized") }, { status: 401 });

  try {
    const products = await fetchProductsServer(supabaseAdmin(), {
      isManager: (user.role === "manager" || user.role === "admin"),
      activeOnly: req.nextUrl.searchParams.get("activeOnly") !== "false",
      search: req.nextUrl.searchParams.get("search") ?? undefined,
      limit: Number(req.nextUrl.searchParams.get("limit")) || undefined,
      stockGroupId: req.nextUrl.searchParams.get("stockGroup") ?? undefined,
    });
    return NextResponse.json({ products });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : t("products.loadFailed") }, { status: 400 });
  }
}

function toDbPayload(input: Partial<Product> & { name?: string }) {
  const payload: Record<string, unknown> = {};
  if (input.name !== undefined) payload.description = input.name;
  if (input.sku !== undefined) payload.sku = input.sku;
  if (input.price !== undefined) payload.price = input.price;
  if (input.cost !== undefined) payload.cost = input.cost;
  if (input.default_qty !== undefined) payload.default_qty = input.default_qty;
  if (input.barcode !== undefined) payload.barcode = input.barcode;
  if (input.rack_location !== undefined) payload.rack_location = input.rack_location;
  if (input.is_active !== undefined) payload.is_active = input.is_active;
  // Stock on hand is never negative — a shelf holds nothing or something.
  if (input.stock_on_hand !== undefined) {
    payload.stock_on_hand =
      input.stock_on_hand == null ? null : Math.max(0, Math.round(Number(input.stock_on_hand) || 0));
  }
  if (input.category !== undefined) payload.Product_category = input.category;
  if (input.brand !== undefined) payload.brand = input.brand?.trim() || null;
  // Manager-entered overrides. Writing null is meaningful here — it's how you
  // clear an override and hand the figure back to the derived value — so
  // these check `!== undefined`, not truthiness.
  if (input.vac_override !== undefined) payload.vac_override = input.vac_override;
  if (input.vac_china_override !== undefined) payload.vac_china_override = input.vac_china_override;
  if (input.stock_arrival_date !== undefined) payload.stock_arrival_date = input.stock_arrival_date;
  if (input.stock_holding_days_override !== undefined) {
    payload.stock_holding_days_override = input.stock_holding_days_override;
  }
  for (const k of ["supplier", "country_of_origin", "hs_code"] as const) {
    if (input[k] !== undefined) payload[k] = String(input[k] ?? "").trim() || null;
  }
  // Blank, zero or unreadable is "not set"; the database refuses a negative.
  for (const k of ["carton_qty", "carton_cbm", "carton_weight_kg"] as const) {
    if (input[k] === undefined) continue;
    const n = Number(input[k]);
    payload[k] = Number.isFinite(n) && n > 0 ? (k === "carton_qty" ? Math.max(1, Math.round(n)) : n) : null;
  }
  return payload;
}

// Retries a write without the override columns when they don't exist yet
// (migration not run). Keeps the rest of the product editable in the
// meantime instead of failing the whole save.
const OVERRIDE_KEYS = [
  "vac_override",
  "vac_china_override",
  "stock_arrival_date",
  "stock_holding_days_override",
] as const;

function isMissingOverrideColumn(message: string): boolean {
  return OVERRIDE_KEYS.some((k) => message.includes(k));
}

function withoutOverrides(payload: Record<string, unknown>): Record<string, unknown> {
  const copy = { ...payload };
  for (const k of OVERRIDE_KEYS) delete copy[k];
  return copy;
}

type Write = (payload: Record<string, unknown>) => PromiseLike<{ data: any; error: { message: string } | null }>;

// Runs the write, taking out whichever optional columns the database turns
// out not to have. It names one missing column at a time, so all are tried.
// What was typed and could not be stored is reported, never dropped silently.
async function writeDroppingMissing(payload: Record<string, unknown>, write: Write) {
  let current = payload;
  let overridesDropped = false;
  let brandDropped = false;
  let extrasDropped = false;
  let { data, error } = await write(current);
  for (let i = 0; error && i < 3; i++) {
    if ("brand" in current && isMissingBrandColumn(error)) {
      brandDropped = current.brand != null;
      current = { ...current };
      delete current.brand;
    } else if (EXTRA_KEYS.some((k) => k in current) && isMissingExtraColumn(error)) {
      // "China", the form's own default, is not a loss: RUN-ME-58 fills it in.
      extrasDropped = EXTRA_KEYS.some(
        (k) => current[k] != null && !(k === "country_of_origin" && current[k] === "China")
      );
      current = { ...current };
      for (const k of EXTRA_KEYS) delete current[k];
    } else if (isMissingOverrideColumn(error.message)) {
      overridesDropped = OVERRIDE_KEYS.some((k) => current[k] != null);
      current = withoutOverrides(current);
    } else break;
    ({ data, error } = await write(current));
  }
  return { data, error, overridesDropped, brandDropped, extrasDropped };
}

export async function POST(req: NextRequest) {
  const user = await getAppUser();
  if (!user || (user.role !== "manager" && user.role !== "admin")) {
    return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
  }
  const { confirmNoCost, ...body } = (await req.json()) as Partial<Product> & {
    name?: string;
    confirmNoCost?: boolean;
  };
  // A new article needs a cost: a manager is refused, an admin is asked
  // first (lib/articleCost.ts).
  const verdict = noCostVerdict(user.role, hasCost(body.cost) ? 0 : 1, confirmNoCost === true);
  if (verdict === "refuse") {
    return NextResponse.json({ error: t("products.costRequired"), code: "cost_required" }, { status: 422 });
  }
  if (verdict === "confirm") {
    return NextResponse.json({ error: t("products.noCostBody"), needsConfirmation: "no_cost" }, { status: 409 });
  }
  const payload = toDbPayload(body);
  const admin = supabaseAdmin();
  const { data, error, overridesDropped, brandDropped, extrasDropped } = await writeDroppingMissing(payload, (p) =>
    admin.from("products").insert(p).select().single()
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ product: productFromRow(data), overridesDropped, brandDropped, extrasDropped });
}

export async function PATCH(req: NextRequest) {
  const user = await getAppUser();
  if (!user || (user.role !== "manager" && user.role !== "admin")) {
    return NextResponse.json({ error: t("common.managerAccessRequired") }, { status: 403 });
  }
  const { id, confirmNoCost, ...rest } = (await req.json()) as Partial<Product> & {
    id: string;
    name?: string;
    confirmNoCost?: boolean;
  };
  if (!id) return NextResponse.json({ error: t("common.idRequired") }, { status: 400 });
  const payload = toDbPayload(rest);
  const admin = supabaseAdmin();
  // A combo's stock comes from its parts (RUN-ME-39) and moving it moves
  // them, so the figure the form opened with is never written back: if a
  // sale happened while the form was open, writing it would undo the sale
  // on every part.
  if ("stock_on_hand" in payload) {
    try {
      if (await isCombo(admin, id)) delete payload.stock_on_hand;
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
    }
  }
  // A cost, once there, is not cleared (lib/articleCost.ts): a manager is
  // refused, an admin asked first. An article that has no cost yet is edited
  // as before.
  if (rest.cost !== undefined && !hasCost(rest.cost)) {
    const { data: current } = await admin.from("products").select("cost").eq("id", id).maybeSingle();
    const verdict = noCostVerdict(user.role, hasCost(current?.cost) ? 1 : 0, confirmNoCost === true);
    if (verdict === "refuse") {
      return NextResponse.json({ error: t("products.costCantBeCleared"), code: "cost_required" }, { status: 422 });
    }
    if (verdict === "confirm") {
      return NextResponse.json({ error: t("products.noCostBody"), needsConfirmation: "no_cost" }, { status: 409 });
    }
  }
  const { error, overridesDropped, brandDropped, extrasDropped } = await writeDroppingMissing(payload, (p) =>
    admin.from("products").update(p).eq("id", id)
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  // Don't claim a clean save when the four Additional Details figures were
  // silently dropped because the migration hasn't been run — that's exactly
  // the "input that discards what you typed" this feature existed to avoid.
  return NextResponse.json({ ok: true, overridesDropped, brandDropped, extrasDropped });
}
