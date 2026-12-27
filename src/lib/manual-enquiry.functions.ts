import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { managementEnabled } from "./management-gate";
import { exactDate } from "./manual-enquiry-data";
import type { ManagementDatabase } from "./management.types";
import type { SupabaseClient } from "@supabase/supabase-js";

const fields = z.object({
  source: z.enum(["facebook-manual-local-test", "phone-manual-local-test"]),
  name: z.enum(["Facebook Preview", "Phone Preview"]),
  email: z.union([z.literal(""), z.string().max(320).email().refine(v => v.toLowerCase().endsWith("@example.invalid"))]),
  phone: z.string().max(30).refine(v => !v || /^50655501\d{2}$/.test(v.replace(/\D/g, ""))),
  year: z.string().regex(/^(|19\d{2}|20\d{2}|2100)$/),
  make: z.string().trim().max(100), model: z.string().trim().max(100),
  color: z.string().trim().max(80), service: z.string().trim().min(1).max(300),
  date: z.string().refine(v => !v || (exactDate(v) && v >= "2000-01-01" && v <= "2099-12-31")),
  time: z.string().regex(/^(|([01]\d|2[0-3]):[0-5]\d)$/),
  notes: z.string().trim().max(2000),
}).strict().refine(v => !v.time || !!v.date, "Choose a date for the preferred time")
  .refine(v => v.name === (v.source === "facebook-manual-local-test" ? "Facebook Preview" : "Phone Preview"), "Use the fictional preview name");

export const createManualEnquiry = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => z.object({ id: z.string().uuid(), draft: fields }).strict().parse(input))
  .handler(async ({ context, data }) => {
    if (!managementEnabled(process.env) || new URL(process.env.SUPABASE_URL!).port !== "15421")
      throw new Error("Manual enquiry preview is only enabled for the isolated test database.");
    const role = await context.supabase.rpc("has_role", { _user_id: context.userId, _role: "admin" });
    if (role.error || role.data !== true) throw new Error("Admin access required.");
    const db = context.supabase as unknown as SupabaseClient<ManagementDatabase>;
    const r = await db.rpc("management_create_manual_enquiry", { p_id: data.id, p: data.draft });
    if (r.error || !r.data) throw new Error("Enquiry could not be saved. Review the fictional details or check whether it already exists.");
    return { id: r.data };
  });
