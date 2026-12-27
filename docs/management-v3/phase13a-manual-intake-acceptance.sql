-- Synthetic local acceptance; all fixtures roll back.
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
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview')) THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;



INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f1400000-0000-4000-8000-000000000001','authenticated','authenticated','intake-admin@example.invalid',now(),now()),
 ('f1400000-0000-4000-8000-000000000002','authenticated','authenticated','intake-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1400000-0000-4000-8000-000000000001','admin'),
 ('f1400000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE rid uuid:=gen_random_uuid(); rid2 uuid:=gen_random_uuid(); c uuid; c_count bigint; a_count bigint; d_count bigint;
  payload jsonb:='{"source":"facebook-manual-local-test","name":"Facebook Preview","email":"","phone":"","year":"2025","make":"Toyota","model":"Corolla","color":"White","service":"Full detail","date":"2028-02-04","time":"08:30","notes":"Discussed $200 starting price"}';
BEGIN
 SELECT count(*) INTO c_count FROM public.customers;
 SELECT count(*) INTO a_count FROM public.appointments;
 SELECT count(*) INTO d_count FROM public.management_documents;
 IF public.management_create_manual_enquiry(rid,payload)<>rid THEN RAISE EXCEPTION 'Incorrect saved id'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=rid AND source='facebook-manual-local-test' AND status='new'
   AND email='' AND phone='' AND vehicle_model='Corolla' AND preferred_date='2028-02-04' AND preferred_time='08:30'
   AND condition_notes='Discussed $200 starting price') THEN RAISE EXCEPTION 'Saved details incorrect'; END IF;
 IF public.management_create_manual_enquiry(rid,payload)<>rid THEN RAISE EXCEPTION 'Idempotent save failed'; END IF;
 IF (SELECT count(*) FROM public.leads WHERE id=rid)<>1 THEN RAISE EXCEPTION 'Retried request duplicated'; END IF;
 BEGIN
  PERFORM public.management_create_manual_enquiry(rid,jsonb_set(payload,'{service}','"Other detail"'));
  RAISE EXCEPTION 'Changed request identity accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  PERFORM public.management_create_manual_enquiry(rid2,jsonb_set(payload,'{email}','"real-address@example.com"'));
  RAISE EXCEPTION 'Non-fictional email accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
  PERFORM public.management_create_manual_enquiry(rid2,jsonb_set(payload,'{date}','"tomorrow"'));
  RAISE EXCEPTION 'Relative date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF (SELECT count(*) FROM public.customers)<>c_count OR (SELECT count(*) FROM public.appointments)<>a_count OR
    (SELECT count(*) FROM public.management_documents)<>d_count THEN RAISE EXCEPTION 'Manual enquiry created business records automatically'; END IF;
 -- Existing Phase 10 linking supports unknown phone and email without inventing them.
 IF EXISTS(SELECT 1 FROM public.customers WHERE display_name='Facebook Preview' AND archived_at IS NULL) THEN
   c:=(SELECT id FROM public.customers WHERE display_name='Facebook Preview' AND archived_at IS NULL LIMIT 1);
   PERFORM public.management_intake_enquiry(rid,c,NULL,false,false,'individual');
 ELSE
   c:=public.management_intake_enquiry(rid,NULL,NULL,true,false,'individual');
   IF NOT EXISTS(SELECT 1 FROM public.customers WHERE id=c AND email IS NULL AND phone IS NULL) THEN RAISE EXCEPTION 'Missing contact information not preserved'; END IF;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.lead_customer_links WHERE lead_id=rid AND customer_id=c) OR (SELECT count(*) FROM public.appointments)<>a_count THEN RAISE EXCEPTION 'Linking did not preserve enquiry-only workflow'; END IF;
 PERFORM public.management_create_manual_enquiry(rid2,jsonb_set(jsonb_set(payload,'{source}','"phone-manual-local-test"'),'{name}','"Phone Preview"'));
 IF NOT EXISTS(SELECT 1 FROM public.leads WHERE id=rid2 AND source='phone-manual-local-test') THEN RAISE EXCEPTION 'Phone intake missing'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','f1400000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 BEGIN
  PERFORM public.management_create_manual_enquiry(gen_random_uuid(),'{}');
  RAISE EXCEPTION 'Non-admin invoked intake';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  INSERT INTO public.leads(full_name,email,phone,source) VALUES('Facebook Preview','','','facebook-manual-local-test');
  RAISE EXCEPTION 'Public insert could spoof manual source';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 IF has_function_privilege('anon','public.management_create_manual_enquiry(uuid,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Anonymous RPC access'; END IF;
 BEGIN
  INSERT INTO public.leads(full_name,email,phone,source) VALUES('Facebook Preview','','','facebook-manual-local-test');
  RAISE EXCEPTION 'Anonymous insert spoofed manual source';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Normal website lead path still works, but admin only can read it.
 INSERT INTO public.leads(full_name,email,phone,source) VALUES('Phase13 Website Synthetic','preview@example.invalid','5065550197','local-test');
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 13A MANUAL ENQUIRY ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
