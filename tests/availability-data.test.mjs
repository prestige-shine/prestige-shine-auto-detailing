import { test } from "node:test";
import assert from "node:assert/strict";
import {
  parseShiftSchedule,
  makeAvailability,
  validateAvailability,
  monthDates,
} from "../src/lib/availability-data.ts";
const sample =
  'My shift schedule of February 2028: Day 1, 2 Night 3, 4 Float  5 Off 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29\n\nI use "Shift Schedule" to manage/send my shifts. https://play.google.com/store/apps/details?id=lincyu.shifttable';
test("parses complete leap-year export and removes footer", () => {
  const r = parseShiftSchedule(sample);
  assert.equal(r.month, "2028-02-01");
  assert.equal(r.rows.length, 29);
  assert.equal(r.rows[2].shift, "night");
  const a = makeAvailability(
    r.rows,
    { opens: "09:00", closes: "17:00" },
    { opens: "09:00", closes: "15:00" },
  );
  assert.equal(a.filter((d) => d.available).length, 26);
  assert.equal(a[0].opens, null);
  assert.equal(a[2].closes, "15:00");
  assert.equal(validateAvailability(r.month, a), true);
});
test("rejects duplicate, missing, date overflow and unrecognized shift", () => {
  for (const bad of [
    sample.replace("Night 3, 4", "Night 2, 4"),
    sample.replace(", 29", ""),
    sample.replace("29", "30"),
    sample.replace("Float", "Other"),
    sample.replace("2028", "2027"),
  ])
    assert.throws(() => parseShiftSchedule(bad));
});
test("months validation and blocked day invariant", () => {
  assert.equal(monthDates("2027-02-01").length, 28);
  assert.throws(() => monthDates("2027-13-01"));
  const r = parseShiftSchedule(sample),
    a = makeAvailability(
      r.rows,
      { opens: "09:00", closes: "17:00" },
      { opens: "09:00", closes: "15:00" },
    );
  a[0].opens = "09:00";
  assert.equal(validateAvailability(r.month, a), false);
});
