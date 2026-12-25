import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { getAppUser } from "@/lib/auth";
import { supabaseCaller } from "@/lib/supabase/server";
import { fetchOrders } from "@/lib/queries/orders";
import { BILLED_STATUSES } from "@/lib/billedStatuses";
import { fetchCustomers } from "@/lib/queries/customers";
import { fetchProductsServer } from "@/lib/products-server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { fetchPayments } from "@/lib/queries/payments";
import { subtotal, vat, total } from "@/lib/money";
import { PRODUCT_SAMPLE_HEADERS } from "@/lib/importSamples";
import { fetchAllPages } from "@/lib/paging";
import { compareExpenses } from "@/lib/expenseOrder";

export const runtime = "nodejs";

// Manager-only (§11: "only Manager can export Excel").
export async function GET(req: NextRequest) {
  const user = await getAppUser();
  if (!user || (user.role !== "manager" && user.role !== "admin")) {
    return NextResponse.json({ error: "Manager access required" }, { status: 403 });
  }

  const type = req.nextUrl.searchParams.get("type") ?? "orders";
  const supabase = supabaseCaller();
  const wb = new ExcelJS.Workbook();

  if (type === "orders") {
    const sheet = wb.addWorksheet("Orders");
    sheet.columns = [
      { header: "Invoice #", key: "invoice", width: 12 },
      { header: "Date", key: "date", width: 14 },
      { header: "Customer", key: "customer", width: 30 },
      { header: "Salesman", key: "salesman", width: 18 },
      { header: "Status", key: "status", width: 14 },
      { header: "Subtotal", key: "subtotal", width: 14 },
      { header: "VAT", key: "vat", width: 12 },
      { header: "Total", key: "total", width: 14 },
    ];
    // One salesman's sale over a period (the app's salesman card, owner
    // 2026-12-01): billed orders only, by billing date — the orders behind
    // the Sale figure. `from`/`to` are ISO instants from the device, so its
    // own local days decide the edges, not this server's time zone.
    const sp = req.nextUrl.searchParams;
    const salesmanId = sp.get("salesmanId") ?? undefined;
    const fromParam = sp.get("from");
    const toParam = sp.get("to");
    const scoped = !!(salesmanId || fromParam || toParam);
    const orders = await fetchOrders(
      supabase,
      scoped
        ? {
            salesmanId,
            status: BILLED_STATUSES,
            from: fromParam ? new Date(fromParam) : undefined,
            to: toParam ? new Date(toParam) : undefined,
            limit: 5000,
          }
        : { limit: 1000 }
    );
    for (const o of orders) {
      // orders.subtotal/vat_amount/total are stored once approved; before
      // that, fall back to computing from the live line items.
      let sub = o.subtotal;
      let vatAmt = o.vat_amount;
      let tot = o.total;
      if (sub == null || vatAmt == null || tot == null) {
        const { data: items } = await supabase
          .from("order_items_safe")
          .select("unit_price, ordered_qty, picked_qty")
          .eq("order_id", o.id);
        const rows = items ?? [];
        sub = subtotal(rows);
        vatAmt = vat(rows);
        tot = total(rows);
      }
      sheet.addRow({
        invoice: o.invoice_number ?? "",
        date: scoped
          ? new Date((o as { billed_at?: string }).billed_at ?? o.created_at).toLocaleDateString("en-CA", { timeZone: "Asia/Dubai" })
          : new Date(o.created_at).toLocaleDateString(),
        customer: o.customer?.name ?? o.new_customer_note ?? "",
        salesman: o.salesman?.full_name ?? "",
        status: o.status,
        subtotal: sub,
        vat: vatAmt,
        total: tot,
      });
    }
  } else if (type === "customers") {
    // Column names match Billing Customers.xlsx / the Statement sheet
    // (§FGT_Billing_Supabase_Schema.xlsx) so this export can be re-uploaded
    // via Import as-is, round-trip.
    const sheet = wb.addWorksheet("Customers");
    sheet.columns = [
      { header: "Code", key: "code", width: 12 },
      { header: "CUSTOMER NAME", key: "name", width: 32 },
      { header: "GROUP NAME", key: "group", width: 20 },
      { header: "District", key: "district", width: 20 },
      { header: "Address", key: "address", width: 30 },
      { header: "VAT NO", key: "vat", width: 20 },
      { header: "Contact Details", key: "phone", width: 16 },
    ];
    const customers = await fetchCustomers(supabase);
    for (const c of customers) {
      sheet.addRow({
        code: c.code,
        name: c.name,
        group: c.group_name ?? "",
        district: c.district ?? "",
        address: c.address ?? "",
        vat: c.vat_number ?? "",
        phone: c.phone ?? "",
      });
    }
  } else if (type === "products") {
    // Every column the products import reads, under the sample sheet's own
    // headings and in its order (lib/importSamples.ts), so this file can be
    // edited and uploaded straight back. Active was missing: the export holds
    // inactive products too, and nothing in it said which they were.
    const sheet = wb.addWorksheet("Products");
    const widths: Record<string, number> = { ARTICLE: 14, DESCRIPTION: 32, BARCODE: 18, Category: 18, Brand: 18 };
    sheet.columns = PRODUCT_SAMPLE_HEADERS.map(({ key }) => ({ header: key, key, width: widths[key] ?? 12 }));
    const admin = supabaseAdmin();
    const products = await fetchProductsServer(admin, { isManager: true, activeOnly: false });
    // Shared stock (stock_group_id) and combo parts, as SKU lists.
    const skuOf = new Map(products.map((p) => [p.id, p.sku]));
    const byGroup = new Map<string, string[]>();
    for (const p of products) {
      const g = (p as { stock_group_id?: string | null }).stock_group_id;
      if (g) byGroup.set(g, [...(byGroup.get(g) ?? []), p.sku]);
    }
    const partsOf = new Map<string, string[]>();
    {
      let res = await admin.from("product_combo_parts").select("combo_id, part_id, qty");
      if (res.error) res = (await admin.from("product_combo_parts").select("combo_id, part_id")) as typeof res;
      for (const r of (res.data ?? []) as { combo_id: string; part_id: string; qty?: number }[]) {
        const sku = skuOf.get(r.part_id);
        if (!sku) continue;
        const label = (r.qty ?? 1) > 1 ? `${r.qty}x${sku}` : sku;
        partsOf.set(r.combo_id, [...(partsOf.get(r.combo_id) ?? []), label]);
      }
    }
    for (const p of products) {
      const g = (p as { stock_group_id?: string | null }).stock_group_id;
      const shared = g ? (byGroup.get(g) ?? []).filter((s) => s !== p.sku) : [];
      // Keyed by heading; a heading the sample adds later and this misses
      // comes out as a blank column, never a shifted one.
      const row: Record<string, string | number> = {
        ARTICLE: p.sku,
        DESCRIPTION: p.name,
        PRICE: p.price,
        Cost: p.cost ?? "",
        Stock: p.stock_on_hand ?? "",
        "Default Qty": p.default_qty ?? "",
        Rack: p.rack_location ?? "",
        BARCODE: p.barcode ?? "",
        Category: p.category ?? "",
        Brand: p.brand ?? "",
        Active: p.is_active ? "yes" : "no",
        // What a manager entered or imported. Blank means worked out from
        // purchases; writing the worked-out figure here would pin it on the
        // next upload.
        VAC: p.vac_override ?? "",
        "GRN Date": p.stock_arrival_date ?? "",
        "Stock Holding Days": p.stock_holding_days_override ?? "",
        Supplier: p.supplier ?? "",
        COO: p.country_of_origin ?? "",
        "RMB Cost": p.vac_china_override ?? "",
        "Ctn Qty": p.carton_qty ?? "",
        CBM: p.carton_cbm ?? "",
        "Weight (kg)": p.carton_weight_kg ?? "",
        "HS Code": p.hs_code ?? "",
        "Shared Stock": shared.join(", "),
        "Combo Of": (partsOf.get(p.id) ?? []).sort().join(", "),
      };
      sheet.addRow(row);
    }
  } else if (type === "payments") {
    const sheet = wb.addWorksheet("Payments");
    sheet.columns = [
      { header: "Date", key: "date", width: 14 },
      { header: "Customer", key: "customer", width: 30 },
      { header: "Amount", key: "amount", width: 14 },
      { header: "Method", key: "method", width: 12 },
      { header: "Receipt No", key: "receipt", width: 14 },
      { header: "Status", key: "status", width: 12 },
    ];
    const payments = await fetchPayments(supabase);
    for (const p of payments) {
      sheet.addRow({
        date: new Date(p.created_at).toLocaleDateString(),
        customer: p.customer?.name ?? "",
        amount: p.amount,
        method: p.cheque_number ? "Cheque" : "Cash",
        receipt: p.receipt_number ?? "",
        status: p.status,
      });
    }
  } else if (type === "expenses") {
    const sheet = wb.addWorksheet("Expenses");
    sheet.columns = [
      { header: "Date", key: "date", width: 14 },
      { header: "Type", key: "type", width: 12 },
      { header: "Category", key: "category", width: 20 },
      { header: "Description", key: "description", width: 30 },
      { header: "Amount", key: "amount", width: 14 },
      { header: "Notes", key: "notes", width: 30 },
    ];
    // Every expense, not the first 1,000 (lib/paging.ts), in the list's own
    // "Newest first" order (lib/expenseOrder.ts).
    const admin = supabaseAdmin();
    const expenses = await fetchAllPages<{
      id: string; date: string; type: string; category: string | null;
      description: string | null; amount: number; notes: string | null;
    }>(
      (lo, hi) =>
        admin
          .from("expenses")
          .select("id, date, type, category, description, amount, notes")
          .order("id")
          .range(lo, hi) as never,
      { keyOf: (e) => e.id }
    );
    expenses.sort(compareExpenses("date_desc"));
    for (const e of expenses) {
      sheet.addRow({
        date: new Date(e.date).toLocaleDateString(),
        type: e.type,
        category: e.category ?? "",
        description: e.description ?? "",
        amount: e.amount,
        notes: e.notes ?? "",
      });
    }
  } else {
    return NextResponse.json({ error: "Unknown export type" }, { status: 400 });
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(buffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${type}.xlsx"`,
    },
  });
}
