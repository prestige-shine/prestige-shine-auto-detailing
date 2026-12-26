import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCents, parseTaxBps, billingTotals } from "../src/lib/billing-money.ts";
test("CAD input is exact and invalid fractions rejected", () => {
  assert.equal(parseCents("1500.05"), 150005);
  assert.equal(parseCents("0.1"), 10);
  for (const value of ["", "-5", "1.001", "1e3", "1,000", "Infinity", "1000000.01"])
    assert.throws(() => parseCents(value));
});
test("Tax remains unspecified until explicitly chosen; tax calculated after discount", () => {
  const items = [
    { description: "Coating", quantity: 1, unit_cents: 100000 },
    { description: "Maintenance", quantity: 2, unit_cents: 25000 },
  ];
  assert.equal(parseTaxBps(""), null);
  assert.equal(parseTaxBps("0"), 0);
  assert.deepEqual(billingTotals(items, 10000, null), {
    subtotal: 150000,
    taxAmount: null,
    total: null,
  });
  assert.deepEqual(billingTotals(items, 10000, 1500), {
    subtotal: 150000,
    taxAmount: 21000,
    total: 161000,
  });
  assert.deepEqual(
    billingTotals([{ description: "Example", quantity: 1, unit_cents: 10 }], 0, 1500),
    { subtotal: 10, taxAmount: 2, total: 12 },
  );
  assert.throws(() => billingTotals(items, 150001, 0));
  assert.throws(() =>
    billingTotals([{ description: "test", quantity: 1.5, unit_cents: 100 }], 0, 0),
  );
});
