import test from "node:test";
import assert from "node:assert/strict";
import { shopLocal, shopTimeToUtc, shiftShopDate } from "../src/lib/shop-time.ts";
import { managementEnabled } from "../src/lib/management-gate.ts";
test("Atlantic shop time in winter and summer, independent of machine zone", () => {
  assert.equal(shopTimeToUtc("2027-01-04T09:00"), "2027-01-04T13:00:00.000Z");
  assert.equal(shopTimeToUtc("2027-07-04T09:00"), "2027-07-04T12:00:00.000Z");
  assert.equal(shopLocal("2027-07-04T12:00:00.000Z"), "2027-07-04T09:00");
});
test("spring gap and fall ambiguity rejected; invalid date rejected", () => {
  for (const d of ["2027-03-14T02:30","2027-11-07T01:30","2027-02-30T10:00","2027-01-03T24:00"]) assert.throws(() => shopTimeToUtc(d));
  assert.equal(shiftShopDate("2027-12-31", 1), "2028-01-01");
  assert.equal(Date.parse(shopTimeToUtc("2027-03-15T00:00"))-Date.parse(shopTimeToUtc("2027-03-14T00:00")), 23*3600000);
});
test("gate off by default and never enabled for hosted projects", () => {
  const local = { MANAGEMENT_V3_ENABLED: "true", SUPABASE_URL: "http://127.0.0.1:15421", MANAGEMENT_V3_ALLOWED_SUPABASE_URL: "http://127.0.0.1:15421" };
  assert.equal(managementEnabled(local), true);
  assert.equal(managementEnabled({}), false);
  assert.equal(managementEnabled({...local, MANAGEMENT_V3_ENABLED: "false"}), false);
  assert.equal(managementEnabled({...local, MANAGEMENT_V3_ALLOWED_SUPABASE_URL: "http://127.0.0.1:54321"}), false);
  const hosted = "https://example.supabase.co";
  assert.equal(managementEnabled({...local, SUPABASE_URL: hosted, MANAGEMENT_V3_ALLOWED_SUPABASE_URL: hosted}), false);
});
