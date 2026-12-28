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
 ('f1500000-0000-4000-8000-000000000001','authenticated','authenticated','labour-admin@example.invalid',now(),now()),
 ('f1500000-0000-4000-8000-000000000002','authenticated','authenticated','labour-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('f1500000-0000-4000-8000-000000000001','admin'),
 ('f1500000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','f1500000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"f1500000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
 s uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); w2 uuid:=gen_random_uuid(); p uuid:=gen_random_uuid(); p2 uuid:=gen_random_uuid();
 c uuid:=gen_random_uuid(); v uuid:=gen_random_uuid(); a uuid:=gen_random_uuid(); m date:='2098-04-01';
 paid_date date:=(now() AT TIME ZONE 'America/Moncton')::date; month_exp date:=date_trunc('month',now() AT TIME ZONE 'America/Moncton')::date;
 d jsonb; base jsonb; base_exp jsonb; roster jsonb; stamp timestamptz; active_count bigint;
BEGIN
 base:=public.management_labour_month(m);
 base_exp:=public.management_expense_month(month_exp);
 SELECT count(*) INTO active_count FROM public.appointments;
 PERFORM public.management_save_staff(s,'Acceptance Helper '||left(s::text,8),true,NULL);
 IF public.management_save_staff(s,'Acceptance Helper '||left(s::text,8),true,NULL)<>s THEN RAISE EXCEPTION 'Staff retry failed'; END IF;
 BEGIN
  PERFORM public.management_save_staff(gen_random_uuid(),'Acceptance Helper '||left(s::text,8),true,NULL);
  RAISE EXCEPTION 'Duplicate staff accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 INSERT INTO public.customers(id,display_name) VALUES(c,'John Test');
 INSERT INTO public.vehicles(id,customer_id,make,model,model_year) VALUES(v,c,'Test','Vehicle',2025);
 SELECT jsonb_agg(jsonb_build_object('date',to_char(m+i,'YYYY-MM-DD'),'shift','off','available',true,'opens','08:30','closes','17:00') ORDER BY i)
  INTO roster FROM generate_series(0,29) i;
 PERFORM public.management_save_availability_month(m,roster,NULL);
 INSERT INTO public.appointments(id,customer_id,vehicle_id,service_summary,starts_at,ends_at)
 VALUES(a,c,v,'Labour acceptance job',(m+time '09:00') AT TIME ZONE 'America/Moncton',(m+time '12:00') AT TIME ZONE 'America/Moncton');
 IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(public.management_labour_jobs(m)) j WHERE j->>'id'=a::text) THEN RAISE EXCEPTION 'Job selection missing'; END IF;
 BEGIN PERFORM public.management_assign_labour(gen_random_uuid(),s,m+1,a,'Wrong date',10000); RAISE EXCEPTION 'Wrong date accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_assign_labour(w,s,m,a,'Full detail help',10000);
 IF public.management_assign_labour(w,s,m,a,'Full detail help',10000)<>w THEN RAISE EXCEPTION 'Assignment retry failed'; END IF;
 PERFORM public.management_assign_labour(w2,s,m,NULL,'Daily shop work',NULL);
 IF (SELECT count(*) FROM public.appointments)<>active_count+1 THEN RAISE EXCEPTION 'Assignment modified bookings'; END IF;
 PERFORM public.management_pay_labour(p,w,paid_date,6000,'cash','TEST-LABOUR-1');
 IF public.management_pay_labour(p,w,paid_date,6000,'cash','TEST-LABOUR-1')<>p THEN RAISE EXCEPTION 'Payment retry failed'; END IF;
 BEGIN PERFORM public.management_pay_labour(p,w2,paid_date,6000,'cash','TEST-LABOUR-1'); RAISE EXCEPTION 'Mismatched payment accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_pay_labour(p2,w,paid_date,4000,'e_transfer','TEST-LABOUR-2');
 d:=public.management_labour_month(m);
 IF (d->>'paid_cents')::bigint<>(base->>'paid_cents')::bigint+10000 OR (d->>'agreed_cents')::bigint<>(base->>'agreed_cents')::bigint+10000
   OR (d->>'unpriced_count')::bigint<>(base->>'unpriced_count')::bigint+1 THEN RAISE EXCEPTION 'Work totals mismatch'; END IF;
 IF (public.management_expense_month(month_exp)->>'expense_cents')::bigint<>(base_exp->>'expense_cents')::bigint+10000
   OR NOT EXISTS(SELECT 1 FROM public.management_expenses WHERE id=p AND category='helper_payments' AND tax_cents IS NULL)
   OR (SELECT count(*) FROM public.management_labour_payments WHERE assignment_id=w)<>2 THEN RAISE EXCEPTION 'Expense integration duplicated/missing'; END IF;
 BEGIN PERFORM public.management_void_labour(w,'wrong'); RAISE EXCEPTION 'Paid work voided';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.management_void_expense(p,'Fictional correction');
 d:=public.management_labour_month(m);
 IF (d->>'paid_cents')::bigint<>(base->>'paid_cents')::bigint+4000 THEN RAISE EXCEPTION 'Void not reflected'; END IF;
 PERFORM public.management_void_expense(p2,'Fictional correction');
 PERFORM public.management_void_labour(w,'Fictional correction');
 PERFORM public.management_void_labour(w2,'Fictional correction');
 d:=public.management_labour_month(m);
 IF (d->>'paid_cents')::bigint<>(base->>'paid_cents')::bigint OR (d->>'active_count')::bigint<>(base->>'active_count')::bigint
   OR (d->>'count')::bigint<>(base->>'count')::bigint+2 THEN RAISE EXCEPTION 'Void history or totals incorrect'; END IF;
 SELECT updated_at INTO stamp FROM public.management_staff WHERE id=s;
 PERFORM public.management_save_staff(s,'Acceptance Helper '||left(s::text,8),false,stamp);
 BEGIN PERFORM public.management_assign_labour(gen_random_uuid(),s,m,NULL,'Inactive helper',10000); RAISE EXCEPTION 'Inactive helper accepted';
 EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN INSERT INTO public.management_labour_payments(expense_id,assignment_id) VALUES(gen_random_uuid(),w);
 RAISE EXCEPTION 'Direct table write succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claim.sub','f1500000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"f1500000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.management_staff) OR EXISTS(SELECT 1 FROM public.management_labour_assignments)
   OR EXISTS(SELECT 1 FROM public.management_labour_payments) THEN RAISE EXCEPTION 'Staff information leaked'; END IF;
 BEGIN PERFORM public.management_labour_month('2098-04-01'); RAISE EXCEPTION 'Non-admin read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_save_staff(gen_random_uuid(),'Unauthorized',true,NULL); RAISE EXCEPTION 'Non-admin write accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_pay_labour(gen_random_uuid(),gen_random_uuid(),current_date,100,'cash',NULL); RAISE EXCEPTION 'Non-admin payment accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.management_labour_jobs(current_date); RAISE EXCEPTION 'Anonymous read accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.management_labour_month(current_date); RAISE EXCEPTION 'Anonymous month accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo PHASE 14A LABOUR ACCEPTANCE CHECKS PASSED - synthetic records rolled back.
