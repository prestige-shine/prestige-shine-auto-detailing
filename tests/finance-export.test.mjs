import test from "node:test";
import assert from "node:assert/strict";
import { financeSummaryCsv, receivablesCsv } from "../src/lib/finance-export.ts";

const m = { month:"2026-01-01",received_cents:161000,billed_cents:341000,billed_tax_cents:0,
 invoice_count:2,expense_cents:21500,helper_cents:10000,known_expense_tax_cents:1500,
 unknown_expense_tax_count:1,categories:[{category:"supplies",total_cents:11500},{category:"helper_payments",total_cents:10000}] };
const make = () => ({year:2026,today:"2026-02-28",months:[structuredClone(m),{...structuredClone(m),month:"2026-02-01",received_cents:100,billed_cents:0,invoice_count:0}],
 receivables:{outstanding_cents:180000,overdue_cents:0,commercial_cents:0,no_due_date_cents:180000,count:1,overdue_count:0,
 rows:[{id:"f1700000-0000-4000-8000-000000000001",document_number:"INV-1",bill_to_name:'=HYPERLINK("x")',contact_type:"individual",
 due_date:null,total_cents:341000,paid_cents:161000,balance_cents:180000}]}});
test("finance export contains only selected months, cents and each category; no duplicate total row",()=>{
 const r=make(), one=financeSummaryCsv(r,"2026-01-01").trimEnd().split("\r\n");
 assert.equal(one.length,2);
 assert.ok(one[0].includes("Helper payments CAD (included in expenses)"));
 assert.ok(one[1].includes('"2026-01",1610.00,215.00,1395.00,3410.00,2,0.00,15.00,1,115.00,0.00,100.00'));
 const both=financeSummaryCsv(r,"all").trimEnd().split("\r\n");
 assert.equal(both.length,3);
 assert.ok(both[2].includes('"2026-02",1.00,215.00,-214.00,0.00'));
 assert.throws(()=>financeSummaryCsv(r,"2026-12-01"));
});
test("receivables CSV escapes formula-like customer names and omits private data",()=>{
 const csv=receivablesCsv(make());
 assert.ok(csv.includes("LOCAL TEST - NOT FOR ACCOUNTING OR CUSTOMER USE"));
 assert.ok(csv.includes('"INV-1","\'=HYPERLINK(""x"")","individual","","No due date",3410.00,1610.00,1800.00'));
});
test("partial or unreconciled reports cannot be exported",()=>{
 const r=make();
 r.months[0].expense_cents++;
 assert.throws(()=>financeSummaryCsv(r,"all"));
 const incomplete=make();
 incomplete.receivables.count=51;
 incomplete.receivables.outstanding_cents=9000000;
 incomplete.receivables.rows=Array.from({length:50},(_,i)=>({...incomplete.receivables.rows[0], id:`f1700000-0000-4000-8000-${String(i+1).padStart(12,"0")}`}));
 incomplete.receivables.no_due_date_cents=9000000;
 assert.throws(()=>receivablesCsv(incomplete),/incomplete/);
});
