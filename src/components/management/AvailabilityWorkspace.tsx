import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  managementAvailabilityMonth,
  saveManagementAvailabilityMonth,
} from "@/lib/availability.functions";
import {
  makeAvailability,
  parseShiftSchedule,
  validateAvailability,
  monthDates,
  validHours,
  type AvailabilityDay,
  type Hours,
} from "@/lib/availability-data";
import { displayShopTime, shopLocal, shopTimeToUtc } from "@/lib/shop-time";

const panel = "rounded-2xl border border-border bg-white p-4 sm:p-5 grid gap-3";
const field = "rounded-lg border border-border bg-white px-3 py-2 text-sm min-w-0";
const primary =
  "rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50";
const secondary =
  "rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50";
const name = { day: "Day shift", night: "Night shift", float: "Float shift", off: "Off" };
type Loaded = Awaited<ReturnType<typeof managementAvailabilityMonth>>;
type Draft = {
  rows: AvailabilityDay[];
  revision: string | null;
  month: string;
  jobs: Loaded["jobs"];
};
function conflicts(rows: AvailabilityDay[], jobs: Loaded["jobs"]) {
  return jobs.filter((job) => {
    const r = rows.find((x) => x.date === shopLocal(job.starts_at).slice(0, 10));
    if (!r?.available || !r.opens || !r.closes) return true;
    try {
      return (
        +new Date(job.starts_at) < +new Date(shopTimeToUtc(r.date + "T" + r.opens)) ||
        +new Date(job.ends_at) > +new Date(shopTimeToUtc(r.date + "T" + r.closes))
      );
    } catch {
      return true;
    }
  });
}
const fmt = (d: string) =>
  new Intl.DateTimeFormat("en-CA", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(d + "T00:00:00Z"));

export function AvailabilityWorkspace({ userId }: { userId: string }) {
  const load = useServerFn(managementAvailabilityMonth),
    save = useServerFn(saveManagementAvailabilityMonth);
  const qc = useQueryClient();
  const [month, setMonth] = useState(shopLocal(new Date()).slice(0, 7) + "-01");
  const [text, setText] = useState("");
  const [off, setOff] = useState<Hours>({ opens: "08:30", closes: "17:00" });
  const [night, setNight] = useState<Hours>({ opens: "08:30", closes: "17:00" });
  const [draft, setDraft] = useState<Draft>();
  const [confirm, setConfirm] = useState(false);
  const [message, setMessage] = useState("");
  const q = useQuery({
    queryKey: ["management", userId, "availability", month],
    queryFn: () => load({ data: { month } }),
    retry: false,
    refetchOnMount: "always",
  });
  const preview = useMutation({
    mutationFn: async () => {
      const p = parseShiftSchedule(text);
      const rows = makeAvailability(p.rows, off, night);
      const existing = await load({ data: { month: p.month } });
      return { month: p.month, rows, revision: existing.revision, jobs: existing.jobs };
    },
    onSuccess: (d) => {
      setMonth(d.month);
      setDraft(d);
      setConfirm(false);
      setMessage("");
    },
  });
  const m = useMutation({
    mutationFn: (d: Draft) =>
      save({ data: { month: d.month, rows: d.rows, revision: d.revision } }),
    onSuccess: async () => {
      setDraft(undefined);
      setConfirm(false);
      setText("");
      setMessage("Availability saved. Existing appointments have not been changed.");
      await qc.invalidateQueries({ queryKey: ["management", userId, "availability"] });
    },
  });
  const rows = draft?.rows ?? q.data?.rows ?? [];
  const busy = preview.isPending || m.isPending;
  const warnings = conflicts(rows, draft ? (q.data?.jobs ?? draft.jobs) : (q.data?.jobs ?? []));
  const change = (date: string, patch: Partial<AvailabilityDay>) => {
    setConfirm(false);
    setDraft((d) =>
      d ? { ...d, rows: d.rows.map((r) => (r.date === date ? { ...r, ...patch } : r)) } : d,
    );
  };
  const toggle = (r: AvailabilityDay, available: boolean) => {
    const h = r.shift === "night" ? night : off;
    change(r.date, {
      available,
      opens: available ? h.opens : null,
      closes: available ? h.closes : null,
    });
  };
  function cancel() {
    setDraft(undefined);
    setConfirm(false);
    m.reset();
    setMessage("");
    void q.refetch();
  }
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="text-xl font-bold text-ink">Work schedule & availability</h2>
        <p className="text-sm text-muted-foreground">
          Miramichi time · Private local preview · Advisory only. Public booking dates are not
          published or restricted by this preview.
        </p>
      </div>
      <section className={panel}>
        <h3 className="font-bold">Import Shift Schedule</h3>
        <p className="text-sm text-muted-foreground">
          On your phone, use Share → Text. Paste the complete month, including all days. Day/float
          shifts start blocked; night/off shifts use the hours below.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[
            { label: "Days off", v: off, set: setOff },
            { label: "Before night shift", v: night, set: setNight },
          ].map(({ label, v, set }) => (
            <div className="grid gap-1" key={label}>
              <p className="text-sm font-semibold">{label}</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="grid gap-1 text-xs">
                  Opens
                  <input
                    className={field}
                    type="time"
                    value={v.opens}
                    disabled={busy || !!draft}
                    onChange={(e) => set({ ...v, opens: e.target.value })}
                  />
                </label>
                <label className="grid gap-1 text-xs">
                  Closes
                  <input
                    className={field}
                    type="time"
                    value={v.closes}
                    disabled={busy || !!draft}
                    onChange={(e) => set({ ...v, closes: e.target.value })}
                  />
                </label>
              </div>
            </div>
          ))}
        </div>
        <label className="grid gap-1 text-sm font-semibold">
          Monthly schedule text
          <textarea
            className={field + " min-h-28"}
            maxLength={10000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={busy || !!draft}
            placeholder="My shift schedule of [Month Year]: Day … Night … Float … Off …"
          />
        </label>
        <div>
          <button
            className={primary}
            disabled={busy || !!draft || !text.trim() || !validHours(off) || !validHours(night)}
            onClick={() => preview.mutate()}
          >
            {" "}
            {preview.isPending ? "Checking…" : "Preview schedule"}
          </button>
        </div>
        {!validHours(night) && (
          <p className="text-xs text-muted-foreground">
            Set your night-shift daytime hours before previewing.
          </p>
        )}
        {preview.isError && (
          <p role="alert" className="text-sm text-red-800">
            {preview.error.message}
          </p>
        )}
      </section>
      <section className={panel}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="grid gap-1 text-xs font-semibold">
            Month
            <input
              className={field}
              type="month"
              min="2000-01"
              max="2099-12"
              value={month.slice(0, 7)}
              disabled={!!draft || busy}
              onChange={(e) => {
                try {
                  monthDates(e.target.value + "-01");
                  setMonth(e.target.value + "-01");
                  setMessage("");
                } catch {}
              }}
            />
          </label>
          {!draft && q.data?.revision && (
            <button
              className={secondary}
              onClick={() => {
                setDraft({
                  month,
                  rows: q.data.rows,
                  revision: q.data.revision,
                  jobs: q.data.jobs,
                });
                setConfirm(false);
                setMessage("");
              }}
            >
              Edit saved month
            </button>
          )}
        </div>
        {message && (
          <p role="status" className="text-sm text-emerald-800">
            {message}
          </p>
        )}
        {draft && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm">
            <strong>Draft — not saved.</strong>{" "}
            {draft.revision
              ? "Saving replaces this month's previously saved availability. Review your personal adjustments."
              : "Review and adjust before saving."}{" "}
            Overrides can open or block individual days.
          </div>
        )}
        {!draft && q.isError && (
          <p role="alert" className="text-sm text-red-800">
            {q.error.message}{" "}
            <button className="underline" onClick={() => void q.refetch()}>
              Retry
            </button>
          </p>
        )}
        {!draft && q.isPending && <p className="text-sm">Loading saved month…</p>}
        {!draft && q.data && !q.data.revision && (
          <p className="text-sm text-muted-foreground">
            No availability saved for this month. Import a roster to begin.
          </p>
        )}
        {!!rows.length && (
          <>
            <div className="flex flex-wrap gap-2 text-sm font-semibold">
              <span className="rounded-full bg-emerald-50 text-emerald-800 px-3 py-1">
                {rows.filter((r) => r.available).length} available days
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1">
                {rows.filter((r) => !r.available).length} blocked days
              </span>
            </div>
            {warnings.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
                <p className="font-semibold">Existing bookings outside these hours</p>
                <p className="text-xs">
                  Review these jobs separately. Saving availability does not move or cancel them.
                </p>
                {warnings.map((j) => (
                  <p key={j.id} className="mt-1">
                    {displayShopTime(j.starts_at)} — {displayShopTime(j.ends_at)} ·{" "}
                    {j.service_summary}
                  </p>
                ))}
              </div>
            )}
            <div className="grid gap-2">
              {rows.map((r) => (
                <div
                  key={r.date}
                  className={
                    "grid gap-2 p-3 rounded-lg border sm:grid-cols-[minmax(100px,1fr)_minmax(90px,1fr)_minmax(180px,2fr)] sm:items-center " +
                    (r.available
                      ? "border-emerald-200 bg-emerald-50/40"
                      : "border-border bg-slate-50")
                  }
                >
                  <div className="text-sm font-bold">{fmt(r.date)}</div>
                  <div className="text-sm">{name[r.shift]}</div>
                  {draft ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="text-xs flex gap-1 items-center">
                        <input
                          type="checkbox"
                          checked={r.available}
                          disabled={busy}
                          onChange={(e) => toggle(r, e.target.checked)}
                        />{" "}
                        Available
                      </label>
                      {r.available && (
                        <>
                          <input
                            aria-label={"Opening " + r.date}
                            type="time"
                            className={field}
                            value={r.opens ?? ""}
                            disabled={busy}
                            onChange={(e) => change(r.date, { opens: e.target.value })}
                          />
                          <input
                            aria-label={"Closing " + r.date}
                            type="time"
                            className={field}
                            value={r.closes ?? ""}
                            disabled={busy}
                            onChange={(e) => change(r.date, { closes: e.target.value })}
                          />
                        </>
                      )}
                    </div>
                  ) : (
                    <div className="text-sm">
                      {r.available ? r.opens + " – " + r.closes : "Unavailable"}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {draft && (
          <>
            <label className="flex gap-2 items-start text-sm">
              <input
                type="checkbox"
                checked={confirm}
                disabled={busy}
                onChange={(e) => setConfirm(e.target.checked)}
              />{" "}
              I reviewed the dates, time windows and personal overrides.
            </label>
            {m.isError && (
              <p role="alert" className="text-sm text-red-800">
                {m.error.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                className={primary}
                disabled={!confirm || busy || !validateAvailability(draft.month, draft.rows)}
                onClick={() => m.mutate(draft)}
              >
                {m.isPending ? "Saving…" : "Save availability"}
              </button>
              <button className={secondary} disabled={busy} onClick={cancel}>
                Cancel draft
              </button>
            </div>
          </>
        )}
      </section>
    </section>
  );
}
