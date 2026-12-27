import { useState, type FormEvent } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { createManualEnquiry } from "@/lib/manual-enquiry.functions";
import { publicBookingWindows } from "@/lib/public-booking.functions";
import { emptyManualEnquiry, exactDate, prefillManualEnquiry, type ManualEnquiryFields } from "@/lib/manual-enquiry-data";
import { shopLocal, shiftShopDate } from "@/lib/shop-time";

const field = "w-full rounded-xl border border-border bg-white px-3 py-2.5 text-sm";
const inputFields = [
  ["name", "Customer name", "text", 200],
  ["email", "Email (optional)", "email", 320],
  ["phone", "Phone (optional)", "tel", 30],
  ["year", "Vehicle year (optional)", "text", 4],
  ["make", "Vehicle make (optional)", "text", 100],
  ["model", "Vehicle model (optional)", "text", 100],
  ["color", "Vehicle colour (optional)", "text", 80],
  ["service", "Requested service", "text", 300],
  ["date", "Preferred date (optional)", "date", 10],
  ["time", "Preferred drop-off time (optional)", "time", 5],
] as const;

export function ManualEnquiryForm({ close, saved }: { close: () => void; saved: (id: string) => void }) {
  const [draft, setDraft] = useState(() => ({ ...emptyManualEnquiry("facebook-manual-local-test"), name: "Facebook Preview" }));
  const [requestId] = useState(() => crypto.randomUUID());
  const [pasted, setPasted] = useState("");
  const [prefillStatus, setPrefillStatus] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const save = useServerFn(createManualEnquiry);
  const availability = useServerFn(publicBookingWindows);
  const today = shopLocal(new Date()).slice(0,10);
  const dateCheckable = exactDate(draft.date) && draft.date>=today && draft.date<=shiftShopDate(today,730);
  const q = useQuery({
    queryKey: ["manual-enquiry-public-date",draft.date],
    enabled: dateCheckable,
    queryFn: () => availability({ data: { from: draft.date, days: 1, minimum: 30 } }),
    retry: false, refetchOnWindowFocus: true,
  });
  const m = useMutation({
    mutationFn: () => save({ data: { id: requestId, draft } }),
    onSuccess: r => saved(r.id),
  });
  const update = (patch: Partial<ManualEnquiryFields>) => {
    setDraft(d => ({ ...d, ...patch }));
    setReviewed(false);
  };
  const prefill = () => {
    const { fields, ambiguous } = prefillManualEnquiry(pasted);
    update({ ...fields, ...Object.fromEntries(ambiguous.map(k => [k, ""])) });
    const n = Object.keys(fields).length;
    setPrefillStatus(n
      ? n + " labelled field" + (n===1 ? "" : "s") + " filled. Review every value." +
        (ambiguous.length ? " Unclear or conflicting fields: " + ambiguous.join(", ") + "." : "")
      : "No unambiguous labelled fields found. Enter the details manually.");
  };
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!reviewed || m.isPending) return;
    m.mutate();
  }
  return (
    <form className="mb-5 grid gap-4 rounded-2xl border border-border p-4 bg-white" onSubmit={submit}>
      <h2 className="text-lg font-bold text-ink">Quick enquiry</h2>
      <p className="text-sm text-muted-foreground">Local fictional preview only. Record a Facebook or phone enquiry without asking the customer to use the website. No appointment or message is sent.</p>
      <label className="grid gap-1 text-sm font-semibold">
        Source
        <select className={field} value={draft.source} disabled={m.isPending} onChange={e => {
          const source = e.target.value as ManualEnquiryFields["source"];
          update({ source, name: source === "facebook-manual-local-test" ? "Facebook Preview" : "Phone Preview" });
        }}>
          <option value="facebook-manual-local-test">Facebook Messenger</option>
          <option value="phone-manual-local-test">Phone / in person</option>
        </select>
      </label>
      <div className="grid gap-2 rounded-xl border border-border p-3">
        <label className="grid gap-1 text-sm font-semibold">
          Paste a fictional, labelled booking summary (optional)
          <textarea className={field} rows={5} maxLength={10000} disabled={m.isPending} value={pasted}
            onChange={e => { setPasted(e.target.value); setReviewed(false); setPrefillStatus(""); }}
            placeholder={"Name: Facebook Preview\nYear: 2025\nMake: Toyota\nModel: Corolla\nService: Full detail\nDate: 2028-02-04\nTime: 8:30 AM"} />
        </label>
        <div className="flex flex-wrap gap-2 items-center">
          <button type="button" disabled={!pasted.trim() || m.isPending} className="rounded-lg border px-3 py-2 text-sm font-semibold disabled:opacity-50" onClick={prefill}>Fill labelled details</button>
          <button type="button" disabled={m.isPending} className="text-sm underline" onClick={() => { setPasted(""); setPrefillStatus(""); }}>Clear pasted text</button>
        </div>
        <p className="text-xs text-muted-foreground">Pasted text stays in this form and is not stored or sent to an AI service. Only explicit labels are read; unclear dates and times must be entered by hand.</p>
        {prefillStatus && <p role="status" className="text-sm">{prefillStatus}</p>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {inputFields.map(([key,label,type,maxLength]) => (
          <label key={key} className="grid gap-1 text-sm font-semibold">
            {label}
            <input className={field} type={type} value={draft[key]} maxLength={maxLength} disabled={m.isPending}
              required={key==="name" || key==="service"}
              onChange={e => update({[key]:e.target.value})}
              placeholder={key==="email" ? "Leave blank if unknown" : key==="phone" ? "Leave blank if unknown" : undefined} />
          </label>
        ))}
      </div>
      {dateCheckable && (
        <p className="text-sm rounded-xl border p-3" role="status">
          {q.isPending ? "Checking public availability…" : q.isError || !q.data?.enabled ? "Unable to verify online availability. Review the private calendar before booking."
            : q.data.windows.length ? "Date currently open online. Review the job duration and schedule before booking."
            : "Date currently closed online. You may still review manual capacity and saved availability in the admin before booking."}
        </p>
      )}
      <label className="grid gap-1 text-sm font-semibold">
        Reviewed booking notes / discussed price (optional)
        <textarea className={field} rows={3} value={draft.notes} disabled={m.isPending} maxLength={2000} onChange={e=>update({notes:e.target.value})} />
      </label>
      <p className="text-xs text-muted-foreground">Use Facebook Preview or Phone Preview as the name. If testing contact details, use an @example.invalid email or 50655501xx number. Do not paste real customer conversations.</p>
      <label className="flex gap-2 text-sm items-start">
        <input type="checkbox" className="mt-1" checked={reviewed} disabled={m.isPending} onChange={e=>setReviewed(e.target.checked)} />
        I reviewed the fictional details. Save as a new enquiry only.
      </label>
      {m.isError && <p role="alert" className="text-sm text-red-800">{m.error instanceof Error ? m.error.message : "Enquiry could not be saved."}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="rounded-xl bg-ink px-4 py-2 text-white font-semibold text-sm disabled:opacity-50" disabled={!reviewed || m.isPending}>{m.isPending ? "Saving…" : "Save enquiry"}</button>
        <button type="button" className="rounded-xl border px-4 py-2 text-sm" onClick={close} disabled={m.isPending}>Cancel</button>
      </div>
    </form>
  );
}
