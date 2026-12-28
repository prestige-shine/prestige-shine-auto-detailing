-- Phase 15: multi-vehicle commercial billing, local synthetic preview only.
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
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview','Fleet Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview','Fleet Preview')) THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;


INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f1600000-0000-4000-8000-000000000001','authenticated','authenticated','fleet-admin@example.invalid',now(),now()),
 ('f1600000-0000-4000-8000-000000000002','authenticated','authenticated','fleet-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1600000-0000-4000-8000-000000000001','admin'),
 ('f1600000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1600000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1600000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 c uuid:=gen_random_uuid(); other uuid:=gen_random_uuid();
 v1 uuid:=gen_random_uuid(); v2 uuid:=gen_random_uuid(); foreign_v uuid:=gen_random_uuid();
 q uuid; i uuid; legacy uuid; lines jsonb; saved jsonb; base jsonb;
 d public.management_documents%ROWTYPE;
 today date:=(now() AT TIME ZONE 'America/Moncton')::date;
BEGIN
 INSERT INTO public.customers(id,display_name,contact_type) VALUES(c,'Fleet Preview','commercial'),(other,'John Test','individual');
 INSERT INTO public.vehicles(id,customer_id,make,model,model_year,color) VALUES
  (v1,c,'Test','Tractor A',2025,'Green'),(v2,c,'Test','Tractor B',2026,'Blue'),(foreign_v,other,'Test','Other',2024,NULL);
 base:='[{"description":"Legacy service","quantity":1,"unit_cents":20000}]';
 legacy:=public.management_save_document(NULL,'invoice',c,v1,base,0,0,NULL,NULL);
 PERFORM public.management_transition_document(legacy,'issued');
 IF NOT EXISTS(SELECT 1 FROM public.management_documents WHERE id=legacy AND items=base AND total_cents=20000 AND vehicle_id=v1 AND cardinality(line_vehicle_ids)=0) THEN RAISE EXCEPTION 'Legacy billing changed'; END IF;
 lines:=jsonb_build_array(
  jsonb_build_object('description','Tractor detailing - unit 101','quantity',1,'unit_cents',60000,'vehicle_id',v1,'vehicle_label','Fake client label'),
  jsonb_build_object('description','Tractor detailing - unit 102','quantity',1,'unit_cents',60000,'vehicle_id',v2),
  jsonb_build_object('description','General fee','quantity',1,'unit_cents',5000));
 q:=public.management_save_document(NULL,'quote',c,NULL,lines,5000,0,'PO TEST-001',NULL);
 SELECT * INTO d FROM public.management_documents WHERE id=q;
 saved:=d.items;
 IF d.subtotal_cents<>125000 OR d.total_cents<>120000 OR d.tax_cents<>0
    OR d.line_vehicle_ids IS DISTINCT FROM ARRAY[v1,v2]
    OR d.items->0->>'vehicle_label'<>'2025 Test Tractor A · Green'
    OR d.items->1->>'vehicle_label'<>'2026 Test Tractor B · Blue' THEN RAISE EXCEPTION 'Fleet calculation / snapshot failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.management_documents WHERE customer_id=c AND id=q AND (vehicle_id=v2 OR line_vehicle_ids @> ARRAY[v2])) THEN RAISE EXCEPTION 'Vehicle history missing fleet quote'; END IF;
 BEGIN
   PERFORM public.management_save_document(q,'quote',c,NULL,jsonb_set(lines,'{1,vehicle_id}',to_jsonb(foreign_v)),0,0,NULL,NULL);
   RAISE EXCEPTION 'Foreign vehicle accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_save_document(q,'quote',c,v1,lines,0,0,NULL,NULL);
   RAISE EXCEPTION 'Mixed vehicle assignment accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_save_document(q,'quote',c,NULL,jsonb_set(lines,'{1,vehicle_id}','null'),0,0,NULL,NULL);
   RAISE EXCEPTION 'Null vehicle accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_transition_document(q,'issued');
 PERFORM public.management_transition_document(q,'accepted');
 UPDATE public.vehicles SET model='Renamed tractor',archived_at=now() WHERE id=v2;
 i:=public.management_convert_quote(q);
 IF NOT EXISTS(SELECT 1 FROM public.management_documents WHERE id=i AND items=saved AND total_cents=120000 AND line_vehicle_ids=ARRAY[v1,v2] AND source_quote_id=q) THEN RAISE EXCEPTION 'Converted snapshot lost'; END IF;
 PERFORM public.management_save_document(i,'invoice',c,NULL,saved,5000,0,'Fictional revised terms',today+5);
 BEGIN
   PERFORM public.management_save_document(i,'invoice',c,NULL,jsonb_set(saved,'{1,vehicle_label}','"Tampered"'),5000,0,NULL,NULL);
   RAISE EXCEPTION 'Converted line overwritten';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_save_document(NULL,'invoice',c,NULL,lines,0,0,NULL,NULL);
   RAISE EXCEPTION 'Archived line vehicle accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_transition_document(i,'issued');
 PERFORM public.management_record_payment(gen_random_uuid(),i,60000,'cheque',today,'Fictional partial payment');
 IF NOT EXISTS(SELECT 1 FROM public.management_payment_summary(ARRAY[i]) WHERE invoice_id=i AND paid_cents=60000 AND balance_cents=60000) THEN RAISE EXCEPTION 'Fleet balance incorrect'; END IF;
 BEGIN
   UPDATE public.management_documents SET line_vehicle_ids=ARRAY[foreign_v] WHERE id=i;
   RAISE EXCEPTION 'Direct fleet write accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1600000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1600000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.management_documents) THEN RAISE EXCEPTION 'Billing leaked'; END IF;
 BEGIN PERFORM public.management_save_document(NULL,'invoice',gen_random_uuid(),NULL,'[]',0,0,NULL,NULL);
 RAISE EXCEPTION 'Unauthorized billing save'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_save_document(NULL,'invoice',gen_random_uuid(),NULL,'[]',0,0,NULL,NULL);
 RAISE EXCEPTION 'Anonymous billing save'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 15 COMMERCIAL BILLING ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
