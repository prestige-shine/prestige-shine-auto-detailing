import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, Download, RefreshCw } from "lucide-react";
import { cad } from "@/lib/billing-money";
import { expenseCategoryNames } from "@/lib/expense-data";
import { summarizeFinance } from "@/lib/finance-data";
import { financeSummaryCsv, receivablesCsv } from "@/lib/finance-export";
import { managementFinanceReport } from "@/lib/finance.functions";
import { shopLocal } from "@/lib/shop-time";

const panel = "rounded-2xl border border-border bg-white p-4 sm:p-5";
const button = "inline-flex items-center justify-center gap-2 rounded-lg border border-border bg-white px-3 py-2 text-sm font-semibold disabled:opacity-50";
const field = "rounded-lg border border-border bg-white px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-sky-500";
const monthName = (day: string, short = false) => new Intl.DateTimeFormat("en-CA", { timeZone: "UTC", month: short ? "short" : "long" }).format(new Date(day + "T00:00:00Z"));
const tone = (v: number) => v < 0 ? "text-red-700" : "text-emerald-800";

function downloadCsv(content: string, filename: string) {
  const blob = new Blob(["\ufeff", content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Metric({ label, value, detail, color = "text-ink" }: { label: string; value: number; detail: string; color?: string }) {
  return <div className={panel}>
    <p className="text-sm font-medium text-muted-foreground">{label}</p>
    <p className={"mt-2 text-2xl font-bold tabular-nums break-words " + color}>{cad(value)}</p>
    <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
  </div>;
}

export function FinanceWorkspace({ userId, openDocument, openBilling }: {
  userId: string; openDocument: (id: string) => void; openBilling: () => void;
}) {
  const today = shopLocal(new Date()).slice(0, 10);
  const currentYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(currentYear);
  const [period, setPeriod] = useState(today.slice(0, 7) + "-01");
  const load = useServerFn(managementFinanceReport);
  const q = useQuery({
    queryKey: ["management", userId, "finance", year],
    queryFn: () => load({ data: { year } }), retry: false, refetchOnMount: "always", refetchOnWindowFocus: true,
  });
  const d = q.data;
  const [exportError, setExportError] = useState("");
  const canExport = !!d && !q.isError && !q.isFetching && d.year === year;
  function exportSelected(which: "summary" | "receivables") {
    if (!d || !canExport) return;
    setExportError("");
    try {
      if (which === "summary") {
        downloadCsv(financeSummaryCsv(d, period),
          `Prestige-Shine-LOCAL-TEST-Financial-${period === "all" ? year : period.slice(0, 7)}.csv`);
      } else {
        downloadCsv(receivablesCsv(d), `Prestige-Shine-LOCAL-TEST-Receivables-${d.today}.csv`);
      }
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "Unable to export the report.");
    }
  }
  const selected = d?.months.filter(m => period === "all" || m.month === period) ?? [];
  const totals = summarizeFinance(selected);
  const title = period === "all" ? `${year}${year === currentYear ? " year to date" : ""}` : `${monthName(period)} ${year}`;
  const max = Math.max(1, ...(d?.months.flatMap(m => [m.received_cents, m.expense_cents]) ?? []));
  return <section className="grid gap-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-2xl font-bold text-ink">Financial reporting</h2>
        <p className="text-sm text-muted-foreground">Local test records · Atlantic time · CAD</p>
      </div>
      <button className={button} disabled={q.isFetching} onClick={() => void q.refetch()}>
        <RefreshCw size={15} className={q.isFetching ? "animate-spin" : ""} /> Refresh
      </button>
    </div>
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid gap-1 text-xs font-semibold">Reporting year
        <select className={field} value={year} onChange={e => { setYear(Number(e.target.value)); setPeriod("all"); setExportError(""); }}>
          {Array.from({ length: currentYear - 2000 + 1 }, (_, i) => currentYear - i).map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      </label>
      <label className="grid gap-1 text-xs font-semibold">Period
        <select className={field} value={period} onChange={e => { setPeriod(e.target.value); setExportError(""); }} disabled={!d}>
          <option value="all">{year === currentYear ? "Year to date" : "Full year"}</option>
          {(d?.months ?? []).map(m => <option key={m.month} value={m.month}>{monthName(m.month)}</option>)}
        </select>
      </label>
      <button className={button} disabled={!canExport || selected.length === 0} onClick={() => exportSelected("summary")}>
        <Download size={15} /> Export financial CSV
      </button>
    </div>
    {exportError && <p role="alert" className="text-sm text-red-700">{exportError}</p>}
    {q.isError ? <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-800">{q.error instanceof Error ? q.error.message : "Unable to load report."}</p> :
      q.isPending || !d ? <p className={panel}>Loading financial report…</p> : <>
      <h3 className="text-lg font-bold text-ink">{title}</h3>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric label="Cash received" value={totals.received_cents} color="text-emerald-800" detail="Payments recorded by receipt date; includes tax if collected" />
        <Metric label="Recorded expenses" value={totals.expense_cents} detail="By expense date · includes helper payments" />
        <Metric label="Recorded cash surplus" value={totals.cash_surplus_cents} color={tone(totals.cash_surplus_cents)} detail="Receipts less recorded expenses; not taxable profit" />
        <Metric label="Invoices issued" value={totals.billed_cents} detail={`${totals.invoice_count} issued invoices · including invoiced tax`} />
      </div>
      <p className="text-xs text-muted-foreground">Includes recorded payments and non-void expenses only. Reversals and voids correct the original periods. No bank reconciliation, unrecorded costs, tax remittances or depreciation are included. Financial CSV contains one row per selected month with category and recorded-tax breakdowns; detailed expenses are exported separately from Expenses.</p>
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <section className={panel + " grid gap-3"}>
          <h3 className="font-bold text-ink">Monthly cash movement · {year}</h3>
          <div className="flex gap-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-sky-700" /> Received</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded bg-slate-400" /> Expenses</span>
          </div>
          {d.months.map(m => <div key={m.month} className={"grid grid-cols-[36px_minmax(0,1fr)] gap-2 items-center " + (period === m.month ? "rounded bg-sky-50 p-1" : "px-1")}>
            <p className="text-xs font-semibold">{monthName(m.month, true)}</p>
            <div className="grid gap-1">
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded bg-slate-100 overflow-hidden"><div className="h-full rounded bg-sky-700" style={{ width: `${m.received_cents / max * 100}%` }} /></div>
                <span className="text-xs w-[98px] text-right tabular-nums">{cad(m.received_cents)}</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-2 rounded bg-slate-100 overflow-hidden"><div className="h-full rounded bg-slate-400" style={{ width: `${m.expense_cents / max * 100}%` }} /></div>
                <span className="text-xs w-[98px] text-right tabular-nums">{cad(m.expense_cents)}</span>
              </div>
            </div>
          </div>)}
        </section>
        <section className={panel + " grid gap-3"}>
          <h3 className="font-bold text-ink">Expense breakdown · {title}</h3>
          <div className="rounded-xl bg-slate-50 p-3 flex flex-wrap justify-between gap-1">
            <div><p className="text-sm font-semibold">Helper payments</p><p className="text-xs text-muted-foreground">Already included in expenses</p></div>
            <p className="font-bold tabular-nums">{cad(totals.helper_cents)}</p>
          </div>
          {totals.categories.length === 0 && <p className="text-sm text-muted-foreground">No recorded expenses for this period.</p>}
          {totals.categories.map(c => <div key={c.category} className="grid gap-1">
            <div className="flex justify-between gap-2 text-sm"><span>{expenseCategoryNames[c.category]}</span><span className="font-semibold tabular-nums">{cad(c.total_cents)}</span></div>
            <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className="h-full rounded-full bg-sky-700" style={{ width: `${c.total_cents / Math.max(1, totals.expense_cents) * 100}%` }} /></div>
          </div>)}
          <div className="mt-2 border-t border-border pt-3 flex justify-between font-semibold text-sm"><span>Total expenses</span><span>{cad(totals.expense_cents)}</span></div>
        </section>
      </div>
      <section className={panel + " grid gap-3"}>
        <h3 className="font-bold">Monthly comparison · {year}</h3>
        <div className="overflow-x-auto">
          <table className="min-w-[575px] w-full text-sm">
            <thead><tr className="bg-slate-50 text-left text-xs text-muted-foreground"><th scope="col" className="p-2">Month</th><th scope="col" className="p-2 text-right">Cash received</th><th scope="col" className="p-2 text-right">Expenses</th><th scope="col" className="p-2 text-right">Cash surplus</th><th scope="col" className="p-2 text-right">Invoiced</th></tr></thead>
            <tbody>{d.months.map(m => <tr key={m.month} className={"border-t border-border " + (period === m.month ? "bg-sky-50" : "")}>
              <th scope="row" className="p-2 text-left font-medium">{monthName(m.month, true)}</th>
              <td className="p-2 text-right tabular-nums">{cad(m.received_cents)}</td>
              <td className="p-2 text-right tabular-nums">{cad(m.expense_cents)}</td>
              <td className={"p-2 text-right font-semibold tabular-nums " + tone(m.received_cents - m.expense_cents)}>{cad(m.received_cents - m.expense_cents)}</td>
              <td className="p-2 text-right tabular-nums">{cad(m.billed_cents)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      </section>
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-lg font-bold">Accounts receivable</h3><p className="text-xs text-muted-foreground">Current open balances across all years · as of {d.today}</p></div><div className="flex flex-wrap gap-2">
          <button className={button} disabled={!canExport || d.receivables.count !== d.receivables.rows.length} onClick={() => exportSelected("receivables")}><Download size={15} /> Export open invoices CSV</button>
          <button className={button} onClick={openBilling}>All documents <ArrowRight size={14} /></button>
        </div></div>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Metric label="Outstanding" value={d.receivables.outstanding_cents} detail={`${d.receivables.count} issued invoices with balances`} />
          <Metric label="Overdue" value={d.receivables.overdue_cents} color={d.receivables.overdue_cents ? "text-red-700" : "text-ink"} detail={`${d.receivables.overdue_count} past due`} />
          <Metric label="Commercial balances" value={d.receivables.commercial_cents} detail="Subset of outstanding" />
          <Metric label="No due date" value={d.receivables.no_due_date_cents} detail="Subset of outstanding" />
        </div>
        <div className={panel + " grid gap-2"}>
          {!d.receivables.rows.length && <p className="text-sm text-muted-foreground">No outstanding issued invoices.</p>}
          {d.receivables.rows.map(x => <button type="button" key={x.id} onClick={() => openDocument(x.id)} className="w-full rounded-xl border border-border p-3 text-left flex flex-wrap items-center justify-between gap-2 hover:border-sky-500">
            <div><p className="font-semibold text-sm break-words">{x.bill_to_name} · {x.contact_type === "commercial" ? "Commercial" : "Individual"}</p><p className="text-xs text-muted-foreground">{x.document_number} · {x.due_date ? "Due " + x.due_date : "No due date"}</p></div>
            <div className="text-right"><p className={"font-semibold tabular-nums " + (x.due_date !== null && x.due_date < d.today ? "text-red-700" : "text-ink")}>{cad(x.balance_cents)}{x.due_date !== null && x.due_date < d.today ? " · Overdue" : ""}</p><p className="text-xs text-muted-foreground">{cad(x.paid_cents)} received</p></div>
          </button>)}
          {d.receivables.count > d.receivables.rows.length && <p className="text-xs text-muted-foreground">Showing first {d.receivables.rows.length} of {d.receivables.count} invoices. Totals include all open balances. Export is disabled to prevent an incomplete file; see All documents for the rest.</p>}
        </div>
      </section>
    </>}
  </section>;
}
