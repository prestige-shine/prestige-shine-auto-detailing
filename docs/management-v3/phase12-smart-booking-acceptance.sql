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
 ('f1300000-0000-4000-8000-000000000001','authenticated','authenticated','booking-admin@example.invalid',now(),now()),
 ('f1300000-0000-4000-8000-000000000002','authenticated','authenticated','booking-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1300000-0000-4000-8000-000000000001','admin'),
 ('f1300000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1300000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1300000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE m date:=(date_trunc('month',now() AT TIME ZONE 'America/Moncton')+interval '2 months')::date;
  n integer; j jsonb; rev uuid; c uuid; v uuid; a uuid; b uuid; start_t timestamptz; end_t timestamptz;
BEGIN
 SELECT revision INTO rev FROM public.management_availability_months WHERE month=m;
 n:=(m+interval '1 month')::date-m;
 SELECT jsonb_agg(jsonb_build_object('date',to_char(m+g.i,'YYYY-MM-DD'),'shift',CASE WHEN g.i=1 THEN 'day' ELSE 'off' END,'available',g.i<>1,'opens',CASE WHEN g.i=1 THEN NULL ELSE '08:30' END,'closes',CASE WHEN g.i=1 THEN NULL ELSE '17:00' END) ORDER BY g.i) INTO j FROM generate_series(0,n-1) AS g(i);
 PERFORM public.management_save_availability_month(m,j,rev);
 INSERT INTO public.customers(display_name) VALUES('Smart Booking Fictional') RETURNING id INTO c;
 INSERT INTO public.vehicles(customer_id,make,model) VALUES(c,'Toyota','Corolla') RETURNING id INTO v;
 -- Guard against modifying/depending on existing reservations in this synthetic range.
 IF EXISTS(SELECT 1 FROM public.appointments WHERE starts_at<(m+5+time '17:00') AT TIME ZONE 'America/Moncton' AND ends_at>(m+time '08:30') AT TIME ZONE 'America/Moncton' AND status IN ('scheduled','confirmed','in_progress','completed')) THEN RAISE EXCEPTION 'Fictional date range already has a reservation; choose a different acceptance month'; END IF;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Blocked test',(m+1+time '09:00') AT TIME ZONE 'America/Moncton',(m+1+time '12:00') AT TIME ZONE 'America/Moncton');
   RAISE EXCEPTION 'Blocked date accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'This date is unavailable%' THEN RAISE; END IF; END;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Early test',(m+time '08:00') AT TIME ZONE 'America/Moncton',(m+time '12:00') AT TIME ZONE 'America/Moncton');
   RAISE EXCEPTION 'Out-of-hours reservation accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'The reservation is outside%' THEN RAISE; END IF; END;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Blocked middle day test',(m+time '09:00') AT TIME ZONE 'America/Moncton',(m+2+time '12:00') AT TIME ZONE 'America/Moncton');
   RAISE EXCEPTION 'Multi-day reservation spanning a blocked date accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'This date is unavailable%' THEN RAISE; END IF; END;
 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,3,60) WHERE available_date=m AND opens='08:30' AND closes='17:00') OR
   EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,3,60) WHERE available_date=m+1) THEN RAISE EXCEPTION 'Initial public windows invalid'; END IF;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Fictional 3 hour job',(m+time '11:00') AT TIME ZONE 'America/Moncton',(m+time '14:00') AT TIME ZONE 'America/Moncton') RETURNING id INTO a;
 IF (SELECT count(*) FROM public.management_public_booking_windows(m,1,60))<>2 OR NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,60) WHERE opens='08:30' AND closes='11:00') OR NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,60) WHERE opens='14:00' AND closes='17:00') THEN RAISE EXCEPTION 'Booked window not subtracted'; END IF;
 IF (SELECT count(*) FROM public.management_public_booking_windows(m,1,181))<>0 THEN RAISE EXCEPTION 'Long duration incorrectly fits'; END IF;
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Overlap test',(m+time '13:00') AT TIME ZONE 'America/Moncton',(m+time '15:00') AT TIME ZONE 'America/Moncton');
   RAISE EXCEPTION 'Overlapping reservation accepted';
 EXCEPTION WHEN exclusion_violation THEN NULL; END;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Adjacent job',(m+time '14:00') AT TIME ZONE 'America/Moncton',(m+time '15:00') AT TIME ZONE 'America/Moncton') RETURNING id INTO b;
 UPDATE public.appointments SET status='cancelled' WHERE id=b;
 UPDATE public.appointments SET status='cancelled' WHERE id=a;
 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,60) WHERE opens='08:30' AND closes='17:00') THEN RAISE EXCEPTION 'Cancellation did not release time'; END IF;
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Sub-minute boundary test',(m+time '11:00:30') AT TIME ZONE 'America/Moncton',(m+time '14:00:30') AT TIME ZONE 'America/Moncton') RETURNING id INTO a;
 IF NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,60) WHERE opens='08:30' AND closes='11:00') OR NOT EXISTS(SELECT 1 FROM public.management_public_booking_windows(m,1,60) WHERE opens='14:01' AND closes='17:00') THEN RAISE EXCEPTION 'Free windows must round inward'; END IF;
 UPDATE public.appointments SET status='cancelled' WHERE id=a;
 -- Multi-day job reserves overnight, and fits open start/end on both available days.
 INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Fictional multi-day coating',(m+2+time '09:00') AT TIME ZONE 'America/Moncton',(m+3+time '12:00') AT TIME ZONE 'America/Moncton') RETURNING id INTO a;
 IF EXISTS(SELECT 1 FROM public.management_public_booking_windows(m+2,2,60) WHERE available_date=m+2) THEN RAISE EXCEPTION 'Multi-day reservation not excluded'; END IF;
 -- A newly imported schedule does not delete nor move existing jobs; unchanged active status edits permitted.
 SELECT revision INTO rev FROM public.management_availability_months WHERE month=m;
 j:=jsonb_set(jsonb_set(jsonb_set(j,'{2,available}','false'),'{2,opens}','null'),'{2,closes}','null');
 PERFORM public.management_save_availability_month(m,j,rev);
 UPDATE public.appointments SET status='confirmed' WHERE id=a;
 UPDATE public.appointments SET status='cancelled' WHERE id=a;
 -- Far future unimported month must fail closed.
 BEGIN
   INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at) VALUES(c,v,'Missing month','2099-12-10 13:00+00','2099-12-10 15:00+00');
   RAISE EXCEPTION 'Unimported date accepted';
 EXCEPTION WHEN check_violation THEN IF SQLERRM NOT LIKE 'No availability saved%' THEN RAISE; END IF; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1300000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1300000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.management_availability_months) OR EXISTS(SELECT 1 FROM public.appointments) THEN RAISE EXCEPTION 'Non-admin read private data';END IF;
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,31,60);
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_table_privilege('anon','public.management_availability_months','SELECT') OR has_table_privilege('anon','public.appointments','SELECT') THEN RAISE EXCEPTION 'Anonymous raw private table access';END IF;
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,31,60);
 BEGIN
  PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,32,60);
  RAISE EXCEPTION 'Overlarge public query accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 12 SMART BOOKING ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
