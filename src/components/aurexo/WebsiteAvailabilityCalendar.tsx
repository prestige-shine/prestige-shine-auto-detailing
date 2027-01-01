import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronLeft, ChevronRight, CalendarDays, Clock } from "lucide-react";
import { websiteCalendar } from "@/lib/website-calendar.functions";
import {
  addDays,
  atlanticToday,
  CALENDAR_HORIZON,
  firstOfMonth,
  monthDays,
  requestTimes,
  shiftMonth,
} from "@/lib/website-calendar";

type Props = {
  date: string;
  time: string;
  contactOnly: boolean;
  onChange: (date: string, time: string, contactOnly: boolean) => void;
};
const title = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-CA", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
const fullDate = (date: string) =>
  new Date(date + "T00:00:00Z").toLocaleDateString("en-CA", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

export function WebsiteAvailabilityCalendar({ date, time, contactOnly, onChange }: Props) {
  const today = atlanticToday();
  const [month, setMonth] = useState(firstOfMonth(date || today));
  const last = firstOfMonth(addDays(today, CALENDAR_HORIZON));
  const dates = monthDays(month);
  const read = useServerFn(websiteCalendar);
  const query = useQuery({
    queryKey: ["public-availability", month],
    queryFn: () => read({ data: { from: month, days: dates.length } }),
    staleTime: 0,
    refetchInterval: 30000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const ready = !query.isError && query.data?.state === "ok";
  const windows = ready ? query.data!.windows : [];
  const times = date ? requestTimes(windows, date) : [];
  const dayIsOpen = (d: string) =>
    d >= today && d <= addDays(today, CALENDAR_HORIZON) && requestTimes(windows, d).length > 0;
  useEffect(() => {
    if (query.isFetching || !query.data || !date || firstOfMonth(date) !== month) return;
    if (!ready || !times.length) onChange("", "", false);
    else if (time && !times.includes(time)) onChange(date, "", false);
  }, [
    query.dataUpdatedAt,
    query.isFetching,
    query.data,
    ready,
    date,
    time,
    month,
    times.join("|"),
    onChange,
  ]);
  const move = (n: number) => {
    setMonth(shiftMonth(month, n));
    onChange("", "", false);
  };
  return (
    <div className="rounded-3xl border border-black/10 bg-white p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
        <CalendarDays className="h-4 w-4 text-blue-600" /> Requested appointment date
      </div>
      <p className="mb-4 text-xs text-muted-foreground">
        Available dates reflect our shop calendar in Miramichi (Atlantic time). Your request is not
        a confirmed booking.
      </p>
      <div className="mb-3 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          disabled={month <= firstOfMonth(today)}
          onClick={() => move(-1)}
          className="grid h-9 w-9 place-items-center rounded-full border border-black/10 disabled:opacity-30"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <strong className="text-sm text-ink">{title(month)}</strong>
        <button
          type="button"
          aria-label="Next month"
          disabled={month >= last}
          onClick={() => move(1)}
          className="grid h-9 w-9 place-items-center rounded-full border border-black/10 disabled:opacity-30"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((d) => (
          <span key={d} className="pb-1 text-xs font-medium text-muted-foreground">
            {d}
          </span>
        ))}
        {Array.from({ length: new Date(month + "T00:00:00Z").getUTCDay() }, (_, i) => (
          <span key={"pad" + i} />
        ))}
        {dates.map((d) => {
          const open = dayIsOpen(d),
            selected = d === date;
          return (
            <button
              key={d}
              type="button"
              disabled={!open}
              aria-label={fullDate(d) + (open ? ", available" : ", unavailable")}
              aria-pressed={selected}
              onClick={() => onChange(d, "", false)}
              className={
                "min-h-10 rounded-lg border text-sm font-semibold transition " +
                (selected
                  ? "border-blue-600 bg-blue-600 text-white"
                  : open
                    ? "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100"
                    : "border-transparent bg-black/[0.03] text-ink/35 cursor-not-allowed")
              }
            >
              {Number(d.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="mt-3 min-h-5 text-xs text-muted-foreground" role="status">
        {query.isFetching && !query.data
          ? "Checking availability…"
          : !ready
            ? "Online availability is temporarily unavailable. You can still request a quote below."
            : windows.some((w) => dayIsOpen(w.available_date))
              ? "Blue dates are available to request."
              : "No available dates are published for this month."}
        {!ready && !query.isFetching && (
          <button
            type="button"
            className="ml-2 font-semibold underline"
            onClick={() => void query.refetch()}
          >
            Try again
          </button>
        )}
      </div>
      {date && ready && times.length > 0 && (
        <label className="mt-4 block text-sm font-semibold text-ink">
          <span className="mb-2 flex items-center gap-2">
            <Clock className="h-4 w-4" /> Preferred drop-off time
          </span>
          <select
            className="w-full rounded-xl border border-black/10 bg-white p-3 text-sm"
            value={time}
            onChange={(e) => onChange(date, e.target.value, false)}
          >
            <option value="">Select a time…</option>
            {times.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </label>
      )}
      <button
        type="button"
        aria-pressed={contactOnly}
        onClick={() => onChange("", "", true)}
        className={
          "mt-4 w-full rounded-xl border px-4 py-3 text-sm font-semibold " +
          (contactOnly
            ? "border-blue-600 bg-blue-50 text-blue-700"
            : "border-black/15 bg-white text-ink")
        }
      >
        {contactOnly ? "✓ " : ""}Contact me to arrange a date
      </button>
    </div>
  );
}
