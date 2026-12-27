export const shiftKinds = ["day", "night", "float", "off"] as const;
export type ShiftKind = (typeof shiftKinds)[number];
export type RosterDay = { date: string; shift: ShiftKind };
export type AvailabilityDay = RosterDay & {
  available: boolean;
  opens: string | null;
  closes: string | null;
};
export type Hours = { opens: string; closes: string };
const months = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export function monthDates(month: string): string[] {
  if (!/^20\d\d-(0[1-9]|1[0-2])-01$/.test(month)) throw new Error("Choose a month from 2000–2099.");
  const n = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  return Array.from({ length: n }, (_, i) => month.slice(0, 8) + String(i + 1).padStart(2, "0"));
}
export const validHours = (h: Hours) =>
  /^([01]\d|2[0-3]):[0-5]\d$/.test(h.opens) &&
  /^([01]\d|2[0-3]):[0-5]\d$/.test(h.closes) &&
  h.opens < h.closes;
export function parseShiftSchedule(input: string): { month: string; rows: RosterDay[] } {
  if (input.length > 10000) throw new Error("Schedule text is too long.");
  // Ignore only the app's sharing footer, not arbitrary unknown shift names or dates.
  const body = input
    .replace(/\r/g, "")
    .split(/\n\s*I use\s+["“]Shift Schedule["”]/i)[0]
    .trim();
  const header = body.match(/^My shift schedule of\s+([A-Za-z]+)\s+(20\d\d)\s*:\s*/i);
  if (!header)
    throw new Error("Paste the complete Shift Schedule text, including its month and year.");
  const m = months.findIndex((x) => x.toLowerCase() === header[1].toLowerCase());
  if (m < 0) throw new Error("Unknown month.");
  const month = header[2] + "-" + String(m + 1).padStart(2, "0") + "-01";
  const dates = monthDates(month);
  const rest = body.slice(header[0].length).trim();
  const group = /(Day|Night|Float|Off)\s+(\d{1,2}(?:\s*,\s*\d{1,2})*)\s*/giy;
  const seen = new Map<number, ShiftKind>();
  const kinds = new Set<ShiftKind>();
  let pos = 0;
  while (pos < rest.length) {
    group.lastIndex = pos;
    const match = group.exec(rest);
    if (!match) throw new Error("Unrecognized shift or date list. Check the copied text.");
    const kind = match[1].toLowerCase() as ShiftKind;
    if (kinds.has(kind)) throw new Error("Repeated shift group: " + kind);
    kinds.add(kind);
    for (const text of match[2].split(",")) {
      const day = Number(text.trim());
      if (day < 1 || day > dates.length)
        throw new Error("Invalid date " + day + " for this month.");
      if (seen.has(day)) throw new Error("Day " + day + " appears twice.");
      seen.set(day, kind);
    }
    pos = group.lastIndex;
  }
  if (seen.size !== dates.length)
    throw new Error(
      "Missing dates: " +
        dates
          .filter((_, i) => !seen.has(i + 1))
          .map((d) => Number(d.slice(8)))
          .join(", ") +
        ". Every day must be accounted for.",
    );
  return { month, rows: dates.map((date, i) => ({ date, shift: seen.get(i + 1)! })) };
}
export function makeAvailability(rows: RosterDay[], off: Hours, night: Hours): AvailabilityDay[] {
  if (!validHours(off) || !validHours(night))
    throw new Error("Choose valid opening and closing times.");
  return rows.map((row) => {
    const hours = row.shift === "off" ? off : row.shift === "night" ? night : null;
    return {
      ...row,
      available: hours !== null,
      opens: hours?.opens ?? null,
      closes: hours?.closes ?? null,
    };
  });
}
export function validateAvailability(month: string, rows: AvailabilityDay[]): boolean {
  try {
    const dates = monthDates(month);
    return (
      rows.length === dates.length &&
      new Set(rows.map((x) => x.date)).size === dates.length &&
      rows.every(
        (r) =>
          dates.includes(r.date) &&
          shiftKinds.includes(r.shift) &&
          (r.available
            ? r.opens !== null &&
              r.closes !== null &&
              validHours({ opens: r.opens, closes: r.closes })
            : r.opens === null && r.closes === null),
      )
    );
  } catch {
    return false;
  }
}
