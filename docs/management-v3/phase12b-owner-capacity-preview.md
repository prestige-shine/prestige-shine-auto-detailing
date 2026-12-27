# Phase 12B — Owner-controlled booking capacity

Applies after Phase 12 in the local, fictional test environment only. Do not apply to a live database or deploy to production.

- A scheduled, confirmed, in-progress or completed reservation closes its entire Miramichi calendar date to website booking requests. Multi-day reservations close every covered date. The day reopens only after the last reservation is cancelled or recorded as no-show, if saved availability permits. Future bookings outside the saved calendar remain blocked.
- The admin may manually schedule more than one vehicle on the same date. Non-overlapping reservations save normally. Overlapping different vehicles require an explicit checkbox and a confirmation prompt each time a new/moved appointment would overlap. The database consumes the one-time approval request and records the approval privately. Unchanged notes and status edits preserve the prior approval; a new overlap on rescheduling requires fresh approval. Same-vehicle overlaps are prohibited.
- Website requests are enquiries, not reservations and not automatic confirmations. Multiple incoming requests for a currently open date can arrive before the owner books it; the owner reviews every request and only manually creates appointments.
- Public availability returns only bookable dates/opening hours; never raw appointments, personal roster details or overlap approval information. First reserved job closes online availability even if the owner has a helper.
- Admin capacity approval does not override shift-day availability or opening hours; adjust the private availability calendar first if needed.
- The original single-day appointment form now aligns the end date when its start date changes, while leaving deliberately multi-day reservations alone.

## Test
Run Phase 12B review and acceptance SQL on the authorized local synthetic restore over its Unix socket. The acceptance script rolls back all synthetic records. Phase 12 acceptance should be run before Phase 12B; its partial-day public-window expectations are intentionally superseded by the whole-day closing policy here.

In the local admin, use the previously saved fictional February 2028 roster. Schedule Taylor Preview on February 3 from 09:00 to 12:00. Verify the date disappears from the local website's date picker. For another existing fictional customer and a different vehicle, schedule 13:00–15:00 on that date (must save normally). Try an overlapping booking for a different vehicle at 10:00–11:00 without consent (must reject); after checking the schedule, select the explicit overlap checkbox and confirm (must save). The date stays closed online. Cancel all fictional bookings if cleanup is desired and verify that the date reopens. Confirm that same-vehicle overlap, blocked dates and outside hours still reject. Do not submit real customer details or send notifications.

The production website remains unchanged. Before any production migration, separately review staging, real production access rules, service capacity, launch configuration, backups and owner approval.
