import { z } from "zod";

export const MANAGEMENT_CALENDAR_URL = "https://qkiefjwsbelryrwszqgi.supabase.co";
export const CALENDAR_HORIZON = 180;
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(s + "T00:00:00Z");
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
  });
export const querySchema = z
  .object({ from: calendarDate, days: z.number().int().min(1).max(31) })
  .strict();
export type CalendarQuery = z.infer<typeof querySchema>;
const time = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const windowSchema = z
  .object({ available_date: calendarDate, opens: time, closes: time })
  .strict()
  .refine((w) => mins(w.closes) - mins(w.opens) >= 30);
export type CalendarWindow = z.infer<typeof windowSchema>;
export type CalendarResult = { state: "ok" | "unavailable"; windows: CalendarWindow[] };

export function atlanticToday(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Moncton",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return get("year") + "-" + get("month") + "-" + get("day");
}
export const addDays = (d: string, n: number): string => {
  const dt = new Date(d + "T00:00:00Z");
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};
export const firstOfMonth = (d: string) => d.slice(0, 7) + "-01";
export const shiftMonth = (month: string, n: number) => {
  const d = new Date(firstOfMonth(month) + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};
export function monthDays(month: string) {
  const start = firstOfMonth(month),
    next = shiftMonth(start, 1);
  const out: string[] = [];
  for (let d = start; d < next; d = addDays(d, 1)) out.push(d);
  return out;
}
export function formatTime(s: string): string {
  const n = mins(s),
    h = Math.floor(n / 60);
  return (h % 12 || 12) + ":" + String(n % 60).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}
export function requestTimes(windows: CalendarWindow[], d: string): string[] {
  const values = new Set<number>();
  for (const w of windows.filter((w) => w.available_date === d)) {
    for (let n = Math.ceil(mins(w.opens) / 30) * 30; n + 30 <= mins(w.closes); n += 30)
      values.add(n);
  }
  return [...values]
    .sort((a, b) => a - b)
    .map((n) =>
      formatTime(
        String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0"),
      ),
    );
}
export function isAvailable(result: CalendarResult, d: string, t: string) {
  return result.state === "ok" && requestTimes(result.windows, d).includes(t);
}
export async function readWebsiteCalendar(
  env: Record<string, string | undefined>,
  input: CalendarQuery,
  fetcher: typeof fetch = fetch,
  now = new Date(),
): Promise<CalendarResult> {
  const unavailable: CalendarResult = { state: "unavailable", windows: [] };
  const parsed = querySchema.safeParse(input);
  const today = atlanticToday(now);
  if (
    !parsed.success ||
    input.from < addDays(today, -31) ||
    input.from > addDays(today, CALENDAR_HORIZON)
  )
    return unavailable;
  // No production database calls from preview/development. Only a publishable key is accepted.
  const key = env.MANAGEMENT_CALENDAR_PUBLISHABLE_KEY?.trim();
  if (
    env.VERCEL_ENV !== "production" ||
    env.WEBSITE_CALENDAR_ENABLED !== "true" ||
    !key ||
    !/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)
  )
    return unavailable;
  try {
    const r = await fetcher(MANAGEMENT_CALENDAR_URL + "/rest/v1/rpc/management_website_calendar", {
      method: "POST",
      headers: { apikey: key, "Content-Type": "application/json" },
      body: JSON.stringify({ p_from: input.from, p_days: input.days }),
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return unavailable;
    const data = z
      .array(windowSchema)
      .max(input.days)
      .parse(await r.json());
    const upper = addDays(input.from, input.days - 1);
    if (
      new Set(data.map((w) => w.available_date)).size !== data.length ||
      data.some(
        (w) =>
          w.available_date < input.from ||
          w.available_date > upper ||
          w.available_date < today ||
          w.available_date > addDays(today, CALENDAR_HORIZON),
      )
    )
      return unavailable;
    return { state: "ok", windows: data };
  } catch {
    return unavailable;
  }
}
