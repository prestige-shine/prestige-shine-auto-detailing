# Phase 14A — Staff roster, work assignments and paid labour
Local fictional preview only. Keep the Phase 13A backup and do not deploy or run review SQL against production. Database tests create synthetic records inside a transaction and roll back.

- Staff record: named internal helper/employee roster; active/inactive and editable label. It does not create an authentication account, HR file, payroll deductions, remittances, wages or tax treatment.
- Work assignments: one staff member, work date, optional appointment on that date and description, optional agreed CAD amount. Multiple helpers may have distinct assignments. Daily work across several cars can be recorded without an appointment; no automatic cost allocation. Job details and staff labels are captured as snapshots; moving or cancelling a booking does not move or void an assignment. Review assignments manually if jobs change.
- Payments: only actual money already paid, via explicit review. Each payment and its single linked expense are created atomically. Retrying the same request does not duplicate it. Can record partial payments; no actual money moves. Agreed amount is not automatically a bill or payroll liability. No automated matching of already manually entered expenses; do not enter those a second time.
- The Expenses module counts paid labour on the date paid under Helper payments. Tax included remains unknown. Voiding the linked expense automatically removes it from the labour paid summary. A work assignment can be voided only after all its linked payments have been corrected/voided. Recorded work and payments are preserved, not deleted.
- Staff data access requires admin authentication, independent RLS and RPC checks, and local-only app gate. Direct public or authenticated writes to new tables are denied.
- Labour totals group work by work date and include payments made later. Expense totals group actual cash by payment date. Amounts are not net profit, payroll, automatic HST or tax filings; no employee accounts, document uploads, or profitability reporting yet.

## Laptop manual acceptance
1. In Management → Staff & labour, choose New staff, enter **Helper Preview** (fictional), and save.
2. Select Assign work; choose Helper Preview, today's date, leave appointment as Daily shop work, description "Test detailing help", agreed $100, save.
3. Confirm agreed amount, then Record payment of $100, today, cash, reference TEST-LABOUR, tick confirmation, save.
4. Verify Paid against this work = $100 (plus any previous fictional tests).
5. Open Expenses in the current payment month. Verify exactly one new Helper payments expense for $100. Do not also enter a manual expense.
6. Optionally void that expense with a fictional correction reason, return to Staff & labour and verify paid disappears; void the assignment to preserve correction history.
7. Test attaching another fictional assignment to a saved February 2028 appointment, and verify no extra booking is created. Use only fictional test data.
8. Full production readiness review and independent authorization remain required.
