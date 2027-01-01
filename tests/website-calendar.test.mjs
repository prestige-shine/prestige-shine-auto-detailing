import test from "node:test";
import assert from "node:assert/strict";
import {
  atlanticToday,
  addDays,
  monthDays,
  shiftMonth,
  readWebsiteCalendar,
  requestTimes,
  isAvailable,
  MANAGEMENT_CALENDAR_URL,
} from "../src/lib/website-calendar.ts";
const now = new Date("2027-01-01T03:30:00Z"),
  today = atlanticToday(now);
const query = { from: "2027-01-01", days: 31 };
const env = {
  VERCEL_ENV: "production",
  WEBSITE_CALENDAR_ENABLED: "true",
  MANAGEMENT_CALENDAR_PUBLISHABLE_KEY: "sb_publishable_" + "x".repeat(30),
};
const window = { available_date: "2027-01-05", opens: "08:30", closes: "12:00" };
test("Atlantic date, month boundaries and time slots reflect saved hours", () => {
  assert.equal(today, "2026-12-31");
  assert.equal(atlanticToday(new Date("2027-07-01T02:30Z")), "2027-06-30");
  assert.equal(addDays("2027-01-31", 1), "2027-02-01");
  assert.equal(shiftMonth("2027-12-01", 1), "2028-01-01");
  assert.equal(monthDays("2028-02-01").length, 29);
  assert.deepEqual(requestTimes([window], window.available_date), [
    "8:30 AM",
    "9:00 AM",
    "9:30 AM",
    "10:00 AM",
    "10:30 AM",
    "11:00 AM",
    "11:30 AM",
  ]);
  assert.equal(
    isAvailable({ state: "ok", windows: [window] }, window.available_date, "8:00 AM"),
    false,
  );
  assert.equal(
    isAvailable({ state: "ok", windows: [window] }, window.available_date, "8:30 AM"),
    true,
  );
  assert.equal(
    isAvailable({ state: "unavailable", windows: [window] }, window.available_date, "8:30 AM"),
    false,
  );
});
test("never queries production calendar from preview, missing config, secret key or invalid range", async () => {
  const noFetch = () => assert.fail("network not allowed");
  for (const e of [
    { ...env, VERCEL_ENV: "preview" },
    { ...env, WEBSITE_CALENDAR_ENABLED: "false" },
    { ...env, MANAGEMENT_CALENDAR_PUBLISHABLE_KEY: "sb_secret_wrong" },
    { ...env, MANAGEMENT_CALENDAR_PUBLISHABLE_KEY: undefined },
  ])
    assert.equal((await readWebsiteCalendar(e, query, noFetch, now)).state, "unavailable");
  for (const q of [
    { from: "2027-02-30", days: 1 },
    { from: "2027-01-01", days: 32 },
    { from: "2028-01-01", days: 1 },
    { from: "2026-10-01", days: 1 },
  ])
    assert.equal((await readWebsiteCalendar(env, q, noFetch, now)).state, "unavailable");
});
test("only returns validated public fields, pins RPC and fails closed", async () => {
  const fetch = async (url, opts) => {
    assert.equal(url, MANAGEMENT_CALENDAR_URL + "/rest/v1/rpc/management_website_calendar");
    assert.equal(opts.headers.apikey, env.MANAGEMENT_CALENDAR_PUBLISHABLE_KEY);
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(opts.redirect, "error");
    assert.equal(opts.cache, "no-store");
    assert.deepEqual(JSON.parse(opts.body), { p_from: query.from, p_days: 31 });
    return new Response(JSON.stringify([window]));
  };
  assert.deepEqual(await readWebsiteCalendar(env, query, fetch, now), {
    state: "ok",
    windows: [window],
  });
  for (const bad of [
    [{ ...window, customer_name: "private data" }],
    [{ ...window, available_date: "2027-03-01" }],
    [window, window],
    [{ ...window, opens: "99:00" }],
    [{ ...window, closes: "08:45" }],
    { error: "upstream" },
    [{ ...window, available_date: "2026-12-30" }],
  ])
    assert.deepEqual(
      await readWebsiteCalendar(env, query, async () => new Response(JSON.stringify(bad)), now),
      { state: "unavailable", windows: [] },
    );
  assert.deepEqual(
    await readWebsiteCalendar(
      env,
      query,
      async () => new Response("not allowed", { status: 403 }),
      now,
    ),
    { state: "unavailable", windows: [] },
  );
  assert.deepEqual(await readWebsiteCalendar(env, query, async () => new Response("[]"), now), {
    state: "ok",
    windows: [],
  });
});
