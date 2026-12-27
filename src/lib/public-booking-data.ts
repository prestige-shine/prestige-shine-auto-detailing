import type { PublicBookingWindow } from "./public-booking.functions";
export function localWebsiteHost(): boolean {
  return (
    typeof window !== "undefined" &&
    ["127.0.0.1", "localhost", "[::1]"].includes(window.location.hostname)
  );
}
export function localBookingPreview(): boolean {
  try {
    const u = new URL(import.meta.env.VITE_SUPABASE_URL ?? "");
    return (
      u.protocol === "http:" &&
      ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname) &&
      u.port === "15421" &&
      u.pathname === "/" &&
      !u.search &&
      !u.hash &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const hhmm = (n: number) =>
  String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
export function requestTimes(rows: PublicBookingWindow[], date: string): string[] {
  const out = new Set<string>();
  for (const r of rows.filter((r) => r.available_date === date)) {
    // Preferred drop-off slots, not committed service lengths. At least 30 minutes must remain.
    for (let n = Math.ceil(mins(r.opens) / 30) * 30; n + 30 <= mins(r.closes); n += 30)
      out.add(hhmm(n));
  }
  return [...out].sort();
}
export function formatRequestTime(time: string): string {
  const n = mins(time);
  const h = Math.floor(n / 60);
  return (h % 12 || 12) + ":" + String(n % 60).padStart(2, "0") + (h < 12 ? " AM" : " PM");
}
