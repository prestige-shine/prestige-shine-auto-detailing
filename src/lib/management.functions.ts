import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import {
  appointmentStatuses,
  vehicleLabel,
  type ManagementDatabase,
  type CalendarEntry,
} from "./management.types";
import { shiftShopDate, shopTimeToUtc } from "./shop-time";

type Context = { supabase: SupabaseClient<Database>; userId: string };
async function admin(context: Context) {
  const { data, error } = await context.supabase.rpc("has_role", {
    _user_id: context.userId,
    _role: "admin",
  });
  if (error || data !== true) throw new Error("Admin access required.");
}
async function dbFor(context: Context) {
  if (!managementEnabled(process.env)) throw new Error("Management testing is not enabled here.");
  await admin(context);
  // Same user-scoped client and JWT; only the schema typing is extended.
  return context.supabase as unknown as SupabaseClient<ManagementDatabase>;
}
function check(error: { code?: string; message?: string } | null) {
  if (!error) return;
  if (
    error.code === "23514" &&
    [
      "No availability saved for this date. Import and review the month first.",
      "This date is unavailable. Choose an open date or review your availability.",
      "The reservation is outside the saved availability hours.",
      "Reservation is too long for this calendar",
    ].includes(error.message ?? "")
  )
    throw new Error(error.message);
  if (error.code === "23P01") {
    if (error.message === "This vehicle already has an overlapping appointment. Edit its existing booking instead.")
      throw new Error(error.message);
    throw new Error("This appointment overlaps another booking. Review the schedule and explicitly approve a manual overlap, or choose another time.");
  }
  if (error.code === "23505")
    throw new Error("This record already exists or the enquiry is already linked.");
  if (error.code === "23503") throw new Error("Choose a vehicle belonging to this customer.");
  if (error.code === "PGRST116") throw new Error("Record not found or no longer accessible.");
  throw new Error("Unable to save or load this record. Please retry.");
}
const id = z.string().uuid();
const optional = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => v || null);
const notes = optional(10000);
const customerSchema = z.object({
  confirm_duplicate: z.boolean().optional().default(false),
  id: id.optional(),
  display_name: z.string().trim().min(1).max(200),
  contact_type: z.enum(["individual", "commercial"]),
  email: z
    .union([z.string().trim().max(320).email(), z.literal(""), z.null()])
    .transform((v) => v || null),
  phone: optional(64),
  notes,
});
const vehicleSchema = z.object({
  id: id.optional(),
  customer_id: id,
  make: z.string().trim().min(1).max(100),
  model: z.string().trim().min(1).max(100),
  model_year: z.number().int().min(1900).max(2100).nullable(),
  color: optional(80),
  category: optional(100),
  notes,
});
const appointmentSchema = z.object({
  id: id.optional(),
  customer_id: id,
  vehicle_id: id,
  service_summary: z.string().trim().min(1).max(300),
  starts_local: z.string().length(16),
  ends_local: z.string().length(16),
  status: z.enum(appointmentStatuses),
  manual_overlap_requested: z.boolean().optional().default(false),
  notes,
});
export const managementAvailability = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await admin(context);
    return { enabled: managementEnabled(process.env) };
  });

export const managementCustomers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z
      .object({ search: z.string().trim().max(200), page: z.number().int().min(0).max(10000) })
      .parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const q = db
      .from("customers")
      .select("*", { count: "exact" })
      .is("archived_at", null)
      .order("display_name")
      .order("id")
      .range(data.page * 25, data.page * 25 + 24);
    // Escape SQL LIKE pattern metacharacters; the input is passed via the API, not interpolated SQL.
    const search = data.search.replace(/[\\%_]/g, "\\$&");
    const result = await (search ? q.ilike("display_name", "%" + search + "%") : q);
    check(result.error);
    return { rows: result.data ?? [], count: result.count ?? 0 };
  });
export const managementCustomerDetail = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const [customer, vehicles, links] = await Promise.all([
      db.from("customers").select("*").eq("id", data.id).single(),
      db
        .from("vehicles")
        .select("*")
        .eq("customer_id", data.id)
        .is("archived_at", null)
        .order("make")
        .order("model"),
      db
        .from("lead_customer_links")
        .select("*")
        .eq("customer_id", data.id)
        .order("created_at", { ascending: false }),
    ]);
    check(customer.error);
    check(vehicles.error);
    check(links.error);
    if (!customer.data) throw new Error("Customer not found.");
    return { customer: customer.data, vehicles: vehicles.data ?? [], links: links.data ?? [] };
  });
export const saveManagementCustomer = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => customerSchema.parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const { id: recordId, confirm_duplicate, ...fields } = data;
    if (!confirm_duplicate) {
      const matches = await db.rpc("management_customer_matches", {
        p_name: fields.display_name,
        p_email: fields.email,
        p_phone: fields.phone,
        p_exclude: recordId ?? null,
      });
      check(matches.error);
      if (matches.data?.length) return { saved: false as const, matches: matches.data };
    }
    const r = await (
      recordId
        ? db.from("customers").update(fields).eq("id", recordId).is("archived_at", null)
        : db.from("customers").insert(fields)
    )
      .select("id")
      .single();
    check(r.error);
    if (!r.data) throw new Error("Customer not saved.");
    return { saved: true as const, id: r.data.id };
  });
export const saveManagementVehicle = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => vehicleSchema.parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const { id: recordId, ...fields } = data;
    const parent = await db
      .from("customers")
      .select("id")
      .eq("id", fields.customer_id)
      .is("archived_at", null)
      .single();
    check(parent.error);
    const r = await (
      recordId
        ? db
            .from("vehicles")
            .update(fields)
            .eq("id", recordId)
            .eq("customer_id", fields.customer_id)
            .is("archived_at", null)
        : db.from("vehicles").insert(fields)
    )
      .select("id")
      .single();
    check(r.error);
    if (!r.data) throw new Error("Vehicle not saved.");
    return r.data;
  });
export const linkManagementEnquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z.object({ lead_id: id, customer_id: id, vehicle_id: id.nullable() }).parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const r = await db.from("lead_customer_links").insert(data).select("id").single();
    check(r.error);
    if (!r.data) throw new Error("Enquiry not linked.");
    return r.data;
  });
export const managementEnquiryIntake = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ id }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const [lead, link] = await Promise.all([
      db.from("leads").select("*").eq("id", data.id).single(),
      db.from("lead_customer_links").select("*").eq("lead_id", data.id).maybeSingle(),
    ]);
    check(lead.error);
    check(link.error);
    if (!lead.data) throw new Error("Enquiry not found.");
    const matches = await db.rpc("management_customer_matches", {
      p_name: lead.data.full_name,
      p_email: lead.data.email,
      p_phone: lead.data.phone,
      p_exclude: null,
    });
    check(matches.error);
    return { lead: lead.data, link: link.data, matches: matches.data ?? [] };
  });

export const intakeManagementEnquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z
      .object({
        lead_id: id,
        customer_id: id.nullable(),
        vehicle_id: id.nullable(),
        add_vehicle: z.boolean(),
        confirm_duplicate: z.boolean(),
        contact_type: z.enum(["individual", "commercial"]),
      })
      .parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const result = await db.rpc("management_intake_enquiry", {
      p_lead: data.lead_id,
      p_customer: data.customer_id,
      p_vehicle: data.vehicle_id,
      p_add_vehicle: data.add_vehicle,
      p_confirm_duplicate: data.confirm_duplicate,
      p_contact_type: data.contact_type,
    });
    if (result.error?.code === "23505")
      throw new Error("Enquiry already linked or possible duplicate customer. Refresh and review.");
    check(result.error);
    if (!result.data) throw new Error("Enquiry not linked.");
    return { customerId: result.data };
  });

export const managementCalendar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z.object({ day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const from = shopTimeToUtc(data.day + "T00:00");
    const to = shopTimeToUtc(shiftShopDate(data.day, 7) + "T00:00");
    const appointments = await db
      .from("appointments")
      .select("*")
      .lt("starts_at", to)
      .gt("ends_at", from)
      .order("starts_at")
      .order("id")
      .limit(501);
    check(appointments.error);
    const all = appointments.data ?? [];
    const rows = all.slice(0, 500);
    if (!rows.length) return { rows: [] as CalendarEntry[], truncated: false };
    const [customers, vehicles] = await Promise.all([
      db
        .from("customers")
        .select("id,display_name")
        .in("id", [...new Set(rows.map((r) => r.customer_id))]),
      db
        .from("vehicles")
        .select("id,model_year,make,model")
        .in("id", [...new Set(rows.map((r) => r.vehicle_id))]),
    ]);
    check(customers.error);
    check(vehicles.error);
    const names = new Map(customers.data?.map((r) => [r.id, r.display_name]));
    const cars = new Map(vehicles.data?.map((r) => [r.id, vehicleLabel(r)]));
    const entries: CalendarEntry[] = rows.map((r) => ({
      ...r,
      customer_name: names.get(r.customer_id) ?? "Customer",
      vehicle_name: cars.get(r.vehicle_id) ?? "Vehicle",
    }));
    return { rows: entries, truncated: all.length > 500 };
  });
export const saveManagementAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => appointmentSchema.parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const { id: recordId, starts_local, ends_local, ...rest } = data;
    const starts_at = shopTimeToUtc(starts_local);
    const ends_at = shopTimeToUtc(ends_local);
    if (ends_at <= starts_at) throw new Error("End time must be after start time.");
    const fields = { ...rest, starts_at, ends_at };
    // Check active parent and vehicle. Composite database FK enforces ownership even under concurrency.
    const [customer, vehicle] = await Promise.all([
      db
        .from("customers")
        .select("id")
        .eq("id", fields.customer_id)
        .is("archived_at", null)
        .single(),
      db
        .from("vehicles")
        .select("id")
        .eq("id", fields.vehicle_id)
        .eq("customer_id", fields.customer_id)
        .is("archived_at", null)
        .single(),
    ]);
    check(customer.error);
    check(vehicle.error);
    const r = await (
      recordId
        ? db
            .from("appointments")
            .update(fields)
            .eq("id", recordId)
            .eq("customer_id", fields.customer_id)
        : db.from("appointments").insert(fields)
    )
      .select("id")
      .single();
    check(r.error);
    if (!r.data) throw new Error("Appointment not saved.");
    return r.data;
  });
