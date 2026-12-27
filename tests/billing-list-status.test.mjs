import { test } from "node:test";
import assert from "node:assert/strict";
import { billingListStatus } from "../src/lib/billing-list-status.ts";
const doc = {id:"invoice",document_type:"invoice",status:"issued",total_cents:100000};
const row = (paid_cents,balance_cents) => ({invoice_id:doc.id,paid_cents,balance_cents});
test("issued invoice labels reflect recorded active payments", () => {
  assert.equal(billingListStatus(doc,row(0,100000)),"unpaid");
  assert.equal(billingListStatus(doc,row(40000,60000)),"partially paid");
  assert.equal(billingListStatus(doc,row(100000,0)),"paid");
});
test("never guesses paid state when summary missing or inconsistent", () => {
  assert.equal(billingListStatus(doc),"issued · view details");
  assert.equal(billingListStatus(doc,row(100000,1000)),"issued · view details");
  assert.equal(billingListStatus(doc,row(105000,-5000)),"issued · view details");
  assert.equal(billingListStatus(doc,{...row(100000,0),invoice_id:"other"}),"issued · view details");
});
test("drafts, voids and quotes retain document status", () => {
  assert.equal(billingListStatus({...doc,status:"draft"},row(100000,0)),"draft");
  assert.equal(billingListStatus({...doc,status:"void"},row(100000,0)),"void");
  assert.equal(billingListStatus({...doc,document_type:"quote",status:"accepted"}),"accepted");
});
