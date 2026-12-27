-- Isolated local preview, synthetic dates and test users; all changes rolled back.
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
 ('f1200000-0000-4000-8000-000000000001','authenticated','authenticated','availability-admin@example.invalid',now(),now()),
 ('f1200000-0000-4000-8000-000000000002','authenticated','authenticated','availability-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1200000-0000-4000-8000-000000000001','admin'),
 ('f1200000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 m date:='2096-02-01'; j jsonb; j2 jsonb; rev uuid; rev2 uuid; jobs bigint; leads bigint;
BEGIN
 SELECT count(*) INTO jobs FROM public.appointments;
 SELECT count(*) INTO leads FROM public.leads;
 SELECT jsonb_agg(jsonb_build_object('date',to_char(m+g.i,'YYYY-MM-DD'),'shift',CASE WHEN g.i=0 THEN 'day' WHEN g.i=1 THEN 'night' ELSE 'off' END,'available',g.i<>0,'opens',CASE WHEN g.i=0 THEN NULL ELSE '09:00' END,'closes',CASE WHEN g.i=0 THEN NULL ELSE '15:00' END) ORDER BY g.i) INTO j FROM generate_series(0,28) AS g(i);
 rev:=public.management_save_availability_month(m,j,NULL);
 IF NOT EXISTS(SELECT 1 FROM public.management_availability_months WHERE month=m AND revision=rev AND days=j) THEN RAISE EXCEPTION 'Save and read failed'; END IF;
 BEGIN
  PERFORM public.management_save_availability_month(m,j,NULL);RAISE EXCEPTION 'Missing revision should be rejected';
 EXCEPTION WHEN serialization_failure THEN NULL;END;
 j2:=jsonb_set(j,'{1,closes}','"14:00"');
 rev2:=public.management_save_availability_month(m,j2,rev);
 IF rev2=rev OR NOT EXISTS(SELECT 1 FROM public.management_availability_months WHERE month=m AND revision=rev2 AND days=j2) THEN RAISE EXCEPTION 'Revision update failed';END IF;
 BEGIN
  PERFORM public.management_save_availability_month(m,j,rev);RAISE EXCEPTION 'Stale revision should be rejected';
 EXCEPTION WHEN serialization_failure THEN NULL;END;
 BEGIN
  PERFORM public.management_save_availability_month(m,j-28,rev2);RAISE EXCEPTION 'Missing date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM public.management_save_availability_month(m,jsonb_set(j,'{1,date}','"2096-02-01"'),rev2);RAISE EXCEPTION 'Duplicate date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM public.management_save_availability_month(m,jsonb_set(j,'{1,date}','"2096-03-01"'),rev2);RAISE EXCEPTION 'Outside date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM public.management_save_availability_month(m,jsonb_set(j,'{1,opens}','"25:00"'),rev2);RAISE EXCEPTION 'Invalid hour accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  PERFORM public.management_save_availability_month(m,jsonb_set(j,'{0,opens}','"09:00"'),rev2);RAISE EXCEPTION 'Blocked hours accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;END;
 BEGIN
  UPDATE public.management_availability_months SET days=j WHERE month=m;RAISE EXCEPTION 'Direct update accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;END;
 IF NOT EXISTS(SELECT 1 FROM public.management_availability_months WHERE month=m AND revision=rev2 AND days=j2) THEN RAISE EXCEPTION 'Invalid changes modified saved schedule';END IF;
 IF (SELECT count(*) FROM public.appointments)<>jobs OR (SELECT count(*) FROM public.leads)<>leads THEN RAISE EXCEPTION 'Appointments or enquiries changed';END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1200000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM public.management_availability_months) THEN RAISE EXCEPTION 'Non-admin could read schedule'; END IF;
  BEGIN
   PERFORM public.management_save_availability_month('2096-02-01','[]'::jsonb,NULL);
   RAISE EXCEPTION 'Non-admin could save schedule';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_function_privilege('anon','public.management_save_availability_month(date,jsonb,uuid)','EXECUTE')
 OR has_table_privilege('anon','public.management_availability_months','SELECT') THEN RAISE EXCEPTION 'Anonymous roster access';END IF;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 11 AVAILABILITY ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
