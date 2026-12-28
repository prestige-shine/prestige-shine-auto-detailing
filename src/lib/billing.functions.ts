import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import { type BillingDatabase, docStatuses, paymentMethods } from "./billing.types";
import { withBillingListStatus } from "./billing-list-status";
import { billingTotals } from "./billing-money";

type Context = { supabase: SupabaseClient<Database>; userId: string };
async function dbFor(context: Context) {
  if (!managementEnabled(process.env))
    throw new Error("Billing is only enabled in the isolated local preview.");
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error("Admin access required.");
  return context.supabase as unknown as SupabaseClient<BillingDatabase>;
}
type DbError = { code?: string; message?: string } | null;
const approved = new Set([
  "Choose the applicable tax treatment before issuing",
  "Only a draft can be edited",
  "Converted invoice must retain the accepted quote prices and vehicle",
  "Active invoice or payments must be resolved first",
  "Invalid document status change",
  "Only an accepted quote can be converted",
  "Payment request already used",
  "Issue the invoice before recording payment",
  "Payment exceeds invoice balance or is invalid",
  "Payment date cannot be in the future",
  "Invoice is not issued",
  "A reversal reason is required",
  "Invalid discount",
  "Document total exceeds limit",
  "Invalid line item",
  "Invalid line vehicle",
  "Choose either a document vehicle or line vehicles",
  "Choose an active vehicle belonging to this customer",
  "Invalid line item quantity or price",
  "Enter between 1 and 50 line items",
  "Confirm tax and issue date first",
]);
function check(error: DbError) {
  if (!error) return;
  if (error.code === "42501") throw new Error("Admin access required.");
  if (error.code === "22023" && error.message && approved.has(error.message))
    throw new Error(error.message);
  if (error.code === "PGRST116" || error.code === "P0002")
    throw new Error("Record not found or no longer available.");
  if (error.code === "PGRST202" || error.code === "PGRST205" || error.code === "42P01")
    throw new Error("Billing database setup is not available yet.");
  throw new Error("Unable to complete billing request. Please retry.");
}
const id = z.string().uuid();
const blank = z.string().trim().nullable();
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + "T00:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
  }, "Invalid date");
const cents = z.number().int().min(0).max(100000000);
const input = z.object({
  id: id.optional(),
  document_type: z.enum(["quote", "invoice"]),
  customer_id: id,
  vehicle_id: id.nullable(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1).max(300),
        quantity: z.number().int().min(1).max(1000),
        unit_cents: cents,
        vehicle_id: id.optional(),
        vehicle_label: z.string().min(1).max(400).optional(),
      }),
    )
    .min(1)
    .max(50),
  discount_cents: cents,
  tax_bps: z.number().int().min(0).max(3000).nullable(),
  notes: blank.transform((v) => v || null).refine((v) => v === null || v.length <= 10000),
  due_date: date.nullable(),
});

export const listBillingDocuments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z
      .object({
        search: z.string().trim().max(200),
        kind: z.enum(["all", "quote", "invoice"]),
        page: z.number().int().min(0).max(10000),
      })
      .parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    let q = db
      .from("management_documents")
      .select("*", { count: "exact" })
      .order("created_at", { ascending: false })
      .order("id")
      .range(data.page * 25, data.page * 25 + 24);
    if (data.kind !== "all") q = q.eq("document_type", data.kind);
    const search = data.search.replace(/[\\%_]/g, "\\$&");
    if (search) q = q.ilike("bill_to_name", "%" + search + "%");
    const r = await q;
    check(r.error);
    return { rows: await withBillingListStatus(db, r.data ?? []), count: r.count ?? 0 };
  });
export const getBillingDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const [doc, payments] = await Promise.all([
      db.from("management_documents").select("*").eq("id", data.id).single(),
      db
        .from("management_payments")
        .select("*", { count: "exact" })
        .eq("invoice_id", data.id)
        .order("created_at", { ascending: false })
        .limit(500),
    ]);
    check(doc.error);
    check(payments.error);
    if (!doc.data) throw new Error("Document not found.");
    const rows = payments.data ?? [];
    if ((payments.count ?? rows.length) > rows.length)
      throw new Error(
        "Too many payments to safely display the balance. Contact support before continuing.",
      );
    const paid = rows.reduce((total, row) => total + (row.reversed_at ? 0 : row.amount_cents), 0);
    return {
      doc: doc.data,
      payments: rows,
      paid,
      balance: doc.data.total_cents === null ? null : doc.data.total_cents - paid,
    };
  });
export const saveBillingDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => input.parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    billingTotals(data.items, data.discount_cents, data.tax_bps);
    const r = await db.rpc("management_save_document", {
      p_id: data.id ?? null,
      p_type: data.document_type,
      p_customer_id: data.customer_id,
      p_vehicle_id: data.vehicle_id,
      p_items: data.items as Json,
      p_discount_cents: data.discount_cents,
      p_tax_bps: data.tax_bps,
      p_notes: data.notes,
      p_due_date: data.due_date,
    });
    check(r.error);
    if (!r.data) throw new Error("Document not saved.");
    return { id: r.data };
  });
export const changeBillingStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id, status: z.enum(docStatuses) }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const r = await db.rpc("management_transition_document", {
      p_id: data.id,
      p_status: data.status,
    });
    check(r.error);
    if (!r.data) throw new Error("Status not changed.");
    return { id: r.data };
  });
export const convertBillingQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const r = await db.rpc("management_convert_quote", { p_id: data.id });
    check(r.error);
    if (!r.data) throw new Error("Quote not converted.");
    return { id: r.data };
  });
export const recordBillingPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z
      .object({
        id,
        invoice_id: id,
        amount_cents: cents.min(1),
        method: z.enum(paymentMethods),
        paid_on: date,
        reference: z
          .string()
          .trim()
          .max(300)
          .nullable()
          .transform((v) => v || null),
      })
      .parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const r = await db.rpc("management_record_payment", {
      p_id: data.id,
      p_invoice_id: data.invoice_id,
      p_amount_cents: data.amount_cents,
      p_method: data.method,
      p_paid_on: data.paid_on,
      p_reference: data.reference,
    });
    check(r.error);
    if (!r.data) throw new Error("Payment not recorded.");
    return { id: r.data };
  });
export const reverseBillingPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z.object({ id, reason: z.string().trim().min(1).max(300) }).parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const r = await db.rpc("management_reverse_payment", { p_id: data.id, p_reason: data.reason });
    check(r.error);
    if (!r.data) throw new Error("Payment not reversed.");
    return { id: r.data };
  });
