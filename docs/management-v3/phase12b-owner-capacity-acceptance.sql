-- Synthetic isolated local test; rows rolled back.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads WHERE id <> 'f1000000-0000-4000-8000-000000000010' OR email <> 'preview-intake@example.invalid')
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to test outside expected fictional local database';
  END IF;
END $$;
INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f1310000-0000-4000-8000-000000000001','authenticated','authenticated','capacity-admin@example.invalid',now(),now()),
 ('f1310000-0000-4000-8000-000000000002','authenticated','authenticated','capacity-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1310000-0000-4000-8000-000000000001','admin'),
 ('f1310000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1310000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1310000-0000-4000-8000-000000000001","role":"authenticated"}',true);

DO $$
DECLARE m date:=(date_trunc('month',now() AT TIME ZONE 'America/Moncton')+interval '2 months')::date;
  n integer; j jsonb; rev uuid; c uuid; c2 uuid; c3 uuid; v uuid; v2 uuid; v3 uuid; a uuid; b uuid; x uuid;
BEGIN
 SELECT revision INTO rev FROM public.management_availability_months WHERE month=m;
 n:=(m+interval '1 month')::date-m;
 SELECT jsonb_agg(jsonb_build_object('date',to_char(m+g.i,'YYYY-MM-DD'),'shift',CASE WHEN g.i=4 THEN 'day' ELSE 'off' END,'available',g.i<>4,'opens',CASE WHEN g.i=4 THEN NULL ELSE '08:30' END,'closes',CASE WHEN g.i=4 THEN NULL ELSE '17:00' END) ORDER BY g.i) INTO j FROM generate_series(0,n-1) AS g(i);
 PERFORM public.management_save_availability_month(m,j,rev);
 INSERT INTO public.customers(display_name) VALUES('Capacity Fictional 1') RETURNING id INTO c;
 INSERT INTO public.customers(display_name) VALUES('Capacity Fictional 2') RETURNING id INTO c2;
 INSERT INTO public.customers(display_name) VALUES('Capacity Fictional 3') RETURNING id INTO c3;
 INSERT INTO public.vehicles(customer_id,make,model) VALUES(c,'Toyota','Corolla') RETURNING id INTO v;
 INSERT INTO public.vehicles(customer_id,make,model) VALUES(c2,'Honda','Civic') RETURNING id INTO v2;
 INSERT INTO public.vehicles(customer_id,make,model) VALUES(c3,'Ford','Escape') RETURNING id INTO v3;
 IF EXISTS(SELECT 1 FROM public.appointments WHERE starts_at<(m+6)::timestamp AT TIME ZONE 'America/Moncton' AND ends_at>m::timestamp AT TIME ZONE 'America/Moncton' AND status IN ('scheduled','confirmed','in_progress','completed')) THEN RAISE EXCEPTION 'Fictional test date range contains existing reservations'; END IF;

 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,30) WHERE available_date=m AND opens='08:30' AND closes='17:00') THEN RAISE EXCEPTION 'Expected initially open date'; END IF;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Fictional first job',(m+time '11:00') AT TIME ZONE 'America/Moncton',(m+time '14:00') AT TIME ZONE 'America/Moncton') RETURNING id INTO a;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,30)) THEN RAISE EXCEPTION 'First scheduled job did not close entire public date'; END IF;
 -- More vehicles can be reserved normally without an overlap on the same date.
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c2,v2,'Fictional adjacent job',(m+time '14:00') AT TIME ZONE 'America/Moncton',(m+time '15:00') AT TIME ZONE 'America/Moncton') RETURNING id INTO b;

 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_approved) VALUES(c3,v3,'Forged approval flag',(m+time '12:00') AT TIME ZONE 'America/Moncton',(m+time '13:00') AT TIME ZONE 'America/Moncton',true);
   RAISE EXCEPTION 'Direct approval flag bypassed overlap warning';
 EXCEPTION WHEN exclusion_violation THEN IF SQLERRM NOT LIKE 'This appointment overlaps another%' THEN RAISE; END IF; END;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_requested) VALUES(c3,v3,'Null approval attempt',(m+time '12:00') AT TIME ZONE 'America/Moncton',(m+time '13:00') AT TIME ZONE 'America/Moncton',NULL);
   RAISE EXCEPTION 'Null approval bypassed overlap warning';
 EXCEPTION WHEN exclusion_violation THEN IF SQLERRM NOT LIKE 'This appointment overlaps another%' THEN RAISE; END IF; END;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_requested) VALUES(c3,v3,'Owner-approved overlap',(m+time '12:00') AT TIME ZONE 'America/Moncton',(m+time '13:00') AT TIME ZONE 'America/Moncton',true) RETURNING id INTO x;
 IF NOT EXISTS(SELECT 1 FROM public.appointments WHERE id=x AND manual_overlap_approved AND NOT manual_overlap_requested) THEN RAISE EXCEPTION 'Override was not recorded/consumed'; END IF;

 -- Same-vehicle duplicates remain prohibited even when approval is requested.
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_requested) VALUES(c,v,'Same vehicle duplicate',(m+time '12:00') AT TIME ZONE 'America/Moncton',(m+time '13:00') AT TIME ZONE 'America/Moncton',true);
   RAISE EXCEPTION 'Same vehicle double booked';
 EXCEPTION WHEN exclusion_violation THEN IF SQLERRM NOT LIKE 'This vehicle already has%' THEN RAISE; END IF; END;
 -- An unchanged active booking may be edited. A rescheduled overlap needs new consent.
 UPDATE public.appointments SET notes='Fictional notes',status='confirmed' WHERE id=x;
 IF NOT EXISTS(SELECT 1 FROM public.appointments WHERE id=x AND manual_overlap_approved) THEN RAISE EXCEPTION 'Existing approval lost on ordinary edit'; END IF;
 BEGIN
   UPDATE public.appointments SET starts_at=(m+time '12:15') AT TIME ZONE 'America/Moncton' WHERE id=x;
   RAISE EXCEPTION 'Previous override carried over to reschedule';
 EXCEPTION WHEN exclusion_violation THEN IF SQLERRM NOT LIKE 'This appointment overlaps another%' THEN RAISE; END IF; END;
 UPDATE public.appointments SET starts_at=(m+time '12:15') AT TIME ZONE 'America/Moncton',manual_overlap_requested=true WHERE id=x;
 -- Even after the first job is cancelled, later unapproved jobs cannot overlap
 -- an approved job. The date remains hidden until every reservation is released.
 UPDATE public.appointments SET status='cancelled' WHERE id=a;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Overlap approved-only reservation',(m+time '12:30') AT TIME ZONE 'America/Moncton',(m+time '12:45') AT TIME ZONE 'America/Moncton');
   RAISE EXCEPTION 'Overlap with approved-only reservation accepted without consent';
 EXCEPTION WHEN exclusion_violation THEN IF SQLERRM NOT LIKE 'This appointment overlaps another%' THEN RAISE; END IF; END;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,30)) THEN RAISE EXCEPTION 'Date reopened while other bookings remained'; END IF;
 UPDATE public.appointments SET status='no_show' WHERE id=b;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,30)) THEN RAISE EXCEPTION 'Date reopened while approved overlap remained'; END IF;
 UPDATE public.appointments SET status='cancelled' WHERE id=x;
 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,30)) THEN RAISE EXCEPTION 'Date did not reopen after last active booking was released'; END IF;

 -- Explicit overlap approval never opens a blocked day or allows outside hours.
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_requested) VALUES(c,v,'Blocked day attempt',(m+4+time '09:00') AT TIME ZONE 'America/Moncton',(m+4+time '11:00') AT TIME ZONE 'America/Moncton',true);
   RAISE EXCEPTION 'Blocked day accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'This date is unavailable%' THEN RAISE; END IF; END;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,manual_overlap_requested) VALUES(c,v,'Early attempt',(m+time '08:00') AT TIME ZONE 'America/Moncton',(m+time '11:00') AT TIME ZONE 'America/Moncton',true);
   RAISE EXCEPTION 'Outside hours accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'The reservation is outside%' THEN RAISE; END IF; END;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,status) VALUES(c,v,'Multi-day coating',(m+1+time '10:00') AT TIME ZONE 'America/Moncton',(m+2+time '10:00') AT TIME ZONE 'America/Moncton','confirmed') RETURNING id INTO a;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m+1,2,30)) THEN RAISE EXCEPTION 'Multi-day reservation did not close all covered dates'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m+3,1,30)) THEN RAISE EXCEPTION 'Adjacent date incorrectly closed'; END IF;
 UPDATE public.appointments SET status='completed' WHERE id=a;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m+1,2,30)) THEN RAISE EXCEPTION 'Completed reservation reopened date'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1310000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1310000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.appointments) THEN RAISE EXCEPTION 'Non-admin read private data'; END IF;
 BEGIN
  INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,status,manual_overlap_requested)
  VALUES(gen_random_uuid(),gen_random_uuid(),'Unauthorized override',now(),now()+interval '1 hour','completed',true);
  RAISE EXCEPTION 'Non-admin override accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,31,30);
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_table_privilege('anon','public.appointments','INSERT') OR has_table_privilege('anon','public.appointments','SELECT') THEN RAISE EXCEPTION 'Anonymous raw booking access'; END IF;
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,31,30);
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 12B OWNER CONTROL ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
