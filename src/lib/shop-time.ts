// Shop time is independent of the device's current timezone.
export const SHOP_TIME_ZONE = "America/Moncton";
const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: SHOP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export function shopLocal(instant: Date | string): string {
  const p = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(x => [x.type, x.value]));
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}
export function shopTimeToUtc(local: string): string {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) throw new Error("Enter a valid shop date and time.");
  const nominal = Date.parse(local + ":00Z");
  if (!Number.isFinite(nominal) || new Date(nominal).toISOString().slice(0, 16) !== local)
    throw new Error("Enter a valid shop date and time.");
  // Sample offsets around the requested wall time and verify each candidate.
  // This rejects spring-forward gaps and fall-back duplicated wall times.
  const offsets = new Set([-36, -12, 0, 12, 36].map(h => {
    const probe = nominal + h * 3600000;
    return Date.parse(shopLocal(new Date(probe)) + ":00Z") - probe;
  }));
  const matches = [...offsets].map(o => new Date(nominal - o)).filter(d => shopLocal(d) === local);
  if (matches.length !== 1) throw new Error("That time is ambiguous or unavailable due to the daylight-saving change. Choose another time.");
  return matches[0].toISOString();
}
export function shiftShopDate(day: string, days: number): string {
  const d = new Date(day + "T00:00:00Z");
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0,10) !== day) throw new Error("Invalid calendar date.");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0,10);
}
export function displayShopTime(value: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SHOP_TIME_ZONE, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(value));
}
