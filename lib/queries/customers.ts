import type { SupabaseClient } from "@supabase/supabase-js";
import type { Customer } from "@/lib/types/db";
import { fetchAllPages } from "@/lib/paging";

const SELECT =
  "id, code, name, group_name, address, phone, district, vat_number, overdue_threshold_days, is_active, created_at, updated_at, salesman_id";

export async function fetchCustomers(
  supabase: SupabaseClient,
  opts: { search?: string } = {}
): Promise<Customer[]> {
  let q = supabase.from("customers").select(SELECT).eq("is_active", true).order("name");
  if (opts.search) {
    q = q.or(`name.ilike.%${opts.search}%,code.ilike.%${opts.search}%,group_name.ilike.%${opts.search}%`);
  }
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

// Every customer, active or not, with only what the Customers summary card
// needs. Inactive ones are here because a customer taken off the list can
// still owe money, and the card has to be able to name them.
export type CustomerDirectoryRow = Pick<
  Customer,
  "id" | "code" | "name" | "is_active" | "created_at" | "overdue_threshold_days"
>;

export async function fetchCustomerDirectory(supabase: SupabaseClient): Promise<CustomerDirectoryRow[]> {
  return fetchAllPages<CustomerDirectoryRow>(
    (from, to) =>
      supabase
        .from("customers")
        .select("id, code, name, is_active, created_at, overdue_threshold_days")
        .order("id")
        .range(from, to) as never,
    { keyOf: (c) => c.id }
  );
}

// Next code = highest existing numeric code + 1 (§Customers: "make sure the
// customer code starts from the next number"). Not a hard rule, just a sane
// starting point whoever is adding the customer can still change. Lives here
// rather than in one screen because three places now offer a new customer a
// code — the new-customer form, the import sample sheet, and the Settings
// data sheet's Add row — and they must not drift apart.
export async function nextCustomerCode(supabase: SupabaseClient): Promise<number> {
  const { data } = await supabase.from("customers").select("code");
  return (
    (data ?? []).reduce((max, r) => {
      const n = parseInt(r.code, 10);
      return Number.isFinite(n) && n > max ? n : max;
    }, 20000) + 1
  );
}

// country_code may not exist until scratchpad/zones-and-payer-details-migration.sql
// is run — retried without it rather than failing the whole save.
export async function createCustomer(supabase: SupabaseClient, input: Partial<Customer>) {
  const { error } = await supabase.from("customers").insert(input);
  if (error && input.country_code !== undefined) {
    const { country_code: _drop, ...rest } = input;
    const retry = await supabase.from("customers").insert(rest);
    if (retry.error) throw retry.error;
    return;
  }
  if (error) throw error;
}

export async function updateCustomer(
  supabase: SupabaseClient,
  id: string,
  input: Partial<Customer>
) {
  // A write the database declines (row security) reports no error and changes
  // nothing, so ask for the row back: an empty answer means it did not apply.
  let { data, error } = await supabase.from("customers").update(input).eq("id", id).select("id");
  if (error && input.country_code !== undefined) {
    const { country_code: _drop, ...rest } = input;
    ({ data, error } = await supabase.from("customers").update(rest).eq("id", id).select("id"));
  }
  if (error) throw error;
  if (!data || data.length === 0) {
    throw new Error("The customer was not changed — you may not have permission to edit it.");
  }
}

// Soft delete (is_active=false) rather than a hard DELETE — a customer
// with existing orders/payments can't be hard-deleted without breaking
// that financial history, and "Delete" in the Customer Detail screen means
// "remove from the active list," not "erase the record."
export async function deleteCustomer(supabase: SupabaseClient, id: string) {
  const { error } = await supabase.from("customers").update({ is_active: false }).eq("id", id);
  if (error) throw error;
}
