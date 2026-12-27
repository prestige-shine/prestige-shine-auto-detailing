export const expenseCategories = [
  "supplies", "equipment", "helper_payments", "propane", "electricity",
  "advertising", "maintenance", "insurance", "software", "vehicle", "other",
] as const;
export type ExpenseCategory = typeof expenseCategories[number];
export const expenseCategoryNames: Record<ExpenseCategory,string> = {
  supplies:"Chemicals & supplies", equipment:"Equipment & tools", helper_payments:"Helper payments",
  propane:"Propane", electricity:"Electricity", advertising:"Advertising",
  maintenance:"Repairs & maintenance", insurance:"Insurance", software:"Software & subscriptions",
  vehicle:"Vehicle expenses", other:"Other",
};
export type ExpenseMethod = "cash" | "e_transfer" | "cheque" | "card" | "other";
export const expenseMethodNames: Record<ExpenseMethod,string> = {
  cash:"Cash", e_transfer:"E-transfer", cheque:"Cheque", card:"Card", other:"Other",
};
export type ExpenseRow = {
  id:string; expense_date:string; category:ExpenseCategory; vendor:string; description:string;
  amount_cents:number; tax_cents:number|null; method:ExpenseMethod; reference:string|null; notes:string|null;
  created_at:string; voided_at:string|null; void_reason:string|null;
};
export function expenseCsv(rows: ExpenseRow[]) {
  const cell = (v: string | number | null) => {
    let s = v === null ? "" : String(v);
    // Never let untrusted vendor/description/reference text be opened as a spreadsheet formula.
    if (/^[\s]*[=+\-@]|^[\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"','""') + '"';
  };
  const amount = (n:number|null) => n === null ? "" : (n/100).toFixed(2);
  const header = ["Expense ID","Date","Category","Vendor","Description","Amount CAD (tax included)","Tax included CAD (if recorded)","Payment method","Reference","Status","Void reason"];
  return [header, ...rows.map(r=>[
    r.id,r.expense_date,expenseCategoryNames[r.category],r.vendor,r.description,amount(r.amount_cents),amount(r.tax_cents),
    expenseMethodNames[r.method],r.reference,r.voided_at?"Voided":"Recorded",r.void_reason
  ])].map(r=>r.map(cell).join(",")).join("\r\n")+"\r\n";
}
