# Phase 13A — Quick staff enquiry intake (local preview)

This is a local fictional-only workflow, not an authorized Meta integration. Do not apply review SQL to production or paste real Messenger conversations into the testing workspace. Phase 12B remains in force.

In Lead enquiries, click Quick enquiry. Choose the Facebook Messenger or phone/in-person source. Paste an explicitly labelled fictional summary or type the reviewed fields directly. The deterministic parser reads only labelled lines; ambiguous and conflicting dates/times are left empty. Raw pasted text stays in the current browser form, is not stored, and is not sent to an AI provider. Only selected reviewed fields are saved. Customer contact details are optional; empty strings in the existing website lead schema become NULL when linked to a customer. Discussed prices may be recorded as notes, not issued prices or invoices.

The public-availability indicator is advisory; a date closed to website enquiries may still accept additional owner-approved manual appointments if private availability permits. An enquiry is always saved as NEW. No automatic appointments, messages, invoices or customers are created. Link manually through the existing Phase 10 duplicate review. Explicitly confirm the appointment via the admin schedule. One request UUID is retained for retries; duplicate submissions of the same request are idempotent. Different separate enquiries may legitimately belong to the same person.

## Local test

Install the SQL review, then acceptance SQL over the local database socket, as supabase_admin. The guard recognizes the existing fictional Website Preview enquiry and other approved test fixtures. Acceptance rolls back its records. Test the parser with node --test tests/manual-enquiry-data.test.mjs. Refresh local admin and select Quick enquiry. Paste:

Name: Facebook Preview
Year: 2025
Make: Toyota
Model: Corolla
Service: Full detail
Date: 2028-02-04
Time: 8:30 AM
Notes: Starting price discussed $200

Click Fill labelled details. Leave email and phone blank. Check the reviewed box and save. Confirm a NEW Facebook enquiry appears, exact date/time and vehicle are retained, no appointment created. Link/create the fictional customer, verify contact fields remain empty and no booking exists. Do not send notifications.

## Phase 13B — Proposed Meta connection (not built or authorized)

Use Meta's official Page Conversations API with a Page-authorized credential and required permissions (pages_messaging, pages_manage_metadata, pages_read_engagement). Validate access through the owner's business Page and Meta App Review, including whether the current Business AI managed threads are available. Use a read-only integration initially: no message sends, automation overrides, booking confirmations or changes to the existing agent. Keep credentials in server-only secret storage, never chat, logs, browser bundles or GitHub. Verify application privacy and data retention, official API version and policy, role access, webhooks authenticity or authenticated polling, pagination, rate limits and stable deduplication by Page/conversation/message identity. Import only selected booking enquiries, not entire unrelated conversation history. Handle edits, ambiguities and missing data as reviewable drafts. Stage using test Page roles or fixtures before any connection to live customer messages.

Official reference: https://developers.facebook.com/docs/graph-api/reference/page/conversations/
Official setup: https://developers.facebook.com/docs/messenger-platform/getting-started/quick-start
