-- Local-only billing test, uses new fictional fixtures and rolls them back.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Use local DB container Unix socket as supabase_admin';
  END IF;
  IF EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com') OR
     EXISTS(SELECT 1 FROM public.leads) OR EXISTS(SELECT 1 FROM public.customers WHERE display_name <> 'John Test') OR
     EXISTS(SELECT 1 FROM public.management_documents) OR EXISTS(SELECT 1 FROM public.management_payments) THEN
    RAISE EXCEPTION 'Refusing to run outside the expected fictional test database';
  END IF;
END;
$$;
INSERT INTO auth.users(id,aud,role,email,created_at,updated_at)
VALUES ('f1000000-0000-4000-8000-000000000001','authenticated','authenticated','billing-admin@example.invalid',now(),now()),
       ('f1000000-0000-4000-8000-000000000002','authenticated','authenticated','billing-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1000000-0000-4000-8000-000000000001','admin'),
 ('f1000000-0000-4000-8000-000000000002','user');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 c uuid := 'f2000000-0000-4000-8000-000000000001';
 car uuid := 'f3000000-0000-4000-8000-000000000001';
 items jsonb := '[{"description":"Fictional coating","quantity":1,"unit_cents":100000},{"description":"Fictional maintenance","quantity":2,"unit_cents":25000}]';
 q uuid; i uuid; p uuid := 'f4000000-0000-4000-8000-000000000001'; p2 uuid := 'f4000000-0000-4000-8000-000000000002';
 d public.management_documents%ROWTYPE;
 today date := (now() AT TIME ZONE 'America/Moncton')::date;
BEGIN
 INSERT INTO public.customers(id,display_name) VALUES(c,'Billing Fictional');
 INSERT INTO public.vehicles(id,customer_id,make,model,model_year) VALUES(car,c,'Test','Vehicle',2026);
 q := public.management_save_document(NULL,'quote',c,car,items,10000,NULL,'Test terms',NULL);
 SELECT * INTO d FROM public.management_documents WHERE id=q;
 IF d.subtotal_cents<>150000 OR d.total_cents IS NOT NULL THEN RAISE EXCEPTION 'Draft math incorrect'; END IF;
 BEGIN
   PERFORM public.management_transition_document(q,'issued');
   RAISE EXCEPTION 'Unconfirmed tax was accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_save_document(q,'quote',c,car,'[{"description":"bad","quantity":1.5,"unit_cents":100}]',0,0,NULL,NULL);
   RAISE EXCEPTION 'Fractional quantity accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_save_document(q,'quote',c,car,items,10000,1500,'Test terms',NULL);
 SELECT * INTO d FROM public.management_documents WHERE id=q;
 IF d.tax_cents<>21000 OR d.total_cents<>161000 THEN RAISE EXCEPTION 'Tax / discount math incorrect'; END IF;
 PERFORM public.management_transition_document(q,'issued');
 BEGIN
   PERFORM public.management_save_document(q,'quote',c,car,items,0,0,NULL,NULL);
   RAISE EXCEPTION 'Issued quote edited';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_transition_document(q,'accepted');
 UPDATE public.customers SET display_name='Changed Fictional Name' WHERE id=c;
 i:=public.management_convert_quote(q);
 IF i<>public.management_convert_quote(q) THEN RAISE EXCEPTION 'Quote converted twice'; END IF;
 SELECT * INTO d FROM public.management_documents WHERE id=i;
 IF d.total_cents<>161000 OR d.bill_to_name<>'Billing Fictional' OR d.document_type<>'invoice' OR d.status<>'draft' THEN
   RAISE EXCEPTION 'Quote snapshot not preserved';
 END IF;
 BEGIN
   PERFORM public.management_save_document(i,'invoice',c,car,items,0,0,NULL,NULL);
   RAISE EXCEPTION 'Converted prices edited';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_save_document(i,'invoice',c,car,items,10000,1500,'Test terms',today+10);
 BEGIN
   PERFORM public.management_record_payment(p,i,60000,'e_transfer',today,'Test payment');
   RAISE EXCEPTION 'Draft accepted payment';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_transition_document(i,'issued');
 PERFORM public.management_record_payment(p,i,60000,'e_transfer',today,'Test payment');
 PERFORM public.management_record_payment(p,i,60000,'e_transfer',today,'Test payment');
 IF (SELECT sum(amount_cents) FROM public.management_payments WHERE invoice_id=i)<>60000 THEN RAISE EXCEPTION 'Idempotency failed'; END IF;
 BEGIN
   PERFORM public.management_record_payment(p2,i,101001,'cash',today,NULL);
   RAISE EXCEPTION 'Overpayment accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN
   PERFORM public.management_transition_document(i,'void');
   RAISE EXCEPTION 'Invoice with payment voided';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_record_payment(p2,i,101000,'cash',today,NULL);
 IF (SELECT sum(amount_cents) FROM public.management_payments WHERE invoice_id=i AND reversed_at IS NULL)<>161000 THEN RAISE EXCEPTION 'Final balance incorrect'; END IF;
 PERFORM public.management_reverse_payment(p,'Fictional correction');
 IF (SELECT sum(amount_cents) FROM public.management_payments WHERE invoice_id=i AND reversed_at IS NULL)<>101000 THEN RAISE EXCEPTION 'Reversal balance incorrect'; END IF;
 BEGIN
   UPDATE public.management_documents SET total_cents=1 WHERE id=i;
   RAISE EXCEPTION 'Direct document update allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   DELETE FROM public.management_payments WHERE id=p;
   RAISE EXCEPTION 'Direct payment deletion allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT EXISTS(SELECT 1 FROM public.management_audit_events WHERE record_id=p AND operation='UPDATE' AND actor_id=auth.uid()) THEN RAISE EXCEPTION 'Missing payment audit'; END IF;
END;
$$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.management_documents) OR EXISTS(SELECT 1 FROM public.management_payments) THEN RAISE EXCEPTION 'Staff read billing rows'; END IF;
 BEGIN
   PERFORM public.management_convert_quote('f2000000-0000-4000-8000-000000000001');
   RAISE EXCEPTION 'Staff invoked billing function';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$
BEGIN
 BEGIN
   PERFORM 1 FROM public.management_documents;
   RAISE EXCEPTION 'Anonymous read permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM public.management_convert_quote('f2000000-0000-4000-8000-000000000001');
   RAISE EXCEPTION 'Anonymous billing function permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;
RESET ROLE;
ROLLBACK;
\echo 'PHASE 2 BILLING ACCEPTANCE CHECKS PASSED — synthetic records rolled back.'
