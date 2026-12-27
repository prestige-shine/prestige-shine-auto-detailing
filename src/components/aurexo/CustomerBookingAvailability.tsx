import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { publicBookingWindows } from "@/lib/public-booking.functions";
import { monthDates } from "@/lib/availability-data";
import { shopLocal } from "@/lib/shop-time";
import { formatRequestTime, requestTimes } from "@/lib/public-booking-data";

export function CustomerBookingAvailability({
  date,
  time,
  onPick,
}: {
  date: string;
  time: string;
  onPick: (d: string, t: string) => void;
}) {
  const now = shopLocal(new Date()).slice(0, 7);
  const [month, setMonth] = useState(date ? date.slice(0, 7) : now);
  const load = useServerFn(publicBookingWindows);
  const q = useQuery({
    queryKey: ["public-booking-windows", month],
    queryFn: () =>
      load({ data: { from: month + "-01", days: monthDates(month + "-01").length, minimum: 30 } }),
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: 30000,
  });
  const windows = q.data?.enabled ? q.data.windows : [];
  const dates = [...new Set(windows.map((w) => w.available_date))].filter(
    (d) => requestTimes(windows, d).length > 0,
  );
  const times = requestTimes(windows, date);
  const field = "rounded-xl border border-border bg-white px-3 py-2.5 text-sm w-full";
  return (
    <section className="grid gap-3 rounded-2xl border border-border p-4 bg-slate-50">
      <div>
        <h3 className="font-bold text-ink">Choose an available date</h3>
        <p className="text-xs text-muted-foreground">
          Local preview · Miramichi time. Choose an open date and preferred drop-off time. Kevin
          reviews and confirms each request; reserved dates are not available online.
        </p>
      </div>
      <label className="grid gap-1 text-xs font-semibold">
        Month
        <input
          className={field}
          type="month"
          value={month}
          min={now}
          onChange={(e) => {
            try {
              monthDates(e.target.value + "-01");
              if (e.target.value >= now) {
                setMonth(e.target.value);
                onPick("", "");
              }
            } catch {}
          }}
        />
      </label>
      {q.isPending ? (
        <p className="text-sm">Loading open dates…</p>
      ) : q.isError || !q.data?.enabled ? (
        <p role="alert" className="text-sm text-red-800">
          Availability is not accessible.{" "}
          <button className="underline" onClick={() => void q.refetch()}>
            Retry
          </button>
        </p>
      ) : dates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No open dates for this month. Choose another month.
        </p>
      ) : (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="grid gap-1 text-xs font-semibold">
              Preferred date
              <select className={field} value={date} onChange={(e) => onPick(e.target.value, "")}>
                <option value="">Choose available date</option>
                {dates.map((d) => (
                  <option value={d} key={d}>
                    {new Intl.DateTimeFormat("en-CA", {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      timeZone: "UTC",
                    }).format(new Date(d + "T00:00:00Z"))}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-xs font-semibold">
              Preferred time
              <select
                className={field}
                value={time}
                disabled={!date || !times.length}
                onChange={(e) => onPick(date, e.target.value)}
              >
                <option value="">Choose time</option>
                {times.map((t) => (
                  <option value={t} key={t}>
                    {formatRequestTime(t)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {date && (
            <p className="text-xs text-muted-foreground">
              Free window{windows.filter((w) => w.available_date === date).length === 1 ? "" : "s"}:{" "}
              {windows
                .filter((w) => w.available_date === date)
                .map((w) => formatRequestTime(w.opens) + "–" + formatRequestTime(w.closes))
                .join(", ")}
            </p>
          )}
          {date && (!dates.includes(date) || (time && !times.includes(time))) && (
            <p role="alert" className="text-sm text-red-800">
              That preference is no longer available. Choose another date and time.
            </p>
          )}
        </>
      )}
    </section>
  );
}
