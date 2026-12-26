import type { BillingItem } from "./billing.types";
const MAX_CENTS = 100_000_000;
export function parseCents(value: string): number {
  const text = value.trim();
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text))
    throw new Error("Enter a non-negative amount with at most two decimal places.");
  const [whole, fraction = ""] = text.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > MAX_CENTS) throw new Error("Amount exceeds the document limit.");
  return cents;
}
export function parseTaxBps(value: string): number | null {
  if (!value.trim()) return null;
  const bps = parseCents(value);
  if (bps > 3000) throw new Error("Tax rate must be between 0 and 30 percent.");
  return bps;
}
export function billingTotals(items: BillingItem[], discount: number, tax: number | null) {
  if (items.length < 1 || items.length > 50) throw new Error("Enter between 1 and 50 line items.");
  let subtotal = 0;
  for (const i of items) {
    if (
      !i.description.trim() ||
      i.description.trim().length > 300 ||
      !Number.isInteger(i.quantity) ||
      i.quantity < 1 ||
      i.quantity > 1000 ||
      !Number.isInteger(i.unit_cents) ||
      i.unit_cents < 0 ||
      i.unit_cents > MAX_CENTS
    )
      throw new Error("Check line item description, quantity and price.");
    subtotal += i.quantity * i.unit_cents;
    if (subtotal > MAX_CENTS) throw new Error("Document total exceeds the limit.");
  }
  if (!Number.isInteger(discount) || discount < 0 || discount > subtotal)
    throw new Error("Discount cannot exceed subtotal.");
  if (tax === null) return { subtotal, taxAmount: null, total: null };
  if (!Number.isInteger(tax) || tax < 0 || tax > 3000) throw new Error("Invalid tax rate.");
  const taxable = subtotal - discount;
  const taxAmount = Math.floor((taxable * tax + 5000) / 10000);
  const total = taxable + taxAmount;
  if (total > MAX_CENTS) throw new Error("Document total exceeds the limit.");
  return { subtotal, taxAmount, total };
}
export function cad(cents: number | null): string {
  return cents === null
    ? "Not set"
    : new Intl.NumberFormat("en-CA", { style: "currency", currency: "CAD" }).format(cents / 100);
}
export const decimalCents = (cents: number) => (cents / 100).toFixed(2);
