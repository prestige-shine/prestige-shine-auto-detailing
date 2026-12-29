// Exports only the verified figures already loaded by the isolated management preview.
// No new queries, customer contact details, payment instructions or private notes.
import { expenseCategories, expenseCategoryNames } from "./expense-data.ts";
import { verifyFinanceReport, type FinanceReport } from "./finance-data.ts";

const localNotice = "LOCAL TEST - NOT FOR ACCOUNTING OR CUSTOMER USE";
const csvText = (v: string): string => {
  // Excel and other spreadsheet apps interpret formula-like untrusted text.
  const safe = /^[\s\uFEFF]*[=+\-@]|^[\t\r\n]/.test(v) ? "'" + v : v;
  return '"' + safe.replaceAll('"', '""') + '"';
};
const amount = (cents: number): string => (cents / 100).toFixed(2);
const csv = (rows: string[][]): string => rows.map(r => r.join(",")).join("\r\n") + "\r\n";

export function financeSummaryCsv(input: FinanceReport, period: string): string {
  const r = verifyFinanceReport(input, input.year);
  const months = r.months.filter(m => period === "all" || m.month === period);
  if (months.length === 0) throw new Error("Select an available reporting period.");
  // A row per month; no duplicate total row that an accountant might sum again.
  return csv([
    [
      "Status", "Report as of (Atlantic date)", "Month (YYYY-MM)",
      "Cash received CAD (gross)", "Recorded expenses CAD (gross)",
      "Recorded cash surplus CAD (not profit)", "Issued invoice total CAD (gross)",
      "Issued invoice count", "Tax billed CAD (not tax collected)",
      "Recorded expense tax CAD (known amounts only)", "Expenses with unknown tax (count)",
      ...expenseCategories.map(c => `${expenseCategoryNames[c]} CAD (included in expenses)`),
    ].map(csvText),
    ...months.map(m => [
      csvText(localNotice), csvText(r.today), csvText(m.month.slice(0,7)),
      amount(m.received_cents), amount(m.expense_cents),
      amount(m.received_cents - m.expense_cents), amount(m.billed_cents),
      String(m.invoice_count), amount(m.billed_tax_cents),
      amount(m.known_expense_tax_cents), String(m.unknown_expense_tax_count),
      ...expenseCategories.map(c => amount(m.categories.find(x => x.category === c)?.total_cents ?? 0)),
    ]),
  ]);
}

export function receivablesCsv(input: FinanceReport): string {
  const r = verifyFinanceReport(input, input.year);
  if (r.receivables.count !== r.receivables.rows.length) {
    throw new Error("The current list is incomplete. Export is unavailable.");
  }
  return csv([
    ["Status", "Balance as of (Atlantic date)", "Invoice number", "Bill to", "Customer type",
      "Due date", "Payment status", "Invoice total CAD", "Payments received CAD", "Outstanding CAD"].map(csvText),
    ...r.receivables.rows.map(x => [
      csvText(localNotice), csvText(r.today), csvText(x.document_number), csvText(x.bill_to_name),
      csvText(x.contact_type), csvText(x.due_date ?? ""),
      csvText(x.due_date === null ? "No due date" : x.due_date < r.today ? "Overdue" : "Outstanding"),
      amount(x.total_cents), amount(x.paid_cents), amount(x.balance_cents),
    ]),
  ]);
}
