-- Prestige Shine Management V3: Phase 1 local acceptance test.
-- Run only against a fresh, disposable local Supabase database, after the three
-- existing base migrations and docs/management-v3/phase1-review.sql.
-- Example inside the local DB container:
-- psql -U supabase_admin -d postgres -X -v ON_ERROR_STOP=1 -f phase1-acceptance.sql
-- No real records or credentials. All test data is rolled back.
\set ON_ERROR_STOP on
BEGIN;
DO $$
BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL THEN
    RAISE EXCEPTION 'Refusing test: use local DB container Unix socket as supabase_admin';
  END IF;
  IF EXISTS (SELECT 1 FROM public.leads) OR EXISTS (SELECT 1 FROM public.customers)
     OR EXISTS (SELECT 1 FROM public.user_roles) OR EXISTS (SELECT 1 FROM auth.users) THEN
    RAISE EXCEPTION 'Refusing test: an empty, disposable fixture database is required';
  END IF;
END;
$$;

INSERT INTO auth.users (id, aud, role, email, created_at, updated_at)
VALUES ('a0000000-0000-4000-8000-000000000001','authenticated','authenticated','admin@example.invalid',now(),now()),
       ('a0000000-0000-4000-8000-000000000002','authenticated','authenticated','staff@example.invalid',now(),now());
INSERT INTO public.user_roles (user_id,role)
VALUES ('a0000000-0000-4000-8000-000000000001','admin'),
       ('a0000000-0000-4000-8000-000000000002','user');

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claim.sub','',true);
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
-- Ensure the existing public enquiry flow still accepts inserts.
INSERT INTO public.leads(id,full_name,phone,email)
VALUES ('b0000000-0000-4000-8000-000000000001','Fictional Enquiry','555-0101','enquiry@example.invalid');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.leads) THEN
    RAISE EXCEPTION 'Anonymous lead read unexpectedly allowed';
  END IF;
  BEGIN
    PERFORM 1 FROM public.customers;
    RAISE EXCEPTION 'Anonymous customer SELECT unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    INSERT INTO public.customers(display_name) VALUES ('Anonymous write must fail');
    RAISE EXCEPTION 'Anonymous customer INSERT unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000001","role":"authenticated"}',true);
DO $$
DECLARE
  c1 constant uuid := 'c0000000-0000-4000-8000-000000000001';
  c2 constant uuid := 'c0000000-0000-4000-8000-000000000002';
  v1 constant uuid := 'd0000000-0000-4000-8000-000000000001';
  v2 constant uuid := 'd0000000-0000-4000-8000-000000000002';
  a1 constant uuid := 'e0000000-0000-4000-8000-000000000001';
  a2 constant uuid := 'e0000000-0000-4000-8000-000000000002';
  a3 constant uuid := 'e0000000-0000-4000-8000-000000000003';
  lead constant uuid := 'b0000000-0000-4000-8000-000000000001';
BEGIN
  IF NOT public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Admin identity not recognized';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.leads WHERE id=lead) THEN
    RAISE EXCEPTION 'Admin unable to read existing lead';
  END IF;
  INSERT INTO public.customers(id,display_name,contact_type)
  VALUES (c1,'Fictional Retail','individual'), (c2,'Fictional Fleet','commercial');
  INSERT INTO public.vehicles(id,customer_id,make,model)
  VALUES (v1,c1,'Fictional Make','Model A'), (v2,c2,'Fictional Make','Model B');

  BEGIN
    INSERT INTO public.lead_customer_links(lead_id,customer_id,vehicle_id) VALUES(lead,c1,v2);
    RAISE EXCEPTION 'Cross-customer lead/vehicle link unexpectedly allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  INSERT INTO public.lead_customer_links(lead_id,customer_id,vehicle_id) VALUES(lead,c1,v1);

  INSERT INTO public.appointments(id,customer_id,vehicle_id,service_summary,starts_at,ends_at)
  VALUES (a1,c1,v1,'Fictional detail','2027-01-11 09:00:00-04','2027-01-11 11:00:00-04'),
         (a2,c2,v2,'Fictional correction','2027-01-11 11:00:00-04','2027-01-11 13:00:00-04');
  BEGIN
    INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at)
    VALUES(c2,v2,'Overlap must fail','2027-01-11 10:00:00-04','2027-01-11 11:30:00-04');
    RAISE EXCEPTION 'Conflicting reservation unexpectedly allowed';
  EXCEPTION WHEN exclusion_violation THEN NULL;
  END;
  BEGIN
    INSERT INTO public.appointments(customer_id,vehicle_id,service_summary,starts_at,ends_at)
    VALUES(c1,v2,'Wrong customer vehicle must fail','2027-01-12 09:00:00-04','2027-01-12 10:00:00-04');
    RAISE EXCEPTION 'Cross-customer appointment unexpectedly allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL;
  END;
  UPDATE public.appointments SET status='cancelled' WHERE id=a1;
  INSERT INTO public.appointments(id,customer_id,vehicle_id,service_summary,starts_at,ends_at)
  VALUES(a3,c1,v1,'Replacement slot','2027-01-11 09:00:00-04','2027-01-11 11:00:00-04');
  UPDATE public.customers SET display_name='Fictional Retail Updated' WHERE id=c1;
  IF NOT EXISTS (SELECT 1 FROM public.customers WHERE id=c1 AND display_name='Fictional Retail Updated') THEN
    RAISE EXCEPTION 'Admin customer update did not persist';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.management_audit_events WHERE table_name='customers'
      AND record_id=c1 AND operation='UPDATE' AND actor_id=auth.uid()) THEN
    RAISE EXCEPTION 'Expected admin audit record missing';
  END IF;
  BEGIN
    DELETE FROM public.customers WHERE id=c1;
    RAISE EXCEPTION 'Admin hard deletion unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  BEGIN
    UPDATE public.management_audit_events SET operation='DELETE' WHERE record_id=c1;
    RAISE EXCEPTION 'Admin audit modification unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END;
$$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','a0000000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims','{"sub":"a0000000-0000-4000-8000-000000000002","role":"authenticated"}',true);
DO $$
DECLARE touched bigint;
BEGIN
  IF public.has_role(auth.uid(),'admin') THEN
    RAISE EXCEPTION 'Non-admin falsely recognized as admin';
  END IF;
  IF EXISTS(SELECT 1 FROM public.customers) OR EXISTS(SELECT 1 FROM public.vehicles)
     OR EXISTS(SELECT 1 FROM public.lead_customer_links) OR EXISTS(SELECT 1 FROM public.appointments)
     OR EXISTS(SELECT 1 FROM public.management_audit_events) OR EXISTS(SELECT 1 FROM public.leads) THEN
    RAISE EXCEPTION 'Non-admin unexpectedly read a protected record';
  END IF;
  BEGIN
    INSERT INTO public.customers(display_name) VALUES ('Unauthorized insert must fail');
    RAISE EXCEPTION 'Non-admin customer insert unexpectedly allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
  UPDATE public.customers SET display_name='Unauthorized update' WHERE id='c0000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS touched = ROW_COUNT;
  IF touched <> 0 THEN
    RAISE EXCEPTION 'Non-admin customer update unexpectedly allowed';
  END IF;
END;
$$;
RESET ROLE;
ROLLBACK;
\echo 'PHASE 1 DATABASE ACCEPTANCE CHECKS PASSED — synthetic records rolled back.'
-- These are SQL/session tests, not browser, API, storage, notification, or DST tests.
