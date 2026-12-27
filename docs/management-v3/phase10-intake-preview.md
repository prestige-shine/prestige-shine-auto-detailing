# Phase 10 — Website enquiry intake (local preview only)

The existing public website lead form and notification workflow are unchanged. New enquiries are already stored in `public.leads`. When the local-only management feature is enabled, the Overview displays the number of new enquiries from the loaded lead list (refreshed every 30 seconds while the tab is active). Review website enquiries opens the new-status lead list.

Open a request to link it to a new individual/commercial customer using its submitted name, email and phone, or select a possible existing match. Pick an existing vehicle, explicitly add the submitted make/model/year/color, or link without a vehicle. The intake RPC writes a new customer, optional vehicle and lead link atomically, refuses a second link, checks active customer/vehicle ownership and warns before duplicating a matching customer. It does not update the original lead, create an appointment, invoice, or send a message. If the needed existing customer is not among matches, use Customers → Link enquiry. Once linked, open the customer and book manually after checking availability. Review the submitted date/time and services in the original enquiry.

## Local validation
- Apply phase10-intake-review.sql using the local restore-test database over a Unix socket as supabase_admin.
- Run phase10-intake-acceptance.sql; it checks new/existing links, duplicate/invalid vehicle/archived lead and non-admin/anonymous denial; all created acceptance records roll back.
- Apply phase10-intake-fixture.sql to add exactly one fictional Taylor Preview lead for manual UI testing. The test fixture is inserted directly into the local database, not via a public-site submission; real email, public capture and production deployment are not tested by this fixture.
- Review the enquiry, select Create new customer, verify the vehicle selection, link/open customer, verify history and reopen the lead. No confirmed jobs should exist just from linking. If testing booking, choose a non-overlapping time and mark lead status manually after confirming.
- Confirm actual website request capture from a staging form with outbound notification safely isolated before production release.
- Do not apply these review/test/fixture files to production, don't modify live data, and don't deploy until permission, backup, restore and end-to-end tests pass.
