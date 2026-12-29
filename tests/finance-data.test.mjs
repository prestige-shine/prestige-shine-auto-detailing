import test from "node:test";
import assert from "node:assert/strict";
import { summarizeFinance, verifyFinanceReport } from "../src/lib/finance-data.ts";
const month = { month:"2026-01-01", received_cents:20000,billed_cents:125000,billed_tax_cents:0,invoice_count:2,
 expense_cents:21500,helper_cents:10000,known_expense_tax_cents:1500,unknown_expense_tax_count:1,
 categories:[{category:"supplies",total_cents:11500},{category:"helper_payments",total_cents:10000}] };
const report = () => ({
 year:2026,today:"2026-01-23",months:[structuredClone(month)],
 receivables:{outstanding_cents:105000,overdue_cents:80000,commercial_cents:80000,no_due_date_cents:25000,count:2,overdue_count:1,
 rows:[{id:"f1700000-0000-4000-8000-000000000001",document_number:"INV-1",bill_to_name:"Fleet Preview",contact_type:"commercial",due_date:"2026-01-22",total_cents:100000,paid_cents:20000,balance_cents:80000},
 {id:"f1700000-0000-4000-8000-000000000002",document_number:"INV-2",bill_to_name:"John Test",contact_type:"individual",due_date:null,total_cents:25000,paid_cents:0,balance_cents:25000}]}});
test("cash surplus subtracts helper pay once; invoices are not receipts",()=>{
 const r=verifyFinanceReport(report(),2026);
 const total=summarizeFinance(r.months);
 assert.equal(total.cash_surplus_cents,-1500);
 assert.equal(total.received_cents,20000);
 assert.equal(total.billed_cents,125000);
 assert.equal(total.helper_cents,10000);
 assert.equal(total.categories.reduce((s,c)=>s+c.total_cents,0),21500);
});
test("unreconciled categories, months, and receivables are rejected",()=>{
 for(const mutate of [
 r=>r.months[0].expense_cents++,r=>r.months[0].helper_cents++,
 r=>r.receivables.rows[0].balance_cents++,r=>r.receivables.overdue_count--,
 r=>r.receivables.commercial_cents++,r=>r.months[0].month="2026-02-01",
 r=>r.receivables.rows.push(r.receivables.rows[0]),
 ]) {let r=report();mutate(r);assert.throws(()=>verifyFinanceReport(r,2026));}
 assert.throws(()=>verifyFinanceReport(report(),2025));
});
test("empty periods and combined months preserve accurate cents",()=>{
 assert.equal(summarizeFinance([]).cash_surplus_cents,0);
 let another={...month,month:"2026-02-01",received_cents:50000};
 assert.equal(summarizeFinance([month,another]).cash_surplus_cents,27000);
});
