import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import type { BillingDatabase } from "./billing.types";
import { managementEnabled } from "./management-gate";

type OverviewDatabase = Omit<BillingDatabase, "public"> & {
  public: Omit<BillingDatabase["public"], "Functions"> & {
    Functions: BillingDatabase["public"]["Functions"] & {
      management_overview: { Args: Record<string, never>; Returns: Json };
    };
  };
};
const id = z.string().uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const cents = z.number().int().min(0).max(100_000_000_000_000);
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const document = z.object({
  id,
  document_number: z.string(),
  bill_to_name: z.string(),
  total_cents: cents,
});
const overview = z.object({
  today: date,
  month_start: date,
  received_cents: cents,
  outstanding_cents: cents,
  overdue_cents: cents,
  outstanding_count: count,
  overdue_count: count,
  upcoming_count: count,
  quote_count: count,
  receivables: z
    .array(document.extend({ due_date: date.nullable(), paid_cents: cents, balance_cents: cents }))
    .max(10),
  quotes: z.array(document.extend({ issued_at: z.string() })).max(10),
  upcoming: z
    .array(
      z.object({
        id,
        starts_at: z.string(),
        ends_at: z.string(),
        status: z.enum(["scheduled", "confirmed", "in_progress"]),
        customer_name: z.string(),
        vehicle_name: z.string(),
        service_summary: z.string(),
      }),
    )
    .max(10),
});

export const managementOverview = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    if (!managementEnabled(process.env))
      throw new Error("Overview is only available in the isolated local preview.");
    const role = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (role.error || role.data !== true) throw new Error("Admin access required.");
    const db = context.supabase as unknown as SupabaseClient<OverviewDatabase>;
    const result = await db.rpc("management_overview", {});
    if (result.error)
      throw new Error("Overview could not be loaded. Check the local database setup and retry.");
    const parsed = overview.safeParse(result.data);
    if (!parsed.success)
      throw new Error("Overview data could not be verified. No totals are shown.");
    return parsed.data;
  });
