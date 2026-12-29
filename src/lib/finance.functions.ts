import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Database, Json } from "@/integrations/supabase/types";
import { managementEnabled } from "./management-gate";
import { verifyFinanceReport } from "./finance-data";

type FinanceDB = Omit<Database, "public"> & { public: Omit<Database["public"], "Functions"> & {
  Functions: Database["public"]["Functions"] & {
    management_finance_report: { Args: { p_year: number }; Returns: Json };
  };
} };
export const managementFinanceReport = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((value: unknown) => z.object({ year: z.number().int().min(2000).max(2100) }).parse(value))
  .handler(async ({ context, data }) => {
    if (!managementEnabled(process.env)) throw new Error("Financial reporting is only available in the isolated local preview.");
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || role.data !== true) throw new Error("Admin access required.");
    const db = context.supabase as unknown as SupabaseClient<FinanceDB>;
    const r = await db.rpc("management_finance_report", { p_year: data.year });
    if (r.error?.code === "42501") throw new Error("Admin access required.");
    if (r.error?.code === "22023") throw new Error("Choose a valid reporting year.");
    if (r.error) throw new Error("Unable to load financial reporting. Check the local setup and retry.");
    return verifyFinanceReport(r.data, data.year);
  });
