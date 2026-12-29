-- Phase 16A: financial reporting, local synthetic preview only.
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
 ('f1700000-0000-4000-8000-000000000001','authenticated','authenticated','finance-admin@example.invalid',now(),now()),
 ('f1700000-0000-4000-8000-000000000002','authenticated','authenticated','finance-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1700000-0000-4000-8000-000000000001','admin'),
 ('f1700000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1700000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 today date:=(now() AT TIME ZONE 'America/Moncton')::date;
 y int:=extract(year FROM today)::int; m int:=extract(month FROM today)::int-1;
 c uuid:=gen_random_uuid(); individual uuid:=gen_random_uuid();
 i uuid; j uuid; draft uuid; q uuid; v uuid; reversed uuid:=gen_random_uuid();
 s uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); helper uuid:=gen_random_uuid(); void_exp uuid:=gen_random_uuid();
 base jsonb:=public.management_finance_report(y); prior jsonb:=public.management_finance_report(y-1);
 r jsonb; b jsonb; a jsonb; prev jsonb; rb jsonb; ra jsonb;
BEGIN
 INSERT INTO public.customers(id,display_name,contact_type) VALUES(c,'Fleet Preview','commercial'),(individual,'John Test','individual');
 i:=public.management_save_document(NULL,'invoice',c,NULL,'[{"description":"Test invoice","quantity":1,"unit_cents":100000}]',0,0,NULL,today-1);
 PERFORM public.management_transition_document(i,'issued');
 PERFORM public.management_record_payment(gen_random_uuid(),i,20000,'cheque',today,NULL);
 j:=public.management_save_document(NULL,'invoice',individual,NULL,'[{"description":"Test invoice","quantity":1,"unit_cents":25000}]',0,0,NULL,NULL);
 PERFORM public.management_transition_document(j,'issued');
 PERFORM public.management_record_payment(reversed,j,25000,'cash',today,NULL);
 PERFORM public.management_reverse_payment(reversed,'Fictional correction');
 draft:=public.management_save_document(NULL,'invoice',individual,NULL,'[{"description":"Draft","quantity":1,"unit_cents":50000}]',0,0,NULL,NULL);
 q:=public.management_save_document(NULL,'quote',individual,NULL,'[{"description":"Quote","quantity":1,"unit_cents":30000}]',0,0,NULL,NULL);
 PERFORM public.management_transition_document(q,'issued');
 v:=public.management_save_document(NULL,'invoice',individual,NULL,'[{"description":"Void","quantity":1,"unit_cents":10000}]',0,0,NULL,NULL);
 PERFORM public.management_transition_document(v,'issued');
 PERFORM public.management_transition_document(v,'void');
 PERFORM public.management_record_expense(gen_random_uuid(),today,'supplies','Fictional vendor','Supplies',11500,1500,'cash',NULL,NULL);
 PERFORM public.management_record_expense(gen_random_uuid(),make_date(y-1,12,31),'other','Fictional vendor','Prior year',2000,0,'cash',NULL,NULL);
 PERFORM public.management_record_expense(void_exp,today,'other','Fictional vendor','Void expense',5000,NULL,'cash',NULL,NULL);
 PERFORM public.management_void_expense(void_exp,'Fictional correction');
 PERFORM public.management_save_staff(s,'Finance Helper '||left(s::text,8),true,NULL);
 PERFORM public.management_assign_labour(w,s,today,NULL,'Fictional helper work',10000);
 PERFORM public.management_pay_labour(helper,w,today,10000,'cash',NULL);
 PERFORM public.management_pay_labour(helper,w,today,10000,'cash',NULL);
 r:=public.management_finance_report(y);
 b:=base->'months'->m; a:=r->'months'->m;
 IF jsonb_array_length(r->'months')<>m+1 OR (a->>'received_cents')::bigint-(b->>'received_cents')::bigint<>20000
   OR (a->>'billed_cents')::bigint-(b->>'billed_cents')::bigint<>125000
   OR (a->>'invoice_count')::bigint-(b->>'invoice_count')::bigint<>2
   OR (a->>'billed_tax_cents')::bigint<>(b->>'billed_tax_cents')::bigint
   OR (a->>'expense_cents')::bigint-(b->>'expense_cents')::bigint<>21500
   OR (a->>'helper_cents')::bigint-(b->>'helper_cents')::bigint<>10000
   OR (a->>'known_expense_tax_cents')::bigint-(b->>'known_expense_tax_cents')::bigint<>1500
   OR (a->>'unknown_expense_tax_count')::bigint-(b->>'unknown_expense_tax_count')::bigint<>1 THEN
   RAISE EXCEPTION 'Current month financial totals incorrect: % / %',b,a;
 END IF;
 IF (SELECT sum((x->>'total_cents')::bigint) FROM jsonb_array_elements(a->'categories') x)<>(a->>'expense_cents')::bigint THEN RAISE EXCEPTION 'Expense category mismatch'; END IF;
 rb:=base->'receivables'; ra:=r->'receivables';
 IF (ra->>'outstanding_cents')::bigint-(rb->>'outstanding_cents')::bigint<>105000
   OR (ra->>'commercial_cents')::bigint-(rb->>'commercial_cents')::bigint<>80000
   OR (ra->>'overdue_cents')::bigint-(rb->>'overdue_cents')::bigint<>80000
   OR (ra->>'no_due_date_cents')::bigint-(rb->>'no_due_date_cents')::bigint<>25000
   OR (ra->>'count')::bigint-(rb->>'count')::bigint<>2
   OR (ra->>'overdue_count')::bigint-(rb->>'overdue_count')::bigint<>1 THEN RAISE EXCEPTION 'Receivable totals incorrect'; END IF;
 IF (ra->>'count')::int<=50 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(ra->'rows') x WHERE x->>'id'=i::text AND (x->>'balance_cents')::bigint=80000 AND x->>'contact_type'='commercial') THEN RAISE EXCEPTION 'Receivable detail missing'; END IF;
 prev:=public.management_finance_report(y-1);
 IF jsonb_array_length(prev->'months')<>12 OR (prev->'months'->11->>'expense_cents')::bigint-(prior->'months'->11->>'expense_cents')::bigint<>2000 OR prev->'receivables' IS DISTINCT FROM ra THEN RAISE EXCEPTION 'Previous year or current balance scope incorrect'; END IF;
 BEGIN PERFORM public.management_finance_report(y+1); RAISE EXCEPTION 'Future year accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.management_finance_report(1999); RAISE EXCEPTION 'Invalid year accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1700000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1700000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 BEGIN PERFORM public.management_finance_report(2026); RAISE EXCEPTION 'Non-admin report accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_finance_report(2026); RAISE EXCEPTION 'Anonymous report accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 16A FINANCIAL REPORTING ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
