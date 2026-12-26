# Management V3 — billing preview (December 26, 2026)

This phase adds quotes, invoices and manual payment records to the existing local management workspace. All changes are development-only. The hosted database and production website have not been modified.

## Workflow
1. Find or create a fictional customer in Customers.
2. Open Quotes & invoices, create a quote or standalone invoice, select the customer and optional vehicle.
3. Add whole-number quantities and unit prices (CAD), a document-level discount and customer-facing terms. Tax is intentionally blank on new drafts. Enter an explicitly confirmed tax rate; zero is an explicit choice, not an assumed exemption.
4. Save draft, review and mark issued. No email or external payment is sent. Quotes can be marked accepted or declined.
5. Convert an accepted quote to a draft invoice exactly once. The quote's line items, pricing, discount, tax and billing snapshot are preserved; due date and terms can be edited.
6. Mark the invoice issued, then record money already received (cash, e-transfer, cheque, card, other). Partial payments reduce balance; overpayments are rejected. A reversal preserves the original payment with a reason; it is not a refund.
7. Use Print / PDF for local test output. Every printable document is labelled NOT FOR CUSTOMER USE.

## Review status
- Phase 1 actual local-browser evidence: test user rejected until admin role granted; customer, vehicle, and appointment created; conflicting appointment rejected.
- Phase 2 SQL and synthetic acceptance script passed in an embedded PostgreSQL test with simulated Supabase roles and auth.uid; actual local Supabase container acceptance also passed on Kevin’s laptop (screenshot confirmed synthetic records rolled back).
- Phase 2 TypeScript, production build and all 24 Node tests passed in an isolated working copy.
- Nothing deployed to production. New interfaces remain restricted by server gate to a loopback test database.

## Known boundaries before deployment
- Test-only print layout; verify actual print/PDF output and confirm legal business identity, tax registration information, invoice numbering and required fields with owner/accountant before customer-facing invoices. No tax advice or automatic tax determination.
- Simple document discount and one user-selected tax rate; no mixed tax treatment, fractional quantities, deposits independent of invoices, refunds, accounting exports, automatic email, or payment processing.
- Manual records only. Balance is derived from payment history, not a separately editable field. List displays document status; detail displays balance and paid/partial status.
- No hard deletion or editing of issued financial records. Void/reversal and replacement process requires owner review (converted quotes are linked once).
- Existing project lockfile discrepancy remains unchanged; isolated build used npm install --no-package-lock. Browser acceptance with actual local Supabase API and print review remain required.
