# Management Phase 1 preview

Status: local synthetic database acceptance tests passed on Kevin's laptop on December 26, 2026, against the base migrations and reviewed schema at commit 7e40bcf5bb991003db8d5239d0ecbe8471d98b80. The fixtures rolled back. The production backup and test restore were separate operations. No production deployment or schema change is authorized by this document.

## Implemented
- Customer search, pagination, create and edit; individual or commercial accounts.
- Multiple vehicles per customer, vehicle editing, reviewed links to original enquiries.
- Seven-day schedule, appointments created from customer/vehicle, edit and update status, cancellation release, overlap protection in database.
- All new server functions use the existing authenticated user client and check admin membership; no service-role client is used. RLS is independently enforced in the tested database.
- Default-off server gate; this version only accepts a matching loopback HTTP Supabase URL, not a production or hosted URL.
- Atlantic time conversion, including rejection of ambiguous/nonexistent DST wall times.

Booking policy: one reserved working slot across the shop, as in the tested phase 1 schema. Multi-bay rules remain a decision before rollout. Not implemented: archive/merge, search by contact details, invoice/quote/payment, reminders, financial import, photo workflow, customer self-booking.

## Local preview
Keep the already-tested local Supabase stack running. Keep the firewall restrictions in place. Do not restore real customer data. In a separate fresh source copy, install dependencies; the repository's existing npm lockfile may be out of sync, so an isolated **npm install --ignore-scripts --no-package-lock** can be used for preview testing instead of npm ci (do not change production dependencies). Then invoke the local preview script from that source folder: `powershell.exe -NoProfile -File .\docs\management-v3\local-preview.ps1` (if execution policy blocks scripts, review the script and run its contents interactively rather than relaxing policy system-wide). The script verifies the local API and does not read or display service keys. Visit http://127.0.0.1:5173/auth.

Create a fictional local account via the existing sign-up form; never reuse a production password. From a separate PowerShell window, grant admin to only that exact fictional email using the explicitly named local container. For example, after creating preview-admin@example.com:

```powershell
docker exec supabase_db_PrestigeShineRestoreTest psql -U supabase_admin -d postgres -X -v ON_ERROR_STOP=1 -c "INSERT INTO public.user_roles (user_id, role) SELECT id, 'admin'::public.app_role FROM auth.users WHERE email = 'preview-admin@example.com' ON CONFLICT DO NOTHING;"
```

Confirm the insert affected one row (or that the role already exists). Sign in to the local site. Verify a different fictional authenticated account without the admin role cannot access the management pages. Test customer/vehicle creation, linkage, bookings, conflicting reservations, cancellation, editing, sign out and sign in. Do not enter real customer information. The base repo's normal public enquiry and notification flow is outside these changes. Do not push or merge into main before a separate review.

Stop the local web process with Ctrl+C and stop the local test stack when finished; do not expose shared dev keys on the network.

## Development verification (December 26, 2026)
- Full TypeScript check: passed.
- Full Vite/Nitro build: passed (existing deprecation/bundle-size warnings).
- Node test suite: 22 passed, 0 failed, including existing photo-upload and quote-flow tests plus the date/time and gate checks.
- Build verified using an isolated install with the package manifest; the checked-in npm lockfile was already out of sync, and was not changed.
- The management environment gate is present in the server bundle and absent from client assets.
- Local browser verification observed December 26: non-admin restriction, local admin grant, customer and vehicle record creation, booking saved and displayed in schedule, overlapping booking rejected with a clear error. Still required: enquiry linking, account-switch/sign-out, edit/cancellation and cross-device UI review before rollout.
