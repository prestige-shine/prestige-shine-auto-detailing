import { test } from "node:test";
import assert from "node:assert/strict";
import { servicePreset, insertPresetLine } from "../src/lib/management-service-presets.ts";
test("matches website pricing by Atlantic price-list date and vehicle size", () => {
  assert.equal(servicePreset("full", "midsize-suv", "2026-12-31").unitPrice, "275.00");
  assert.equal(servicePreset("full", "midsize-suv", "2027-01-01").unitPrice, "250.00");
  assert.equal(servicePreset("full", "small-mid-pickup", "2027-01-01").unitPrice, "250.00");
  assert.equal(servicePreset("full", "car", "2027-01-01").unitPrice, "200.00");
  assert.equal(servicePreset("full", "", "2027-01-01"), null);
  assert.equal(servicePreset("full", "car", "2027-02-30"), null);
});
test("ceramic and negotiated contract presets never silently fill an amount", () => {
  assert.equal(servicePreset("ceramic-prestige-elite", "", "2027-01-01").referenceCents, 145000);
  assert.equal(servicePreset("ceramic-prestige-elite", "", "2027-01-01").unitPrice, "");
  assert.equal(servicePreset("tractor", "", "2027-01-01").unitPrice, "");
  assert.equal(servicePreset("interior", "", "2027-01-01").unitPrice, "");
});
test("adds preset only to an unused line or appends; never replaces a partially entered line", () => {
  const blank = { key: 0, description: "", quantity: "1", price: "" };
  const first = insertPresetLine([blank], 1, "Full detail", "200.00");
  assert.equal(first.lines.length, 1);
  assert.equal(first.lines[0].price, "200.00");
  const second = insertPresetLine(first.lines, first.nextKey, "Tractor", "");
  assert.equal(second.lines.length, 2);
  assert.equal(second.lines[0].description, "Full detail");
  assert.equal(second.lines[1].key, 1);
  const half = { ...blank, price: "25.00" };
  assert.equal(insertPresetLine([half], 1, "Test", "1.00").lines.length, 2);
  const full = Array.from({ length: 50 }, (_, i) => ({ ...half, key: i }));
  assert.equal(insertPresetLine(full, 50, "Test", "1.00").lines.length, 50);
});
