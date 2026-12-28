import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import logo from "@/assets/prestige-shine-lgo.png";
import { BUSINESS_NAME, STUDIO_EMAIL, STUDIO_PHONE } from "@/lib/whatsapp";
import { cad } from "@/lib/billing-money";
import type { BillingDocument } from "@/lib/billing.types";
import { billingListStatus } from "@/lib/billing-list-status";
import "./billing-document.css";

type Props = { doc: BillingDocument; paid: number; balance: number | null };
const dateLabel = (date: string) =>
  new Date(date).toLocaleDateString("en-CA", { timeZone: "America/Moncton" });

export function BillingDocumentSheet({ doc, paid, balance }: Props) {
  const invoice = doc.document_type === "invoice";
  const issuedInvoice = invoice && doc.status === "issued";
  const status = billingListStatus(
    doc,
    balance === null ? undefined : { invoice_id: doc.id, paid_cents: paid, balance_cents: balance },
  );
  const statusColor = status === "paid" || status === "accepted" ? "positive"
    : status === "unpaid" || status === "partially paid" ? "pending"
    : status === "void" || status === "declined" ? "negative" : "neutral";
  return (
    <article className="ps-doc" aria-label={`${invoice ? "Invoice" : "Quote"} ${doc.document_number}`}>
      <div className="ps-doc-header">
        <div className="ps-doc-company">
          <img src={logo} alt="" className="ps-doc-logo" width={92} height={92} loading="eager" />
          <div>
            <p className="ps-doc-brand">{BUSINESS_NAME}</p>
            <p>Miramichi, New Brunswick</p>
            <p>{STUDIO_PHONE}</p>
            <p>{STUDIO_EMAIL}</p>
          </div>
        </div>
        <div className="ps-doc-ident">
          <h2>{invoice ? "Invoice" : "Quote"}</h2>
          <p className="ps-doc-number">{doc.document_number}</p>
          <p className={`ps-doc-status ps-doc-status-${statusColor}`}>{status}</p>
          <p>{doc.issued_at ? "Issued" : "Created"}: {dateLabel(doc.issued_at ?? doc.created_at)}</p>
          {doc.due_date && <p>{invoice ? "Due" : "Valid until"}: {doc.due_date}</p>}
        </div>
      </div>
      <p className="ps-doc-test">LOCAL TEST DOCUMENT — NOT FOR CUSTOMER USE</p>
      <div className="ps-doc-customer">
        <div>
          <h3>{invoice ? "Bill to" : "Prepared for"}</h3>
          <p className="ps-doc-customer-name">{doc.bill_to_name}</p>
          {doc.bill_to_email && <p>{doc.bill_to_email}</p>}
          {doc.bill_to_phone && <p>{doc.bill_to_phone}</p>}
        </div>
        {doc.vehicle_label && <div><h3>Vehicle</h3><p className="ps-doc-customer-name">{doc.vehicle_label}</p></div>}
      </div>
      <table className="ps-doc-items">
        <colgroup><col className="ps-doc-description" /><col className="ps-doc-qty" /><col className="ps-doc-money" /><col className="ps-doc-money" /></colgroup>
        <thead><tr><th scope="col">Service / item</th><th scope="col">Qty</th><th scope="col">Unit price</th><th scope="col">Amount</th></tr></thead>
        <tbody>{doc.items.map((item, i) => (
          <tr key={i}>
            <td>{item.description}{item.vehicle_label && <div className="ps-doc-line-vehicle">Vehicle: {item.vehicle_label}</div>}</td><td>{item.quantity}</td><td>{cad(item.unit_cents)}</td><td>{cad(item.quantity * item.unit_cents)}</td>
          </tr>
        ))}</tbody>
      </table>
      <div className="ps-doc-totals-wrap">
        <dl className="ps-doc-totals">
          <div><dt>Subtotal</dt><dd>{cad(doc.subtotal_cents)}</dd></div>
          <div><dt>Discount</dt><dd>−{cad(doc.discount_cents)}</dd></div>
          <div><dt>Tax {doc.tax_bps === null ? "(not selected)" : `(${doc.tax_bps / 100}%)`}</dt><dd>{cad(doc.tax_cents)}</dd></div>
          <div className="ps-doc-total"><dt>Total (CAD)</dt><dd>{cad(doc.total_cents)}</dd></div>
          {issuedInvoice && <>
            <div><dt>Received</dt><dd>{cad(paid)}</dd></div>
            <div className="ps-doc-balance"><dt>Balance due</dt><dd>{cad(balance)}</dd></div>
          </>}
        </dl>
      </div>
      {doc.notes && <div className="ps-doc-notes"><h3>Terms / notes</h3><p>{doc.notes}</p></div>}
      <footer className="ps-doc-footer">
        <p>Thank you for choosing Prestige Shine Auto Detailing.</p>
        <p>LOCAL TEST DOCUMENT — NOT FOR CUSTOMER USE</p>
      </footer>
    </article>
  );
}

// A print-only copy at the body root lets long documents paginate naturally,
// without printing the surrounding app, navigation, private notes or payment actions.
export function BillingDocumentPreview(props: Props) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return <>
    <div className="ps-screen-document"><BillingDocumentSheet {...props} /></div>
    {mounted && createPortal(
      <div className="ps-print-root"><BillingDocumentSheet {...props} /></div>,
      document.body,
    )}
  </>;
}
