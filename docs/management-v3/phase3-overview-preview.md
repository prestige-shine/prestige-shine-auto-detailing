# Phase 3: Management overview (isolated preview)
This is a read-only local-preview addition. Do not apply the review SQL to the production project.
- Overview is the default Management section. Its tab and existing sections remain accessible.
- Cash received this calendar month includes payments against issued invoices, grouped by receipt date in Atlantic time, excluding reversed payments. It is not revenue, profit, a tax return, or a bank reconciliation.
- Outstanding balances include issued unpaid/partially paid invoices, not quote values or draft/void invoices. Overdue means a due date earlier than today; no due date is not overdue.
- Next seven calendar days include today and active bookings that have not ended. First ten rows shown in each list, with total counts.
- Issued quotes awaiting response are listed separately from receivables.
- Clicking an outstanding invoice or issued quote opens the document; appointment cards open the corresponding schedule date.
- SQL function is security invoker, checks auth.uid() and admin role; anonymous execute revoked. All source table RLS remains in place. App server gate continues to require exact local Supabase URL.
- Apply phase3-overview-review.sql in the synthetic local DB, run phase3-overview-acceptance.sql (rolls back fixture rows), then reload PostgREST schema. Acceptance uses before/after balances so existing John Test records may remain.
- Live customer documentation, legally appropriate invoice configuration, accounting exports, expense tracking, production staging and security review are separate future work.
