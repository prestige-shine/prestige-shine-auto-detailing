# Live website availability (review candidate)

This is the management-to-website half of the integration. The existing website-to-management enquiry sync is unchanged. No automatic appointments or payment/invoice creation. The website's existing submission, photos, notifications and pricing remain in place.

## Behavior
- Management Canada is the source of truth. One saved, scheduled/confirmed/in-progress/completed appointment closes the entire Atlantic date to public requests. Cancelled/no-show jobs release the date if nothing else reserves it and the saved schedule is open.
- Only the public date and bookable drop-off window are returned. No shift names, appointments, identities, notes, financial records or customer data. The original owner-only availability RPC remains owner-only; the new public one is deliberately narrow, read-only, 31 days per query and at most 180 days ahead.
- Unsaved/closed/past dates are unavailable. Times are 30-minute drop-off preferences within working hours, not the length of a confirmed job. Customers can choose “Contact me to arrange a date” whenever no date is suitable, including a temporary connection outage.
- The public site refreshes availability every 30 seconds while its scheduling step is visible and rechecks chosen dates/times just before submission. Enquiries alone do not reserve dates; the owner still confirms them manually.
- Calendar connection is disabled outside production. Preview must not submit a real website enquiry or send test notifications.

## Rollout (keep the existing live website commit until owner approves)
1. Check production website main, management production, and saved availability. Review the candidate and build in preview.
2. Run only `01-management-calendar.sql` in **Prestige Shine Management Canada** (project `qkiefjwsbelryrwszqgi`). The script creates one read-only function and grants execute only to anonymous requests using a publishable API key. No existing management table/trigger/policy changes. Do not run in Prestige Shine Leads.
3. Verify function existence, customer/appointment counts unchanged, anonymous cannot read the underlying private tables, original owner-only function remains denied to anonymous:
   ```sql
   SELECT
     to_regprocedure('public.management_website_calendar(date,integer)') IS NOT NULL AS calendar_installed,
     has_table_privilege('anon','public.management_availability_months','SELECT') AS private_schedule_read,
     has_table_privilege('anon','public.appointments','SELECT') AS private_appointments_read,
     has_function_privilege('anon','public.management_public_booking_windows(date,integer,integer)','EXECUTE') AS owner_function_access,
     (SELECT count(*) FROM public.customers) AS customers,
     (SELECT count(*) FROM public.appointments) AS appointments;
   ```
4. In Vercel project **prestige-shine-auto-detailing** (NOT management), using Production only, add `MANAGEMENT_CALENDAR_PUBLISHABLE_KEY` with the Canada management project's **sb_publishable_** key (not the website Leads project's key, not a service role or secret key). Use a masked prompt and never share credentials in a screenshot. Add `WEBSITE_CALENDAR_ENABLED=true` as Production Config. No changes to existing website Supabase or email variables.
5. Release reviewed website commit after approval; verify existing public URL/footer, quote form, scheduling step and actual known reserved/open dates. Submit one owner-authorized clearly labelled test enquiry and verify website email and management receipt. Archive the test. Do not create or cancel a real appointment for testing.
6. Rollback: redeploy the earlier production website commit (no database migrations required). To disable calendar reading independently, turn off the website flag and redeploy; the new form remains usable with “Contact me to arrange a date.” To revoke the public database function entirely, revoke EXECUTE from anon (after website rollback). No old enquiries, customers, or appointments are deleted.
