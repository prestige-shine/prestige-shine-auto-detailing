import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import {
  monthDates,
  shiftKinds,
  validateAvailability,
  type AvailabilityDay,
} from "./availability-data";
import { shiftShopDate, shopTimeToUtc } from "./shop-time";

type Month = {
  month: string;
  days: Json;
  revision: string;
  updated_at: string;
  updated_by: string;
};
type AvailabilityDB = Omit<Database, "public"> & {
  public: Omit<Database["public"], "Tables" | "Functions"> & {
    Tables: Database["public"]["Tables"] & {
      management_availability_months: {
        Row: Month;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      appointments: {
        Row: {
          id: string;
          starts_at: string;
          ends_at: string;
          status: string;
          service_summary: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
    };
    Functions: Database["public"]["Functions"] & {
      management_save_availability_month: {
        Args: { p_month: string; p_days: Json; p_expected_revision: string | null };
        Returns: string;
      };
    };
  };
};
type Context = { supabase: SupabaseClient<Database>; userId: string };
async function dbFor(context: Context) {
  if (!managementEnabled(process.env))
    throw new Error("Availability is only enabled in the local management preview.");
  const r = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
  if (r.error || r.data !== true) throw new Error("Admin access required.");
  return context.supabase as unknown as SupabaseClient<AvailabilityDB>;
}
const month = z.string().refine((v) => {
  try {
    monthDates(v);
    return true;
  } catch {
    return false;
  }
}, "Invalid month");
const day = z
  .object({
    date: z.string(),
    shift: z.enum(shiftKinds),
    available: z.boolean(),
    opens: z.string().nullable(),
    closes: z.string().nullable(),
  })
  .strict();
export const managementAvailabilityMonth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) => z.object({ month }).parse(x))
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    const dates = monthDates(data.month);
    const from = shopTimeToUtc(data.month + "T00:00"),
      to = shopTimeToUtc(shiftShopDate(dates[dates.length - 1], 1) + "T00:00");
    const [r, jobs] = await Promise.all([
      db
        .from("management_availability_months")
        .select("month,days,revision,updated_at")
        .eq("month", data.month)
        .maybeSingle(),
      db
        .from("appointments")
        .select("id,starts_at,ends_at,status,service_summary")
        .lt("starts_at", to)
        .gt("ends_at", from)
        .in("status", ["scheduled", "confirmed", "in_progress"])
        .order("starts_at")
        .limit(501),
    ]);
    if (r.error || jobs.error) throw new Error("Unable to load this month's availability.");
    if ((jobs.data?.length ?? 0) > 500) throw new Error("Too many bookings to review this month.");
    const days: AvailabilityDay[] = r.data ? z.array(day).parse(r.data.days) : [];
    if (r.data && !validateAvailability(data.month, days))
      throw new Error("Saved schedule is invalid. Contact the administrator.");
    return {
      rows: days,
      revision: r.data?.revision ?? null,
      updatedAt: r.data?.updated_at ?? null,
      jobs: jobs.data ?? [],
    };
  });
export const saveManagementAvailabilityMonth = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((x: unknown) =>
    z
      .object({ month, rows: z.array(day).min(28).max(31), revision: z.string().uuid().nullable() })
      .refine((x) => validateAvailability(x.month, x.rows), "Invalid availability schedule")
      .parse(x),
  )
  .handler(async ({ context, data }) => {
    const db = await dbFor(context);
    // Check for ambiguous DST wall times before storing hours. No appointments are changed here.
    for (const d of data.rows)
      if (d.available) {
        shopTimeToUtc(d.date + "T" + d.opens);
        shopTimeToUtc(d.date + "T" + d.closes);
      }
    const r = await db.rpc("management_save_availability_month", {
      p_month: data.month,
      p_days: data.rows,
      p_expected_revision: data.revision,
    });
    if (r.error?.code === "40001")
      throw new Error(
        "This schedule has changed. Cancel your draft, reload, and review before saving again.",
      );
    if (r.error || !r.data) throw new Error("Unable to save availability. Review dates and hours.");
    return { revision: r.data };
  });
