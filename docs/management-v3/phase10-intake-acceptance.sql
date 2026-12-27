-- All acceptance test records are rolled back.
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
 ('f1100000-0000-4000-8000-000000000001','authenticated','authenticated','intake-admin@example.invalid',now(),now()),
 ('f1100000-0000-4000-8000-000000000002','authenticated','authenticated','intake-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1100000-0000-4000-8000-000000000001','admin'),
 ('f1100000-0000-4000-8000-000000000002','user');
INSERT INTO public.leads(id,full_name,email,phone,vehicle_make,vehicle_model,vehicle_year,vehicle_color,status) VALUES
 ('f1100000-0000-4000-8000-000000000011','Intake Fictional','intake@example.invalid','5065550123','Toyota','RAV4','2025','White','new'),
 ('f1100000-0000-4000-8000-000000000012','Intake Fictional','intake@example.invalid','5065550123','Toyota','RAV4','2025','White','new'),
 ('f1100000-0000-4000-8000-000000000013','Different Fictional','different@example.invalid','5065550124',NULL,NULL,NULL,NULL,'new'),
 ('f1100000-0000-4000-8000-000000000014','Archived Fictional','archive@example.invalid','5065550125',NULL,NULL,NULL,NULL,'archived');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1100000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 l1 uuid:='f1100000-0000-4000-8000-000000000011';
 l2 uuid:='f1100000-0000-4000-8000-000000000012';
 l3 uuid:='f1100000-0000-4000-8000-000000000013';
 l4 uuid:='f1100000-0000-4000-8000-000000000014';
 c uuid; v uuid; other uuid; ov uuid; ccount bigint; jcount bigint; dcount bigint;
BEGIN
 SELECT count(*) INTO ccount FROM public.customers;
 SELECT count(*) INTO jcount FROM public.appointments;
 SELECT count(*) INTO dcount FROM public.management_documents;
 c:=public.management_intake_enquiry(l1,NULL,NULL,true,false,'individual');
 SELECT vehicle_id INTO v FROM public.lead_customer_links WHERE lead_id=l1 AND customer_id=c;
 IF v IS NULL OR NOT EXISTS(SELECT 1 FROM public.customers WHERE id=c AND display_name='Intake Fictional' AND email='intake@example.invalid')
 OR NOT EXISTS(SELECT 1 FROM public.vehicles WHERE id=v AND customer_id=c AND make='Toyota' AND model_year=2025)
 OR (SELECT status FROM public.leads WHERE id=l1)<>'new'
 OR (SELECT count(*) FROM public.appointments)<>jcount OR (SELECT count(*) FROM public.management_documents)<>dcount THEN
   RAISE EXCEPTION 'Intake did not preserve request and create expected records';
 END IF;
 BEGIN
   PERFORM public.management_intake_enquiry(l1,NULL,NULL,true,true,'individual');
   RAISE EXCEPTION 'Repeat intake was not rejected';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
   PERFORM public.management_intake_enquiry(l2,NULL,NULL,true,false,'individual');
   RAISE EXCEPTION 'Duplicate was not rejected';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 IF (SELECT count(*) FROM public.customers)<>ccount+1 THEN RAISE EXCEPTION 'Duplicate created customer'; END IF;
 IF public.management_intake_enquiry(l2,c,v,false,false,'individual')<>c THEN RAISE EXCEPTION 'Incorrect customer returned'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lead_customer_links WHERE lead_id=l2 AND customer_id=c AND vehicle_id=v) THEN
   RAISE EXCEPTION 'Existing customer link failed';
 END IF;
 BEGIN
   PERFORM public.management_intake_enquiry(l3,NULL,NULL,true,false,'individual');
   RAISE EXCEPTION 'Incomplete vehicle was accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF EXISTS(SELECT 1 FROM public.customers WHERE display_name='Different Fictional') THEN RAISE EXCEPTION 'Partial intake was not rolled back'; END IF;
 INSERT INTO public.customers(display_name) VALUES('Other Fictional') RETURNING id INTO other;
 INSERT INTO public.vehicles(customer_id,make,model) VALUES(other,'Ford','Escape') RETURNING id INTO ov;
 BEGIN
   PERFORM public.management_intake_enquiry(l3,c,ov,false,false,'individual');
   RAISE EXCEPTION 'Cross customer vehicle accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_intake_enquiry(l4,NULL,NULL,false,false,'individual');
   RAISE EXCEPTION 'Archived lead accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1100000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1100000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN
    PERFORM public.management_intake_enquiry('f1100000-0000-4000-8000-000000000013',NULL,NULL,false,false,'individual');
    RAISE EXCEPTION 'Non-admin intake was allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  IF has_function_privilege('anon','public.management_intake_enquiry(uuid,uuid,uuid,boolean,boolean,text)','EXECUTE') THEN
    RAISE EXCEPTION 'Anonymous execute permission';
  END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 10 INTAKE ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
