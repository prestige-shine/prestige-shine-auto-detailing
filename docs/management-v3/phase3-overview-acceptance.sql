-- Run only in the isolated synthetic local database. Roll back all test rows.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads)
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name <> 'John Test')
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to run outside the expected fictional test database';
  END IF;
END;
$$;
INSERT INTO auth.users(id,aud,role,email,created_at,updated_at) VALUES
 ('e1000000-0000-4000-8000-000000000001','authenticated','authenticated','overview-admin@example.invalid',now(),now()),
 ('e1000000-0000-4000-8000-000000000002','authenticated','authenticated','overview-user@example.invalid',now(),now());
INSERT INTO public.user_roles(user_id,role) VALUES
 ('e1000000-0000-4000-8000-000000000001','admin'),
 ('e1000000-0000-4000-8000-000000000002','user');
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
  before jsonb := public.management_overview();
  after jsonb;
  today date := (now() AT TIME ZONE 'America/Moncton')::date;
  c uuid := 'e2000000-0000-4000-8000-000000000001';
  car uuid := 'e3000000-0000-4000-8000-000000000001';
  pay uuid := 'e4000000-0000-4000-8000-000000000001';
  item jsonb := '[{"description":"Fictional coating","quantity":1,"unit_cents":200000}]';
  inv uuid; draft uuid; q uuid; voided uuid; paid uuid; prevmonth uuid;
  job_start timestamptz;
BEGIN
  INSERT INTO public.customers(id,display_name) VALUES(c,'Overview Fictional');
  INSERT INTO public.vehicles(id,customer_id,make,model,model_year) VALUES(car,c,'Test','Vehicle',2026);
  inv:=public.management_save_document(NULL,'invoice',c,car,item,0,0,NULL,today-1);
  PERFORM public.management_transition_document(inv,'issued');
  PERFORM public.management_record_payment(pay,inv,50000,'e_transfer',today,NULL);
  draft:=public.management_save_document(NULL,'invoice',c,car,item,0,0,NULL,today-1);
  voided:=public.management_save_document(NULL,'invoice',c,car,item,0,0,NULL,today-1);
  PERFORM public.management_transition_document(voided,'void');
  q:=public.management_save_document(NULL,'quote',c,car,item,0,0,NULL,NULL);
  PERFORM public.management_transition_document(q,'issued');
  paid:=public.management_save_document(NULL,'invoice',c,car,item,0,0,NULL,today);
  PERFORM public.management_transition_document(paid,'issued');
  PERFORM public.management_record_payment(gen_random_uuid(),paid,200000,'cash',today,NULL);
  -- A previous-month receipt reduces outstanding but must not inflate current-month received.
  prevmonth:=public.management_save_document(NULL,'invoice',c,car,item,0,0,NULL,NULL);
  PERFORM public.management_transition_document(prevmonth,'issued');
  PERFORM public.management_record_payment(gen_random_uuid(),prevmonth,200000,'cheque',(date_trunc('month',today::timestamp)::date-1),NULL);
  -- Pick a free half-hour so existing synthetic appointments don't clash.
  SELECT t INTO job_start FROM generate_series(now()+interval '1 hour', ((today+7)::timestamp AT TIME ZONE 'America/Moncton')-interval '1 hour',interval '1 hour') t
  WHERE NOT EXISTS(SELECT 1 FROM public.appointments a WHERE a.status IN ('scheduled','confirmed','in_progress','completed') AND a.starts_at<t+interval '30 minutes' AND a.ends_at>t) LIMIT 1;
  IF job_start IS NULL THEN RAISE EXCEPTION 'No free test slot'; END IF;
  INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at,status)
  VALUES(c,car,'Fictional service',job_start,job_start+interval '30 minutes','confirmed'),
        (c,car,'Cancelled fictional service',job_start,job_start+interval '30 minutes','cancelled');
  after:=public.management_overview();
  IF (after->>'received_cents')::numeric-(before->>'received_cents')::numeric<>250000
    OR (after->>'outstanding_cents')::numeric-(before->>'outstanding_cents')::numeric<>150000
    OR (after->>'overdue_cents')::numeric-(before->>'overdue_cents')::numeric<>150000
    OR (after->>'outstanding_count')::int-(before->>'outstanding_count')::int<>1
    OR (after->>'overdue_count')::int-(before->>'overdue_count')::int<>1
    OR (after->>'quote_count')::int-(before->>'quote_count')::int<>1
    OR (after->>'upcoming_count')::int-(before->>'upcoming_count')::int<>1 THEN
    RAISE EXCEPTION 'Overview totals incorrect';
  END IF;
  PERFORM public.management_reverse_payment(pay,'Fictional correction');
  after:=public.management_overview();
  IF (after->>'received_cents')::numeric-(before->>'received_cents')::numeric<>200000
    OR (after->>'outstanding_cents')::numeric-(before->>'outstanding_cents')::numeric<>200000
    OR (after->>'overdue_cents')::numeric-(before->>'overdue_cents')::numeric<>200000 THEN
    RAISE EXCEPTION 'Overview reversal incorrect';
  END IF;
END;
$$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"e1000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$ BEGIN
  BEGIN PERFORM public.management_overview(); RAISE EXCEPTION 'Non-admin overview permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
  BEGIN PERFORM public.management_overview(); RAISE EXCEPTION 'Anonymous overview permitted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
ROLLBACK;
\echo 'PHASE 3 OVERVIEW ACCEPTANCE CHECKS PASSED — synthetic records rolled back.'
