# Phase 12 — Smart booking (isolated local preview)

Requires Phase 10 and Phase 11. Development branch only; do not apply these SQL review scripts to the live database. Use the restored synthetic local Supabase instance, API port 15421, and local Vite server on 127.0.0.1:5173.

## Behavior

- New or moved active reservations require saved availability for every covered date and must start/end inside its opening hours. The existing single-bay exclusion constraint prevents overlaps. Multi-day reservations occupy the bay continuously. Missing availability is closed. Existing jobs are not cancelled or moved by later calendar edits; staff must review conflicts.
- The website preview reads only free windows (date, opening and closing time), using the public API identity, not an admin or service-role credential. It excludes past time and reservations. Shift labels, customer records and appointment details are never returned by this projection.
- Website users select a preferred drop-off time in 30-minute increments with at least 30 minutes remaining in a free window. A fresh check runs before the fictional enquiry is saved. This is a request, not a reservation or confirmed service duration; the owner reviews the required length for each service and confirms by creating an appointment. Multiple enquiries can request the same slot.
- Local submissions require fictional email addresses ending in @example.invalid, use local-test source, disable photo uploads, and skip email notifications. The live website is not changed.

## Verification

Run the review script then the acceptance script over the local database container Unix socket as supabase_admin. Both scripts guard against unexpected non-test records; acceptance rolls back its fixtures. Tests cover blocked days, hours, overlap, adjacent jobs, cancellation, multi-day jobs, unsaved months, private data access, public range limits, and fractional-minute boundaries.

In the local admin, use the already saved fictional February 2028 roster: Day 1,2; Night 3,4; Float 5; Off 6–29. Book a fictional customer's appointment on February 1 (must reject), February 3 at 08:00 (must reject), then February 3 at 11:00–14:00 (must succeed). Use the local website booking enquiry and select February 2028. February 1,2,5 must not appear; February 3 must exclude 11:00–13:30 drop-off slots. Choose an available time and submit fictional contact details. Skip photos, verify success says the enquiry is local and unconfirmed, and confirm the enquiry in the admin. Do not enter real customer data or publish the preview.

Before any production deployment: review authentication, privacy and booking configuration, test the live-compatible schema safely in staging, set launch date, confirm booking policies and notification behavior, back up production, obtain owner approval.
