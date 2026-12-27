# Phase 7 — Branded local quote and invoice preview

UI-only update; no database changes. Reuses the site's existing logo, business name,
public phone and email, and city. The local-test warning remains at the top and
bottom of the document. No tax registration number, business legal address,
payment instructions, or tax policy is invented. Existing documents retain their
numbers, customer/vehicle snapshots, amounts, taxes, notes and status. Print
renders a separate body-root document; it excludes private payment history and
the application controls. Browser-generated headers/footers can be disabled
in the user's print dialog.

Before any customer use, confirm business identity/address, tax registration
and applicable invoice requirements, and complete the deployment safety review.

Local visual acceptance:
- Open the existing paid 1,610 CAD and unpaid 1,800 CAD test invoices. Verify
  logo, contact details, exact amounts, balance and watermark.
- Open accepted quote: verify quote title, validity date where set, and no
  invoice-only balance rows.
- Print/PDF preview the paid invoice. Check one letter-size page, no app
  navigation, no private payment history, no duplicated rows, no clipping.
  Turn off browser headers and footers if enabled; do not send the test PDF.
- Test longer documents (up to 50 lines), page breaks, repeated item-table
  headers and narrow layouts before production.

TypeScript and build checked; server-rendered fixture verified paid, draft,
quote and 50-item markup. Actual browser pagination remains to be checked
on the local preview (headless browser binary unavailable in build environment).
