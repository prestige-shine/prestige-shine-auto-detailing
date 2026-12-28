import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { managementEnabled } from "./management-gate";
import type { BillingDatabase } from "./billing.types";
import { withBillingListStatus } from "./billing-list-status";
import { vehicleLabel } from "./management.types";

const page = z.number().int().min(0).max(10000);
const size = 10;
export const customerHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) =>
    z
      .object({
        customerId: z.string().uuid(),
        vehicleId: z.string().uuid().nullable(),
        appointmentPage: page,
        documentPage: page,
      })
      .parse(value),
  )
  .handler(async ({ context, data }) => {
    if (!managementEnabled(process.env))
      throw new Error("History is only available in the isolated local preview.");
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || role.data !== true) throw new Error("Admin access required.");
    const db = context.supabase as unknown as SupabaseClient<BillingDatabase>;
    const customer = await db.from("customers").select("id").eq("id", data.customerId).single();
    if (customer.error || !customer.data)
      throw new Error("Customer not found or no longer accessible.");
    if (data.vehicleId) {
      const vehicle = await db
        .from("vehicles")
        .select("id")
        .eq("customer_id", data.customerId)
        .eq("id", data.vehicleId)
        .single();
      if (vehicle.error || !vehicle.data)
        throw new Error("Choose a vehicle belonging to this customer.");
    }
    const appts = db
      .from("appointments")
      .select("*", { count: "exact" })
      .eq("customer_id", data.customerId)
      .order("starts_at", { ascending: false })
      .order("id")
      .range(data.appointmentPage * size, data.appointmentPage * size + size - 1);
    const docs = db
      .from("management_documents")
      .select(
        "id,document_number,document_type,status,vehicle_label,line_vehicle_ids,total_cents,created_at,issued_at,due_date",
        { count: "exact" },
      )
      .eq("customer_id", data.customerId)
      .order("created_at", { ascending: false })
      .order("id")
      .range(data.documentPage * size, data.documentPage * size + size - 1);
    const [a, d] = await Promise.all([
      data.vehicleId ? appts.eq("vehicle_id", data.vehicleId) : appts,
      data.vehicleId ? docs.or(`vehicle_id.eq.${data.vehicleId},line_vehicle_ids.cs.{${data.vehicleId}}`) : docs,
    ]);
    if (a.error || d.error || a.count === null || d.count === null)
      throw new Error("Unable to load customer history. Please retry.");
    const rows = a.data ?? [];
    const vehicleIds = [...new Set(rows.map((r) => r.vehicle_id))];
    const names = new Map<string, string>();
    if (vehicleIds.length) {
      const result = await db
        .from("vehicles")
        .select("id,make,model,model_year")
        .eq("customer_id", data.customerId)
        .in("id", vehicleIds);
      if (result.error) throw new Error("Unable to load vehicle history.");
      for (const v of result.data ?? []) names.set(v.id, vehicleLabel(v));
    }
    return {
      appointments: rows.map((r) => ({ ...r, vehicle_name: names.get(r.vehicle_id) ?? "Vehicle" })),
      appointmentCount: a.count,
      documents: await withBillingListStatus(db, d.data ?? []),
      documentCount: d.count,
    };
  });
