import { z } from "zod";
import { expenseCategories } from "./expense-data.ts";

const money = z.number().int().min(0).max(100_000_000_000_000);
const count = z.number().int().min(0).max(100_000_000);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((s) => {
  const d = new Date(s + "T00:00:00Z");
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === s;
});
const category = z.object({ category: z.enum(expenseCategories), total_cents: money });
const month = z.object({
  month: date,
  received_cents: money,
  billed_cents: money,
  billed_tax_cents: money,
  invoice_count: count,
  expense_cents: money,
  helper_cents: money,
  known_expense_tax_cents: money,
  unknown_expense_tax_count: count,
  categories: z.array(category).max(expenseCategories.length),
});
const row = z.object({
  id: z.string().uuid(), document_number: z.string(), bill_to_name: z.string(),
  contact_type: z.enum(["individual", "commercial"]), due_date: date.nullable(),
  total_cents: money, paid_cents: money, balance_cents: money.positive(),
});
const report = z.object({
  year: z.number().int().min(2000).max(2100), today: date,
  months: z.array(month).min(1).max(12),
  receivables: z.object({
    outstanding_cents: money, overdue_cents: money, commercial_cents: money,
    no_due_date_cents: money, count, overdue_count: count, rows: z.array(row).max(50),
  }),
});
export type FinanceMonth = z.infer<typeof month>;
export type FinanceReport = z.infer<typeof report>;

export function verifyFinanceReport(value: unknown, requestedYear: number): FinanceReport {
  const result = report.safeParse(value);
  if (!result.success) throw new Error("Financial report could not be verified. No totals are shown.");
  const r = result.data;
  const currentYear = Number(r.today.slice(0, 4));
  const currentMonth = Number(r.today.slice(5, 7));
  const a = r.receivables;
  const sum = a.rows.reduce((s, x) => s + x.balance_cents, 0);
  const commercial = a.rows.filter(x => x.contact_type === "commercial").reduce((s, x) => s + x.balance_cents, 0);
  const overdue = a.rows.filter(x => x.due_date !== null && x.due_date < r.today).reduce((s, x) => s + x.balance_cents, 0);
  const noDue = a.rows.filter(x => x.due_date === null).reduce((s, x) => s + x.balance_cents, 0);
  const overdueCount = a.rows.filter(x => x.due_date !== null && x.due_date < r.today).length;
  if (
    r.year !== requestedYear || r.year > currentYear ||
    r.months.length !== (r.year === currentYear ? currentMonth : 12) ||
    r.months.some((m, i) => m.month !== `${r.year}-${String(i + 1).padStart(2, "0")}-01` ||
      m.billed_tax_cents > m.billed_cents || m.known_expense_tax_cents > m.expense_cents ||
      new Set(m.categories.map(c => c.category)).size !== m.categories.length ||
      m.categories.reduce((s, c) => s + c.total_cents, 0) !== m.expense_cents ||
      (m.categories.find(c => c.category === "helper_payments")?.total_cents ?? 0) !== m.helper_cents
    ) ||
    a.rows.length !== Math.min(a.count, 50) || a.overdue_count > a.count ||
    a.overdue_cents + a.no_due_date_cents > a.outstanding_cents || a.commercial_cents > a.outstanding_cents ||
    sum > a.outstanding_cents || commercial > a.commercial_cents || overdue > a.overdue_cents || noDue > a.no_due_date_cents ||
    overdueCount > a.overdue_count ||
    new Set(a.rows.map(x => x.id)).size !== a.rows.length ||
    a.rows.some(x => x.total_cents - x.paid_cents !== x.balance_cents) ||
    (a.count <= 50 && (sum !== a.outstanding_cents || commercial !== a.commercial_cents ||
      overdue !== a.overdue_cents || noDue !== a.no_due_date_cents || overdueCount !== a.overdue_count))
  ) throw new Error("Financial totals do not reconcile. No totals are shown.");
  return r;
}

export function summarizeFinance(months: FinanceMonth[]) {
  const totals = months.reduce((t, m) => ({
    received_cents: t.received_cents + m.received_cents,
    billed_cents: t.billed_cents + m.billed_cents,
    billed_tax_cents: t.billed_tax_cents + m.billed_tax_cents,
    invoice_count: t.invoice_count + m.invoice_count,
    expense_cents: t.expense_cents + m.expense_cents,
    helper_cents: t.helper_cents + m.helper_cents,
    known_expense_tax_cents: t.known_expense_tax_cents + m.known_expense_tax_cents,
    unknown_expense_tax_count: t.unknown_expense_tax_count + m.unknown_expense_tax_count,
  }), { received_cents: 0, billed_cents: 0, billed_tax_cents: 0, invoice_count: 0, expense_cents: 0,
    helper_cents: 0, known_expense_tax_cents: 0, unknown_expense_tax_count: 0 });
  const categories = expenseCategories.map(category => ({
    category, total_cents: months.reduce((s, m) => s + (m.categories.find(x => x.category === category)?.total_cents ?? 0), 0),
  })).filter(x => x.total_cents > 0).sort((a, b) => b.total_cents - a.total_cents);
  return { ...totals, cash_surplus_cents: totals.received_cents - totals.expense_cents, categories };
}
