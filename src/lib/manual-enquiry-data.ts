export type ManualEnquiryFields = {
  source: "facebook-manual-local-test" | "phone-manual-local-test";
  name: string;
  email: string;
  phone: string;
  year: string;
  make: string;
  model: string;
  color: string;
  service: string;
  date: string;
  time: string;
  notes: string;
};

type PrefillKey = Exclude<keyof ManualEnquiryFields, "source">;
const labels: Record<string, PrefillKey> = {
  name: "name", "customer name": "name", customer: "name", email: "email",
  phone: "phone", telephone: "phone", year: "year", "vehicle year": "year",
  make: "make", "vehicle make": "make", model: "model", "vehicle model": "model",
  color: "color", colour: "color", "vehicle color": "color", "vehicle colour": "color",
  service: "service", "requested service": "service", date: "date", "preferred date": "date",
  "appointment date": "date", time: "time", "preferred time": "time", "appointment time": "time",
  notes: "notes",
};

export const emptyManualEnquiry = (source: ManualEnquiryFields["source"]): ManualEnquiryFields => ({
  source, name: "", email: "", phone: "", year: "", make: "", model: "", color: "",
  service: "", date: "", time: "", notes: "",
});

export function exactDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(s + "T00:00:00Z");
  return Number.isFinite(+t) && t.toISOString().slice(0, 10) === s;
}
export function exactTime(s: string): string | undefined {
  if (/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) return s;
  const m = /^(1[0-2]|[1-9])(?::([0-5]\d))?\s*(AM|PM)$/i.exec(s);
  if (!m) return;
  const h = Number(m[1]) % 12 + (m[3].toUpperCase() === "PM" ? 12 : 0);
  return String(h).padStart(2, "0") + ":" + (m[2] || "00");
}

// Explicitly labelled summary fields only. Ambiguous/conflicting values are
// omitted for review. No AI service, raw conversation upload or date inference.
export function prefillManualEnquiry(text: string) {
  const fields: Partial<Omit<ManualEnquiryFields, "source">> = {};
  const ambiguous = new Set<PrefillKey>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:[-•]\s*)?([^:]{1,32}):\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const label = m[1].trim().toLowerCase();
    if (!Object.hasOwn(labels, label)) continue;
    const k = labels[label];
    if (!k || !m[2]) continue;
    let v: string | undefined = m[2];
    if (k === "date" && !exactDate(v)) v = undefined;
    if (k === "time") v = exactTime(m[2]);
    if (!v || (fields[k] !== undefined && fields[k] !== v)) ambiguous.add(k);
    else fields[k] = v;
  }
  for (const k of ambiguous) delete fields[k];
  return { fields, ambiguous: [...ambiguous] };
}
