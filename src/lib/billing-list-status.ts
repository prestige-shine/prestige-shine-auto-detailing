import type { SupabaseClient } from "@supabase/supabase-js";
import type { BillingDatabase, BillingDocument, PaymentSummary } from "./billing.types";

type StatusDoc = Pick<BillingDocument, "id" | "document_type" | "status" | "total_cents">;
export function billingListStatus(doc: StatusDoc, summary?: PaymentSummary): string {
  if (doc.document_type !== "invoice" || doc.status !== "issued") return doc.status;
  if (!summary || summary.invoice_id !== doc.id || doc.total_cents === null ||
      !Number.isSafeInteger(summary.paid_cents) || !Number.isSafeInteger(summary.balance_cents) ||
      summary.paid_cents < 0 || summary.balance_cents < 0 ||
      summary.paid_cents + summary.balance_cents !== doc.total_cents) return "issued · view details";
  return summary.balance_cents === 0 ? "paid" : summary.paid_cents > 0 ? "partially paid" : "unpaid";
}
export async function withBillingListStatus<T extends StatusDoc>(db: SupabaseClient<BillingDatabase>, docs: T[]) {
  const ids = docs.filter(d => d.document_type === "invoice" && d.status === "issued").map(d => d.id);
  const summaries = new Map<string, PaymentSummary>();
  if (ids.length) {
    const r = await db.rpc("management_payment_summary", { p_ids: ids });
    if (r.error) throw new Error("Unable to load invoice payment status. Please retry.");
    for (const s of r.data ?? []) summaries.set(s.invoice_id, s);
  }
  return docs.map(d => ({ ...d, listStatus: billingListStatus(d, summaries.get(d.id)) }));
}
