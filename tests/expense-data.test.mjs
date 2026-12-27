import test from "node:test";
import assert from "node:assert/strict";
import { expenseCsv } from "../src/lib/expense-data.ts";
const row={id:"test",expense_date:"2026-12-26",category:"supplies",vendor:"Fictional Vendor",description:"Test chemicals",amount_cents:11500,tax_cents:1500,method:"card",reference:"REF",notes:"PRIVATE",created_at:"2026-12-26",voided_at:null,void_reason:null};
test("CSV preserves cents, category, date and recorded/voided status",()=>{
  const csv=expenseCsv([row,{...row,amount_cents:5000,tax_cents:null,voided_at:"now",void_reason:"Correction"}]);
  assert.ok(csv.includes('"115.00","15.00","Card"'));
  assert.ok(csv.includes('"50.00","","Card"'));
  assert.ok(csv.includes('"Recorded"'));
  assert.ok(csv.includes('"Voided","Correction"'));
  assert.ok(!csv.includes("PRIVATE"));
});
test("CSV escapes quotes and neutralizes spreadsheet formulas",()=>{
  const csv=expenseCsv([{...row,vendor:'=HYPERLINK("x")',description:'A "quoted", line',reference:"  +formula"}]);
  assert.ok(csv.includes(`"'=HYPERLINK(""x"")"`));
  assert.ok(csv.includes('"A ""quoted"", line"'));
  assert.ok(csv.includes(`"'  +formula"`));
});
