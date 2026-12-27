# Phase 11 — Private work roster and availability (local preview)

Prerequisite: Phase 10 development files and database review installed. The only added data structure is the admin-only management_availability_months table and its validated save RPC. No changes to existing website lead form, appointments, invoice data, or production schema. Keep the existing management feature gate local-only.

## Workflow
1. Go to Management → Availability.
2. Paste the complete text exported by Shift Schedule using Share → Text. The app ignores the known app footer and verifies the month and every calendar date; duplicate, missing, out-of-range or unrecognized entries are rejected. It handles leap years.
3. Both days off and night-shift days default to 08:30–17:00, as confirmed by the owner; either time window can be edited before preview. Day and float shifts start blocked. Times are Miramichi shop time.
4. Preview. Adjust individual days and hours, including personal days you want blocked. Existing scheduled, confirmed and in-progress appointments that do not fit within the displayed hours are flagged for review, never changed.
5. Confirm and save. A whole-month plan is saved atomically. Editing/reimporting a month replaces its plan only after review; stale revisions cannot overwrite a newer saved plan. No raw Shift Schedule footer, notes or personal appointments are stored.
6. Re-open the month to verify. The admin-only screen and all stored incoming shift labels remain private. This is advisory in the local preview. No public dates are exposed, no online request is rejected, and no manual appointment is automatically blocked until those separate cutover steps are implemented and verified.

## Acceptance
- Run phase11-availability-review.sql on the isolated fictional local database only, then phase11-availability-acceptance.sql over the local database socket as supabase_admin.
- Acceptance covers leap-month data, invalid/out-of-range and duplicate days, invalid hours, atomic replacement, stale revision, direct-write denial, non-admin reads/writes and anonymous denial, and keeping existing appointment and lead counts unchanged. Synthetic test records roll back.
- Parser tests: node --experimental-strip-types --test tests/availability-data.test.mjs.
- Use a fictional complete exported roster for laptop UI testing. Do not commit a personal roster to GitHub. Do not apply review/acceptance SQL to production.
- Before public availability is introduced: test timezone boundaries, public access limited to date/window data without shift types, concurrency with booking reservations, closed-by-default policy for missing months, and manual overrides. Continue to require owner's approval for an actual confirmed appointment.
