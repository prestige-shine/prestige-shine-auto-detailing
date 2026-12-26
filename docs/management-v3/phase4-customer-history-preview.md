# Phase 4: Customer and vehicle history (local preview)
No SQL migration required. The new server function validates UUIDs and page inputs, checks the local-only management gate and admin role, and uses the user-scoped Supabase client with existing RLS. The vehicle filter is checked against the customer ID and both history queries are independently scoped to that customer. Each list has ten rows per page and an exact count. Archived vehicles referenced by historical appointments retain their labels; the filter lists active vehicles, while All vehicles includes historical and vehicle-less records.
Manual acceptance:
1. In Management > Customers select the fictional John Test. Confirm the history shows the 2026 Honda Civic appointment and the original quote and both test invoices.
2. Choose the Honda Civic filter. Verify the matching records. All vehicles includes any documents without vehicle information.
3. Open the previously paid invoice from history; it should show $1,610 received and $0 due. Use Customer history to return.
4. Click New quote with the Honda Civic filter active. Confirm customer and optional vehicle are preselected; cancel without creating another record. The existing authorization and ownership checks still apply to saving.
5. Click an appointment in history to enter its existing booking editor. Cancel to leave it unchanged.
The history displays recorded document status (not computed payment status), and includes appointments of all statuses; click individual invoices for current paid/balance values. No appointment-to-invoice relationship is inferred or inserted. The production site, schema and migrations are unchanged.
