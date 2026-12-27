-- Run on isolated synthetic DB; all fixture records rolled back.
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads)
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name <> 'John Test')
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test')
    OR EXISTS(SELECT 1 FROM public.management_expenses) THEN
    RAISE EXCEPTION 'Refusing to test outside expected empty fictional expense workspace';
  END IF;
END $$;
INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('f8000000-0000-4000-8000-000000000001','authenticated','authenticated','expense-admin@example.invalid',now(),now()),
 ('f8000000-0000-4000-8000-000000000002','authenticated','authenticated','expense-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f8000000-0000-4000-8000-000000000001','admin'),
 ('f8000000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f8000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f8000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 today date := (now() AT TIME ZONE 'America/Moncton')::date;
 m date := date_trunc('month',today::timestamp)::date;
 a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); prior uuid := gen_random_uuid();
 customer uuid := gen_random_uuid(); inv uuid; payment uuid := gen_random_uuid();
 before jsonb := public.management_expense_month(m); after jsonb;
BEGIN
 PERFORM public.management_record_expense(a,today,'supplies','Fictional Vendor','Test chemicals',11500,1500,'card','TEST','Private sample');
 PERFORM public.management_record_expense(a,today,'supplies','Fictional Vendor','Test chemicals',11500,1500,'card','TEST','Private sample');
 PERFORM public.management_record_expense(b,today,'propane','Fictional Fuel','Test propane',5000,NULL,'cash',NULL,NULL);
 PERFORM public.management_record_expense(prior,m-1,'equipment','Fictional Equipment','Previous month test',9999,NULL,'cheque',NULL,NULL);
 after:=public.management_expense_month(m);
 IF (after->>'count')::int<>2 OR (after->>'expense_cents')::int<>16500 OR (after->>'active_count')::int<>2 OR jsonb_array_length(after->'categories')<>2
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(after->'rows') x WHERE x->>'id'=a::text AND (x->>'tax_cents')::int=1500) THEN
   RAISE EXCEPTION 'Expense tally, tax, month or idempotency incorrect';
 END IF;
 BEGIN
   PERFORM public.management_record_expense(a,today,'supplies','Fictional Vendor','Changed',11500,1500,'card','TEST','Private sample');
   RAISE EXCEPTION 'Changed duplicate request accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_record_expense(gen_random_uuid(),today+1,'supplies','Fictional Vendor','Future',100,NULL,'cash',NULL,NULL);
   RAISE EXCEPTION 'Future expense accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_record_expense(gen_random_uuid(),today,'supplies','Fictional Vendor','Bad tax',100,101,'cash',NULL,NULL);
   RAISE EXCEPTION 'Tax greater than amount accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
   PERFORM public.management_record_expense(gen_random_uuid(),today,'supplies','Fictional Vendor','Zero',0,NULL,'cash',NULL,NULL);
   RAISE EXCEPTION 'Zero expense accepted';
 EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.customers(id,display_name) VALUES(customer,'Expense Fictional');
 inv:=public.management_save_document(NULL,'invoice',customer,NULL,'[{"description":"Synthetic receipt","quantity":1,"unit_cents":20000}]'::jsonb,0,0,NULL,NULL);
 PERFORM public.management_transition_document(inv,'issued');
 PERFORM public.management_record_payment(payment,inv,20000,'cash',today,NULL);
 after:=public.management_expense_month(m);
 IF (after->>'received_cents')::bigint-(before->>'received_cents')::bigint<>20000 THEN RAISE EXCEPTION 'Receipt total incorrect'; END IF;
 PERFORM public.management_reverse_payment(payment,'Fictional reversal');
 PERFORM public.management_void_expense(a,'Fictional correction');
 after:=public.management_expense_month(m);
 IF (after->>'expense_cents')::int<>5000 OR (after->>'count')::int<>2 OR (after->>'active_count')::int<>1
   OR (after->>'received_cents')::bigint<>(before->>'received_cents')::bigint
   OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(after->'rows') x WHERE x->>'id'=a::text AND x->>'void_reason'='Fictional correction') THEN
   RAISE EXCEPTION 'Void history, totals or payment reversal incorrect';
 END IF;
 BEGIN UPDATE public.management_expenses SET amount_cents=1 WHERE id=b; RAISE EXCEPTION 'Direct modification allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN DELETE FROM public.management_expenses WHERE id=b; RAISE EXCEPTION 'Direct deletion allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f8000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f8000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.management_expenses) THEN RAISE EXCEPTION 'Non-admin direct read allowed'; END IF;
 BEGIN PERFORM public.management_expense_month(date_trunc('month',now())::date); RAISE EXCEPTION 'Non-admin read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_record_expense(gen_random_uuid(),current_date,'supplies','Test','Test',1,NULL,'cash',NULL,NULL); RAISE EXCEPTION 'Non-admin write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_void_expense(gen_random_uuid(),'Test'); RAISE EXCEPTION 'Non-admin void allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_expense_month(current_date); RAISE EXCEPTION 'Anonymous read allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_record_expense(gen_random_uuid(),current_date,'supplies','Test','Test',1,NULL,'cash',NULL,NULL); RAISE EXCEPTION 'Anonymous write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_void_expense(gen_random_uuid(),'Test'); RAISE EXCEPTION 'Anonymous void allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'PHASE 8 EXPENSE ACCEPTANCE CHECKS PASSED — synthetic records rolled back.'
