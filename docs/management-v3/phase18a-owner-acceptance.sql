-- Phase 18A: owner-only management authorization, local synthetic preview only.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads WHERE (
      (id='f1000000-0000-4000-8000-000000000010' AND email='preview-intake@example.invalid')
      OR (full_name='Website Preview' AND email='website-preview@example.invalid' AND source='local-test')
      OR (full_name IN ('Facebook Preview','Phone Preview') AND source IN ('facebook-manual-local-test','phone-manual-local-test') AND (email='' OR email LIKE '%@example.invalid'))
    ) IS NOT TRUE)
    OR EXISTS(SELECT 1 FROM public.customers WHERE lower(btrim(display_name)) NOT IN ('john test','taylor preview','website preview','facebook preview','phone preview','fleet preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE lower(btrim(bill_to_name)) NOT IN ('john test','taylor preview','website preview','facebook preview','phone preview','fleet preview')) THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;




INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f1800000-0000-4000-8000-000000000002','authenticated','authenticated','website-admin@example.invalid',now(),now()),
 ('f1800000-0000-4000-8000-000000000003','authenticated','authenticated','ordinary-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1800000-0000-4000-8000-000000000002','admin'),
 ('f1800000-0000-4000-8000-000000000003','user');
SELECT set_config('request.jwt.claim.sub',(SELECT user_id::text FROM public.management_owner_access),true);
SELECT set_config('request.jwt.claims',jsonb_build_object('sub',(SELECT user_id::text FROM public.management_owner_access),'role','authenticated')::text,true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE c uuid:=gen_random_uuid(); i uuid; x uuid;
BEGIN
 IF public.management_has_access() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Owner denied'; END IF;
 INSERT INTO public.customers(id,display_name) VALUES(c,'John Test');
 i:=public.management_save_document(NULL,'invoice',c,NULL,'[{"description":"Owner acceptance invoice","quantity":1,"unit_cents":20000}]',0,0,NULL,NULL);
 PERFORM public.management_transition_document(i,'issued');
 PERFORM public.management_record_payment(gen_random_uuid(),i,5000,'cash',(now() AT TIME ZONE 'America/Moncton')::date,NULL);
 PERFORM public.management_finance_report(extract(year FROM now() AT TIME ZONE 'America/Moncton')::int);
 PERFORM public.management_save_staff(gen_random_uuid(),'Owner acceptance helper',true,NULL);
 x:=public.management_create_manual_enquiry(gen_random_uuid(),'{"source":"facebook-manual-local-test","name":"Facebook Preview","email":"","phone":"","year":"","make":"","model":"","color":"","service":"Owner acceptance","date":"","time":"","notes":"Private manual test"}');
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=x) THEN RAISE EXCEPTION 'Owner cannot see manual lead'; END IF;
 BEGIN INSERT INTO public.management_owner_access(user_id,singleton) VALUES(auth.uid(),false); RAISE EXCEPTION 'Owner can change owner mapping'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1800000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1800000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$
DECLARE t text; n bigint; statement text;
BEGIN
 IF public.has_role(auth.uid(),'admin') IS DISTINCT FROM true OR public.management_has_access() IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'Website admin role or owner isolation incorrect';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE source='local-test') THEN RAISE EXCEPTION 'Existing website lead access broken'; END IF;
 IF EXISTS(SELECT 1 FROM public.leads WHERE source IN ('facebook-manual-local-test','phone-manual-local-test')) THEN RAISE EXCEPTION 'Private manual lead leaked'; END IF;
 FOREACH t IN ARRAY ARRAY['customers','vehicles','lead_customer_links','appointments','management_audit_events','management_documents','management_payments','management_expenses','management_availability_months','management_staff','management_labour_assignments','management_labour_payments'] LOOP
    EXECUTE format('SELECT count(*) FROM public.%I',t) INTO n;
    IF n<>0 THEN RAISE EXCEPTION 'Website admin saw private table %',t; END IF;
 END LOOP;
 BEGIN INSERT INTO public.customers(display_name) VALUES('Blocked admin'); RAISE EXCEPTION 'Nonowner customer write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM 1 FROM public.management_owner_access; RAISE EXCEPTION 'Owner table leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   INSERT INTO public.leads(full_name,email,phone,source) VALUES('Blocked admin','','','facebook-manual-local-test');
   RAISE EXCEPTION 'Nonowner manual source accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 FOREACH statement IN ARRAY ARRAY[
   'SELECT public.management_overview()',
   'SELECT public.management_customer_matches(NULL,NULL,NULL,NULL)',
   'SELECT public.management_payment_summary(ARRAY[]::uuid[])',
   'SELECT public.management_save_document(NULL,''invoice'',gen_random_uuid(),NULL,''[]'',0,0,NULL,NULL)',
   'SELECT public.management_transition_document(gen_random_uuid(),''issued'')',
   'SELECT public.management_convert_quote(gen_random_uuid())',
   'SELECT public.management_record_payment(gen_random_uuid(),gen_random_uuid(),1,''cash'',current_date,NULL)',
   'SELECT public.management_reverse_payment(gen_random_uuid(),''Test'')',
   'SELECT public.management_record_expense(gen_random_uuid(),current_date,''supplies'',''Test'',''Test'',100,NULL,''cash'',NULL,NULL)',
   'SELECT public.management_void_expense(gen_random_uuid(),''Test'')',
   'SELECT public.management_expense_month(current_date)',
   'SELECT public.management_intake_enquiry(gen_random_uuid(),NULL,NULL,false,false,NULL)',
   'SELECT public.management_save_availability_month(current_date,''[]'',NULL)',
   'SELECT public.management_create_manual_enquiry(gen_random_uuid(),''{}'')',
   'SELECT public.management_save_staff(gen_random_uuid(),''Test'',true,NULL)',
   'SELECT public.management_assign_labour(gen_random_uuid(),gen_random_uuid(),current_date,NULL,''Test'',100)',
   'SELECT public.management_pay_labour(gen_random_uuid(),gen_random_uuid(),current_date,100,''cash'',NULL)',
   'SELECT public.management_void_labour(gen_random_uuid(),''Test'')',
   'SELECT public.management_labour_jobs(current_date)',
   'SELECT public.management_labour_month(current_date)',
   'SELECT public.management_finance_report(extract(year FROM now())::int)'
 ] LOOP
    BEGIN EXECUTE statement; RAISE EXCEPTION 'Nonowner RPC allowed: %',statement;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 END LOOP;
 -- Public availability intentionally provides only dates/windows, never private records.
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,1,30);
END $$;
SELECT set_config('request.jwt.claim.sub','f1800000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims','{"sub":"f1800000-0000-4000-8000-000000000003","role":"authenticated"}',true);
DO $$ BEGIN
 IF public.management_has_access() IS DISTINCT FROM false THEN RAISE EXCEPTION 'Ordinary user allowed'; END IF;
 IF EXISTS(SELECT 1 FROM public.customers) THEN RAISE EXCEPTION 'Ordinary user read'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_has_access(); RAISE EXCEPTION 'Anonymous owner check callable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM * FROM public.management_public_booking_windows((now() AT TIME ZONE 'America/Moncton')::date,1,30);
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 18A OWNER ACCESS ACCEPTANCE CHECKS PASSED - all test records rolled back.
