import test from "node:test";
import assert from "node:assert/strict";
import { prefillManualEnquiry, exactTime, exactDate } from "../src/lib/manual-enquiry-data.ts";
test("prefill only explicitly labelled details and do not guess relative dates", () => {
  const r = prefillManualEnquiry("Hello Kevin can I book tomorrow?\nName: Facebook Preview\nMake: Toyota\nModel: Corolla\nService: Full detail\nDate: 2028-02-04\nTime: 8:30 AM");
  assert.equal(r.fields.name, "Facebook Preview");
  assert.equal(r.fields.date, "2028-02-04");
  assert.equal(r.fields.time, "08:30");
  assert.equal(r.fields.email, undefined);
  assert.equal(prefillManualEnquiry("Date: tomorrow\nTime: sometime after lunch").fields.date, undefined);
  assert.equal(exactDate("2027-02-29"), false);
  assert.equal(exactDate("2028-02-29"), true);
  assert.equal(exactTime("12 PM"), "12:00");
  assert.equal(exactTime("12 AM"), "00:00");
});
test("conflicting date or time is not chosen; unknown/prototype labels are ignored", () => {
  const r = prefillManualEnquiry("Date: 2028-02-03\nDate: 2028-02-04\nTime: 9 AM\nTime: 10 AM\n__proto__: wrong\nconstructor: wrong");
  assert.equal(r.fields.date, undefined);
  assert.equal(r.fields.time, undefined);
  assert.deepEqual(r.ambiguous, ["date","time"]);
  assert.deepEqual(Object.keys(r.fields), []);
});
