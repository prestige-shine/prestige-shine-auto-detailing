import test from "node:test";
import assert from "node:assert/strict";
import { requestTimes, formatRequestTime } from "../src/lib/public-booking-data.ts";
test("only start times inside the available window, never at closing", () => {
  const rows = [
    { available_date: "2028-02-03", opens: "08:30", closes: "11:00" },
    { available_date: "2028-02-03", opens: "14:00", closes: "17:00" },
    { available_date: "2028-02-04", opens: "08:30", closes: "17:00" },
  ];
  const t = requestTimes(rows, "2028-02-03");
  assert.equal(t[0], "08:30");
  assert.equal(t.at(-1), "16:30");
  assert(!t.includes("11:00"));
  assert(!t.includes("13:30"));
  assert(!t.includes("17:00"));
  assert.equal(requestTimes(rows, "2028-02-01").length, 0);
  assert.equal(formatRequestTime("08:30"), "8:30 AM");
  assert.equal(formatRequestTime("17:00"), "5:00 PM");
});
