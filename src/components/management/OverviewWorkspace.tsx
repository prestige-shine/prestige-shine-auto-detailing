import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  CalendarDays,
  CircleDollarSign,
  Clock,
  FileText,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { managementOverview } from "@/lib/overview.functions";
import { cad } from "@/lib/billing-money";
import { displayShopTime, shopLocal } from "@/lib/shop-time";

const panel = "rounded-2xl border border-border bg-white p-4 sm:p-5";
const button =
  "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50";
const row =
  "w-full flex flex-wrap gap-3 items-center justify-between rounded-xl border border-border px-3 py-3 text-left hover:border-sky-500 focus-visible:outline-sky-500";
const month = (day: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: "long", year: "numeric" }).format(
    new Date(day + "T00:00:00Z"),
  );

export function OverviewWorkspace({
  userId,
  openDocument,
  openSchedule,
  openBilling,
}: {
  userId: string;
  openDocument: (id: string) => void;
  openSchedule: (day?: string) => void;
  openBilling: () => void;
}) {
  const load = useServerFn(managementOverview);
  const q = useQuery({
    queryKey: ["management", userId, "overview"],
    queryFn: () => load(),
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });
  const d = q.data;
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-2xl font-bold text-ink">Business overview</h2>
          <p className="text-sm text-muted-foreground">
            Atlantic time · CAD · Recorded activity only
          </p>
        </div>
        <button className={button} disabled={q.isFetching} onClick={() => void q.refetch()}>
          <RefreshCw size={15} className={q.isFetching ? "animate-spin" : ""} /> Refresh
        </button>
      </div>
      {q.isError ? (
        <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">
          {q.error instanceof Error ? q.error.message : "Unable to load overview."} Use Refresh to
          retry.
        </p>
      ) : q.isPending || !d ? (
        <p className={panel}>Loading business overview…</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className={panel}>
              <div className="flex gap-2 items-center text-sm text-muted-foreground">
                <Wallet size={17} /> Received this month
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-800 tabular-nums">
                {cad(d.received_cents)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {month(d.month_start)} · excludes reversed payments
              </p>
            </div>
            <div className={panel}>
              <div className="flex gap-2 items-center text-sm text-muted-foreground">
                <CircleDollarSign size={17} /> Outstanding
              </div>
              <p className="mt-2 text-2xl font-bold text-ink tabular-nums">
                {cad(d.outstanding_cents)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {d.outstanding_count} unpaid or partially paid issued invoices
              </p>
            </div>
            <div className={panel}>
              <div className="flex gap-2 items-center text-sm text-muted-foreground">
                <Clock size={17} /> Overdue
              </div>
              <p
                className={
                  "mt-2 text-2xl font-bold tabular-nums " +
                  (d.overdue_cents ? "text-red-700" : "text-ink")
                }
              >
                {cad(d.overdue_cents)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {d.overdue_count} invoices past their due date
              </p>
            </div>
            <div className={panel}>
              <div className="flex gap-2 items-center text-sm text-muted-foreground">
                <CalendarDays size={17} /> Upcoming jobs
              </div>
              <p className="mt-2 text-2xl font-bold text-ink tabular-nums">{d.upcoming_count}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                Next 7 calendar days, including today
              </p>
            </div>
          </div>
          <div className="grid gap-4 lg:grid-cols-2 items-start">
            <section className={panel + " grid gap-3"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-ink">Upcoming appointments</h3>
                <button className={button} onClick={() => openSchedule()}>
                  Schedule <ArrowRight size={14} />
                </button>
              </div>
              {!d.upcoming.length && (
                <p className="py-4 text-sm text-muted-foreground">
                  No active appointments in the next 7 days.
                </p>
              )}
              {d.upcoming.map((job) => (
                <button
                  className={row}
                  key={job.id}
                  onClick={() => openSchedule(shopLocal(job.starts_at).slice(0, 10))}
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-sm break-words">
                      {job.customer_name} · {job.vehicle_name}
                    </p>
                    <p className="text-sm break-words">{job.service_summary}</p>
                    <p className="text-xs text-muted-foreground">
                      {displayShopTime(job.starts_at)} – {displayShopTime(job.ends_at)}
                    </p>
                  </div>
                  <span className="text-xs capitalize">{job.status.replaceAll("_", " ")}</span>
                </button>
              ))}
              {d.upcoming_count > d.upcoming.length && (
                <p className="text-xs text-muted-foreground">
                  Showing first {d.upcoming.length} of {d.upcoming_count}.
                </p>
              )}
            </section>
            <section className={panel + " grid gap-3"}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-ink">Accounts receivable</h3>
                <button className={button} onClick={openBilling}>
                  All documents <ArrowRight size={14} />
                </button>
              </div>
              {!d.receivables.length && (
                <p className="py-4 text-sm text-muted-foreground">No outstanding invoices.</p>
              )}
              {d.receivables.map((inv) => (
                <button key={inv.id} className={row} onClick={() => openDocument(inv.id)}>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold break-words">{inv.bill_to_name}</p>
                    <p className="text-xs text-muted-foreground">{inv.document_number}</p>
                    <p
                      className={
                        "text-xs " +
                        (inv.due_date && inv.due_date < d.today
                          ? "text-red-700 font-semibold"
                          : "text-muted-foreground")
                      }
                    >
                      {inv.due_date ? "Due " + inv.due_date : "No due date"}
                      {inv.due_date && inv.due_date < d.today ? " · Overdue" : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular-nums">{cad(inv.balance_cents)}</p>
                    <p className="text-xs text-muted-foreground">
                      {inv.paid_cents ? "Partially paid" : "Unpaid"}
                    </p>
                  </div>
                </button>
              ))}
              {d.outstanding_count > d.receivables.length && (
                <p className="text-xs text-muted-foreground">
                  Showing {d.receivables.length} of {d.outstanding_count}, earliest due first.
                </p>
              )}
            </section>
          </div>
          <section className={panel + " grid gap-3"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold text-ink flex items-center gap-2">
                <FileText size={17} /> Quotes awaiting acceptance ({d.quote_count})
              </h3>
            </div>
            {!d.quotes.length && (
              <p className="py-4 text-sm text-muted-foreground">
                No issued quotes awaiting a response.
              </p>
            )}
            {d.quotes.map((quote) => (
              <button className={row} onClick={() => openDocument(quote.id)} key={quote.id}>
                <div className="min-w-0">
                  <p className="text-sm font-semibold break-words">{quote.bill_to_name}</p>
                  <p className="text-xs text-muted-foreground">{quote.document_number}</p>
                </div>
                <p className="font-semibold tabular-nums">{cad(quote.total_cents)}</p>
              </button>
            ))}
            {d.quote_count > d.quotes.length && (
              <p className="text-xs text-muted-foreground">
                Showing latest {d.quotes.length} of {d.quote_count}.
              </p>
            )}
          </section>
          <p className="text-xs text-muted-foreground">
            Amounts include tax where entered. Drafts and void documents are excluded. Received
            amounts reflect currently valid payments by receipt date, not profit, reconciled cash or
            an accounting report.
          </p>
        </>
      )}
    </section>
  );
}
