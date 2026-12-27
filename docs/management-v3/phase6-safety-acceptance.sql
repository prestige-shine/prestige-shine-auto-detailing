-- Synthetic local preview only; test records rolled back.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads)
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name <> 'John Test')
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to run outside expected fictional local database';
  END IF;
END $$;
INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f6000000-0000-4000-8000-000000000001','authenticated','authenticated','safety-admin@example.invalid',now(),now()),
 ('f6000000-0000-4000-8000-000000000002','authenticated','authenticated','safety-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f6000000-0000-4000-8000-000000000001','admin'),
 ('f6000000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f6000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f6000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 c uuid := 'f6100000-0000-4000-8000-000000000001';
 d uuid := 'f6100000-0000-4000-8000-000000000002';
 payment uuid := gen_random_uuid();
 inv uuid; draft uuid; quote uuid; voided uuid; today date := (now() AT TIME ZONE 'America/Moncton')::date;
 items jsonb := '[{"description":"Fictional detail","quantity":1,"unit_cents":100000}]';
BEGIN
 INSERT INTO public.customers(id,display_name,email,phone) VALUES
 (c,'Safety Fictional','safe@example.invalid','+1 (506) 555-8765'),
 (d,'Safety Fictional','other@example.invalid','5065550000');
 UPDATE public.customers SET archived_at=now() WHERE id=d;
 IF (SELECT count(*) FROM public.management_customer_matches('  SAFETY  fictional ',NULL,NULL,NULL)) <> 1 OR
    (SELECT count(*) FROM public.management_customer_matches('different',' SAFE@example.invalid ',NULL,NULL)) <> 1 OR
    (SELECT count(*) FROM public.management_customer_matches('different',NULL,'506-555-8765',NULL)) <> 1 OR
    (SELECT count(*) FROM public.management_customer_matches('Safety Fictional','safe@example.invalid','5065558765',c)) <> 0 OR
    (SELECT count(*) FROM public.management_customer_matches('',NULL,'12',NULL)) <> 0 OR
    NOT EXISTS (SELECT 1 FROM public.management_customer_matches('Safety Fictional','safe@example.invalid','5065558765',NULL)
      WHERE id=c AND name_match AND email_match AND phone_match) THEN
    RAISE EXCEPTION 'Duplicate matching failed';
 END IF;
 inv:=public.management_save_document(NULL,'invoice',c,NULL,items,0,0,NULL,NULL);
 draft:=public.management_save_document(NULL,'invoice',c,NULL,items,0,0,NULL,NULL);
 voided:=public.management_save_document(NULL,'invoice',c,NULL,items,0,0,NULL,NULL);
 quote:=public.management_save_document(NULL,'quote',c,NULL,items,0,0,NULL,NULL);
 PERFORM public.management_transition_document(inv,'issued');
 PERFORM public.management_transition_document(voided,'void');
 PERFORM public.management_transition_document(quote,'issued');
 IF (SELECT count(*) FROM public.management_payment_summary(ARRAY[inv,draft,voided,quote]))<>1 OR
 NOT EXISTS(SELECT 1 FROM public.management_payment_summary(ARRAY[inv]) WHERE paid_cents=0 AND balance_cents=100000)
 THEN RAISE EXCEPTION 'Unpaid or scope failed'; END IF;
 PERFORM public.management_record_payment(payment,inv,40000,'cash',today,NULL);
 IF NOT EXISTS(SELECT 1 FROM public.management_payment_summary(ARRAY[inv]) WHERE paid_cents=40000 AND balance_cents=60000)
 THEN RAISE EXCEPTION 'Partial payment failed'; END IF;
 PERFORM public.management_record_payment(gen_random_uuid(),inv,60000,'e_transfer',today,NULL);
 IF NOT EXISTS(SELECT 1 FROM public.management_payment_summary(ARRAY[inv]) WHERE paid_cents=100000 AND balance_cents=0)
 THEN RAISE EXCEPTION 'Paid invoice failed'; END IF;
 PERFORM public.management_reverse_payment(payment,'Fictional correction');
 IF NOT EXISTS(SELECT 1 FROM public.management_payment_summary(ARRAY[inv]) WHERE paid_cents=60000 AND balance_cents=40000)
 THEN RAISE EXCEPTION 'Reversed payment failed'; END IF;
 BEGIN
   PERFORM public.management_payment_summary(array_fill(inv,ARRAY[26])); RAISE EXCEPTION 'Request limit failed';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f6000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f6000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 BEGIN PERFORM public.management_customer_matches('Safety Fictional',NULL,NULL,NULL); RAISE EXCEPTION 'Non-admin customer access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_payment_summary(ARRAY[]::uuid[]); RAISE EXCEPTION 'Non-admin payment access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_customer_matches('Safety Fictional',NULL,NULL,NULL); RAISE EXCEPTION 'Anonymous customer access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_payment_summary(ARRAY[]::uuid[]); RAISE EXCEPTION 'Anonymous payment access'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'PHASE 6 SAFETY ACCEPTANCE CHECKS PASSED — synthetic records rolled back.'
