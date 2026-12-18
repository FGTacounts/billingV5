import { NextRequest, NextResponse } from "next/server";
import { findProductPhoto, fetchDriveFileBytes, fetchDriveThumbnail } from "@/lib/google-drive";
import { getAppUser } from "@/lib/auth";
import { createHash } from "node:crypto";
import { t } from "@/lib/i18n";
import { supabaseAdmin } from "@/lib/supabase/admin";

export const runtime = "nodejs";

// Checking who is asking costs two round trips to Supabase (verify the token,
// read the staff row). A product grid asks for a hundred photos in the same
// second with the same login, so that was two hundred identical checks.
//
// A login that has just been verified is remembered for one minute, by a hash
// of the credential it presented — never the credential itself. Nothing is
// served without a verified login: the first photo of every minute still does
// the full check, and a forged or missing credential never gets into this map
// because only a SUCCESSFUL check writes to it. The cost is that a member of
// staff who is deactivated can still load product PHOTOS for up to a minute
// longer. This shortcut exists in this route only; nothing that reads or
// writes business data uses it.
const VERIFIED_FOR_MS = 60_000;
const verified = new Map<string, number>();

function credentialKey(req: NextRequest): string | null {
  const bearer = req.headers.get("authorization");
  const session = req.cookies
    .getAll()
    .filter((c) => c.name.startsWith("sb-"))
    .map((c) => `${c.name}=${c.value}`)
    .join(";");
  const presented = bearer || session;
  return presented ? createHash("sha256").update(presented).digest("hex") : null;
}

async function isSignedIn(req: NextRequest): Promise<boolean> {
  const key = credentialKey(req);
  const now = Date.now();
  if (key) {
    const until = verified.get(key);
    if (until && until > now) return true;
  }
  const user = await getAppUser();
  if (!user) return false;
  if (key) {
    verified.set(key, now + VERIFIED_FOR_MS);
    if (verified.size > 500) for (const [k, v] of verified) if (v <= now) verified.delete(k);
  }
  return true;
}

// Shared stock and combos share a photo (owner, 2026-12-18): a SKU with no
// photo of its own shows the first one found among the SKUs sharing its
// stock, then (for a combo, or a SKU on a combo's shelf) its parts'.
//
// WHY it is cached (2026-12-18, "image load time is very slow"): most of the
// catalogue has no photo of its own, and the first version asked Supabase
// 2–4 questions for EVERY such tile, then looked each candidate up in Drive
// one after another. A grid of a hundred products was hundreds of round trips.
// Now the shelf/combo links for the whole catalogue are read once (two small
// queries) and kept for ten minutes; resolving a tile is then a memory lookup.
type LinkGraph = {
  byId: Map<string, { sku: string; group: string | null }>;
  idBySku: Map<string, string>;
  byGroup: Map<string, string[]>; // group -> SKUs, sorted
  partsOf: Map<string, string[]>; // combo id -> part ids
};
const LINKS_TTL_MS = 10 * 60 * 1000;
let links: { graph: LinkGraph; at: number } | null = null;
let linksInFlight: Promise<LinkGraph> | null = null;

async function readAll<T>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

async function loadLinkGraph(): Promise<LinkGraph> {
  const admin = supabaseAdmin();
  const [products, parts] = await Promise.all([
    readAll<{ id: string; sku: string; stock_group_id: string | null }>((f, t) =>
      admin.from("products").select("id, sku, stock_group_id").order("id").range(f, t)
    ),
    readAll<{ combo_id: string; part_id: string }>((f, t) =>
      admin.from("product_combo_parts").select("combo_id, part_id").order("combo_id").range(f, t)
    ).catch(() => [] as { combo_id: string; part_id: string }[]),
  ]);
  const graph: LinkGraph = { byId: new Map(), idBySku: new Map(), byGroup: new Map(), partsOf: new Map() };
  for (const p of products) {
    graph.byId.set(p.id, { sku: p.sku, group: p.stock_group_id });
    graph.idBySku.set(p.sku, p.id);
    if (p.stock_group_id) {
      const list = graph.byGroup.get(p.stock_group_id) ?? [];
      list.push(p.sku);
      graph.byGroup.set(p.stock_group_id, list);
    }
  }
  for (const list of graph.byGroup.values()) list.sort();
  for (const r of parts) {
    const list = graph.partsOf.get(r.combo_id) ?? [];
    list.push(r.part_id);
    graph.partsOf.set(r.combo_id, list);
  }
  return graph;
}

async function linkGraph(): Promise<LinkGraph> {
  const age = links ? Date.now() - links.at : Infinity;
  const refresh = () =>
    (linksInFlight ??= loadLinkGraph()
      .then((graph) => {
        links = { graph, at: Date.now() };
        return graph;
      })
      .finally(() => {
        linksInFlight = null;
      }));
  if (links && age < LINKS_TTL_MS) return links.graph;
  // Stale: answer from what we have and refresh behind the scenes.
  if (links) {
    refresh().catch(() => {});
    return links.graph;
  }
  return refresh();
}

async function linkedPhoto(sku: string) {
  try {
    const g = await linkGraph();
    const myId = g.idBySku.get(sku);
    if (!myId) return null;
    const group = g.byId.get(myId)?.group ?? null;
    const shelf = group ? g.byGroup.get(group) ?? [sku] : [sku];
    const partSkus = new Set<string>();
    for (const s of shelf) {
      const id = g.idBySku.get(s);
      for (const partId of (id && g.partsOf.get(id)) || []) {
        const part = g.byId.get(partId);
        if (part) partSkus.add(part.sku);
      }
    }
    const candidates = [...shelf.filter((s) => s !== sku), ...[...partSkus].sort()].slice(0, 12);
    if (!candidates.length) return null;
    // Looked up together, first in order wins — once the Drive map is warm
    // each lookup is in memory anyway.
    const found = await Promise.all(candidates.map((s) => findProductPhoto(s).catch(() => null)));
    return found.find(Boolean) ?? null;
  } catch {
    // best effort — no linked photo
  }
  return null;
}

export async function GET(req: NextRequest) {
  if (!(await isSignedIn(req))) return NextResponse.json({ error: t("common.unauthorized") }, { status: 401 });

  const sku = req.nextUrl.searchParams.get("sku");
  if (!sku) return NextResponse.json({ error: t("products.skuRequired") }, { status: 400 });

  try {
    const file = (await findProductPhoto(sku)) ?? (await linkedPhoto(sku));
    if (!file) {
      // Cache the miss too. Most of a catalogue has no photo, and without
      // this every one of those products re-asked on every single page view.
      return new NextResponse(null, {
        status: 404,
        headers: { "Cache-Control": "private, max-age=3600" },
      });
    }
    // A grid asks for a width and gets Drive's thumbnail at that size. Only
    // the zoomed detail view asks for the original — CLAUDE.md is explicit
    // that a grid never gets a full-resolution image, and this endpoint was
    // handing every tile the whole file.
    const requested = Number(req.nextUrl.searchParams.get("w"));
    const width = Number.isFinite(requested) && requested > 0 ? Math.min(1024, Math.round(requested)) : null;

    let image: { bytes: ArrayBuffer; contentType: string } | null = null;
    if (width) image = await fetchDriveThumbnail(file.id, width);
    // No thumbnail yet (Drive has not rendered one for a new upload) — the
    // original is better than an empty tile.
    const { bytes, contentType } = image ?? (await fetchDriveFileBytes(file.id));
    return new NextResponse(bytes, {
      headers: {
        "Content-Type": contentType,
        // Product photos essentially never change, and the URL is keyed by
        // SKU. Five minutes meant re-downloading every image through the
        // server several times an hour; a day with background revalidation
        // means the second visit is instant.
        "Cache-Control": "private, max-age=86400, stale-while-revalidate=604800",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : t("products.driveError") },
      { status: 502 }
    );
  }
}
