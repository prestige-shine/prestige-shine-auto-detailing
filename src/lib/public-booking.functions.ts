import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { managementEnabled } from "./management-gate";

const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  });
const windowSchema = z.object({
  available_date: date,
  opens: z.string().regex(/^\d{2}:\d{2}$/),
  closes: z.string().regex(/^\d{2}:\d{2}$/),
});
export type PublicBookingWindow = z.infer<typeof windowSchema>;

export const publicBookingWindows = createServerFn({ method: "POST" })
  .inputValidator((x: unknown) =>
    z
      .object({
        from: date,
        days: z.number().int().min(1).max(31),
        minimum: z.number().int().min(15).max(720),
      })
      .parse(x),
  )
  .handler(async ({ data }) => {
    if (!managementEnabled(process.env))
      return { enabled: false, windows: [] as PublicBookingWindow[] };
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_PUBLISHABLE_KEY;
    const isAnon = (value: string | undefined) => {
      if (!value) return false;
      if (value.startsWith("sb_publishable_")) return true;
      try {
        return (
          JSON.parse(Buffer.from(value.split(".")[1], "base64url").toString("utf8")).role === "anon"
        );
      } catch {
        return false;
      }
    };
    if (!url || !key || !isAnon(key) || new URL(url).port !== "15421")
      throw new Error("Local public availability configuration missing.");
    // Use only the public API identity, not the admin session or a service-role key.
    const db = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input, init) => {
          const headers = new Headers(
            typeof Request !== "undefined" && input instanceof Request ? input.headers : undefined,
          );
          if (init?.headers) new Headers(init.headers).forEach((v, k) => headers.set(k, v));
          if (key.startsWith("sb_publishable_") && headers.get("Authorization") === "Bearer " + key)
            headers.delete("Authorization");
          headers.set("apikey", key);
          return fetch(input, { ...init, headers });
        },
      },
    });
    const r = await db.rpc("management_public_booking_windows", {
      p_from: data.from,
      p_days: data.days,
      p_min_minutes: data.minimum,
    });
    if (r.error)
      throw new Error(
        "Unable to load available booking windows. Choose a month in the next two years or try again.",
      );
    return { enabled: true, windows: z.array(windowSchema).parse(r.data) };
  });
