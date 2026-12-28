-- Phase 14A: helper assignment and paid labour records, local synthetic preview only.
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


CREATE TABLE IF NOT EXISTS public.management_staff (
  id uuid PRIMARY KEY,
  display_name text NOT NULL CHECK(length(btrim(display_name)) BETWEEN 1 AND 120),
  active boolean NOT NULL DEFAULT true,
  created_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS management_staff_name_idx ON public.management_staff(lower(btrim(display_name)));
CREATE TABLE IF NOT EXISTS public.management_labour_assignments (
  id uuid PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES public.management_staff(id) ON DELETE RESTRICT,
  staff_name text NOT NULL CHECK(length(staff_name) BETWEEN 1 AND 120),
  work_date date NOT NULL CHECK(work_date BETWEEN '2000-01-01' AND '2100-12-31'),
  appointment_id uuid REFERENCES public.appointments(id) ON DELETE RESTRICT,
  job_label text CHECK(length(job_label)<=500),
  description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 300),
  agreed_cents integer CHECK(agreed_cents BETWEEN 0 AND 100000000),
  recorded_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by uuid REFERENCES auth.users(id),
  void_reason text CHECK(length(btrim(void_reason)) BETWEEN 1 AND 300),
  CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
      OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL)),
  CHECK ((appointment_id IS NULL)=(job_label IS NULL))
);
CREATE INDEX IF NOT EXISTS management_labour_work_idx ON public.management_labour_assignments(work_date DESC,created_at DESC,id);
CREATE TABLE IF NOT EXISTS public.management_labour_payments (
  expense_id uuid PRIMARY KEY REFERENCES public.management_expenses(id) ON DELETE RESTRICT,
  assignment_id uuid NOT NULL REFERENCES public.management_labour_assignments(id) ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS management_labour_payment_assignment_idx ON public.management_labour_payments(assignment_id);
DO $$ DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['management_staff','management_labour_assignments','management_labour_payments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
    EXECUTE format('GRANT SELECT ON public.%I TO authenticated',t);
    EXECUTE format('DROP POLICY IF EXISTS labour_admin_read ON public.%I',t);
    EXECUTE format('CREATE POLICY labour_admin_read ON public.%I FOR SELECT TO authenticated USING(public.has_role((SELECT auth.uid()),''admin''::public.app_role))',t);
  END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.management_save_staff(p_id uuid,p_name text,p_active boolean,p_expected timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_active IS NULL OR p_name IS NULL OR length(btrim(p_name)) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'Enter a staff name' USING ERRCODE='22023';
  END IF;
  IF p_expected IS NULL THEN
    INSERT INTO public.management_staff(id,display_name,active,created_by)
    VALUES(p_id,btrim(p_name),p_active,actor) ON CONFLICT(id) DO NOTHING;
    IF NOT EXISTS(SELECT 1 FROM public.management_staff WHERE id=p_id AND display_name=btrim(p_name) AND active=p_active AND created_by=actor) THEN
      RAISE EXCEPTION 'Staff request already used' USING ERRCODE='22023';
    END IF;
  ELSE
    UPDATE public.management_staff SET display_name=btrim(p_name),active=p_active,updated_at=clock_timestamp()
    WHERE id=p_id AND updated_at=p_expected;
    IF NOT FOUND THEN RAISE EXCEPTION 'Staff record changed; refresh and try again' USING ERRCODE='22023'; END IF;
  END IF;
  RETURN p_id;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'That staff name already exists; use the existing record or a distinct label' USING ERRCODE='22023';
END $$;

CREATE OR REPLACE FUNCTION public.management_assign_labour(p_id uuid,p_staff uuid,p_date date,p_appointment uuid,p_description text,p_agreed integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid(); nm text; label text; existing public.management_labour_assignments%ROWTYPE;
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_staff IS NULL OR p_date IS NULL OR p_date NOT BETWEEN '2000-01-01' AND '2100-12-31'
    OR p_description IS NULL OR length(btrim(p_description)) NOT BETWEEN 1 AND 300
    OR p_agreed IS NOT NULL AND p_agreed NOT BETWEEN 0 AND 100000000 THEN
    RAISE EXCEPTION 'Invalid work assignment' USING ERRCODE='22023';
  END IF;
  -- Preserve retries and snapshots even if staff/job details have changed.
  SELECT * INTO existing FROM public.management_labour_assignments WHERE id=p_id;
  IF FOUND THEN
    IF existing.staff_id=p_staff AND existing.work_date=p_date AND existing.appointment_id IS NOT DISTINCT FROM p_appointment
        AND existing.description=btrim(p_description) AND existing.agreed_cents IS NOT DISTINCT FROM p_agreed
        AND existing.recorded_by=actor AND existing.voided_at IS NULL THEN RETURN p_id; END IF;
    RAISE EXCEPTION 'Assignment request already used' USING ERRCODE='22023';
  END IF;
  SELECT display_name INTO nm FROM public.management_staff WHERE id=p_staff AND active FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active staff member' USING ERRCODE='22023'; END IF;
  IF p_appointment IS NOT NULL THEN
    SELECT left(c.display_name||' · '||concat_ws(' ',v.model_year,v.make,v.model)||' · '||a.service_summary,500) INTO label
      FROM public.appointments a JOIN public.customers c ON c.id=a.customer_id JOIN public.vehicles v ON v.id=a.vehicle_id
      WHERE a.id=p_appointment AND a.status NOT IN ('cancelled','no_show')
        AND p_date BETWEEN (a.starts_at AT TIME ZONE 'America/Moncton')::date AND ((a.ends_at-interval '1 microsecond') AT TIME ZONE 'America/Moncton')::date
      FOR SHARE OF a;
    IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active job on the work date' USING ERRCODE='22023'; END IF;
  END IF;
  INSERT INTO public.management_labour_assignments(id,staff_id,staff_name,work_date,appointment_id,job_label,description,agreed_cents,recorded_by)
  VALUES(p_id,p_staff,nm,p_date,p_appointment,label,btrim(p_description),p_agreed,actor)
  ON CONFLICT(id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.management_labour_assignments WHERE id=p_id AND staff_id=p_staff AND work_date=p_date
     AND appointment_id IS NOT DISTINCT FROM p_appointment AND description=btrim(p_description) AND agreed_cents IS NOT DISTINCT FROM p_agreed
     AND recorded_by=actor AND voided_at IS NULL) THEN RAISE EXCEPTION 'Assignment request already used' USING ERRCODE='22023'; END IF;
  RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.management_pay_labour(p_id uuid,p_assignment uuid,p_date date,p_amount integer,p_method text,p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid(); work public.management_labour_assignments%ROWTYPE; linked uuid;
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_assignment IS NULL OR p_date IS NULL OR p_date<'2000-01-01' OR p_date>(now() AT TIME ZONE 'America/Moncton')::date
    OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 100000000 OR p_method IS NULL OR p_method NOT IN ('cash','e_transfer','cheque','card','other')
    OR length(p_reference)>200 THEN RAISE EXCEPTION 'Invalid labour payment' USING ERRCODE='22023'; END IF;
  SELECT * INTO work FROM public.management_labour_assignments WHERE id=p_assignment AND voided_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Work assignment is missing or voided' USING ERRCODE='22023'; END IF;
  SELECT assignment_id INTO linked FROM public.management_labour_payments WHERE expense_id=p_id;
  IF FOUND THEN
    IF linked=p_assignment AND EXISTS(SELECT 1 FROM public.management_expenses WHERE id=p_id AND recorded_by=actor
         AND expense_date=p_date AND amount_cents=p_amount AND method=p_method
         AND reference IS NOT DISTINCT FROM nullif(btrim(p_reference),'') AND voided_at IS NULL)
      THEN RETURN p_id; END IF;
    RAISE EXCEPTION 'Payment request already used' USING ERRCODE='22023';
  END IF;
  -- No automatic payroll and no duplicate expense: link one new paid expense atomically.
  IF EXISTS(SELECT 1 FROM public.management_expenses WHERE id=p_id) THEN
    RAISE EXCEPTION 'Payment request already used' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.management_expenses(id,expense_date,category,vendor,description,amount_cents,tax_cents,method,reference,notes,recorded_by)
  VALUES(p_id,p_date,'helper_payments',work.staff_name,left('Labour: '||work.description,300),p_amount,NULL,p_method,nullif(btrim(p_reference),''),NULL,actor);
  INSERT INTO public.management_labour_payments(expense_id,assignment_id) VALUES(p_id,p_assignment);
  RETURN p_id;
END $$;
CREATE OR REPLACE FUNCTION public.management_void_labour(p_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'Enter a correction reason' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.management_labour_assignments WHERE id=p_id AND voided_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Work assignment is missing or voided' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.management_labour_payments l JOIN public.management_expenses e ON e.id=l.expense_id
    WHERE l.assignment_id=p_id AND e.voided_at IS NULL) THEN
    RAISE EXCEPTION 'Correct linked payments in Expenses before voiding this assignment' USING ERRCODE='22023';
  END IF;
  UPDATE public.management_labour_assignments SET voided_at=now(),voided_by=actor,void_reason=btrim(p_reason) WHERE id=p_id;
  RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.management_labour_jobs(p_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_date IS NULL OR p_date NOT BETWEEN '2000-01-01' AND '2100-12-31' THEN RAISE EXCEPTION 'Invalid work date' USING ERRCODE='22023'; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(j) ORDER BY j.starts_at,j.id),'[]'::jsonb) INTO result FROM
    (SELECT a.id,a.starts_at,left(c.display_name||' · '||concat_ws(' ',v.model_year,v.make,v.model)||' · '||a.service_summary,500) AS label
      FROM public.appointments a JOIN public.customers c ON c.id=a.customer_id JOIN public.vehicles v ON v.id=a.vehicle_id
      WHERE a.status NOT IN ('cancelled','no_show') AND p_date BETWEEN (a.starts_at AT TIME ZONE 'America/Moncton')::date
        AND ((a.ends_at-interval '1 microsecond') AT TIME ZONE 'America/Moncton')::date
      ORDER BY a.starts_at,a.id LIMIT 201) j;
  IF jsonb_array_length(result)>200 THEN RAISE EXCEPTION 'Too many jobs for this date; choose a different date' USING ERRCODE='22023'; END IF;
  RETURN result;
END $$;
CREATE OR REPLACE FUNCTION public.management_labour_month(p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_month IS NULL OR p_month NOT BETWEEN '2000-01-01' AND '2100-12-01' OR extract(day FROM p_month)<>1 THEN
    RAISE EXCEPTION 'Invalid month' USING ERRCODE='22023';
  END IF;
  WITH rows AS (
    SELECT a.id,a.staff_id,a.staff_name,a.work_date,a.appointment_id,a.job_label,a.description,a.agreed_cents,a.created_at,a.voided_at,a.void_reason,
      coalesce((SELECT sum(e.amount_cents) FROM public.management_labour_payments l JOIN public.management_expenses e ON e.id=l.expense_id
        WHERE l.assignment_id=a.id AND e.voided_at IS NULL),0) AS paid_cents,
      (SELECT count(*) FROM public.management_labour_payments l JOIN public.management_expenses e ON e.id=l.expense_id
        WHERE l.assignment_id=a.id AND e.voided_at IS NULL) AS payment_count
    FROM public.management_labour_assignments a WHERE a.work_date>=p_month AND a.work_date<(p_month+interval '1 month')::date
  ) SELECT jsonb_build_object(
    'month',p_month,'staff_count',(SELECT count(*) FROM public.management_staff),
    'staff',(SELECT coalesce(jsonb_agg(to_jsonb(s) ORDER BY s.active DESC,s.display_name,s.id),'[]'::jsonb)
      FROM (SELECT id,display_name,active,updated_at FROM public.management_staff ORDER BY active DESC,display_name,id LIMIT 200) s),
    'count',(SELECT count(*) FROM rows),
    'active_count',(SELECT count(*) FROM rows WHERE voided_at IS NULL),
    'agreed_cents',(SELECT coalesce(sum(agreed_cents),0) FROM rows WHERE voided_at IS NULL),
    'paid_cents',(SELECT coalesce(sum(paid_cents),0) FROM rows WHERE voided_at IS NULL),
    'unpriced_count',(SELECT count(*) FROM rows WHERE voided_at IS NULL AND agreed_cents IS NULL),
    'rows',(SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.work_date DESC,r.created_at DESC,r.id),'[]'::jsonb)
      FROM (SELECT * FROM rows ORDER BY work_date DESC,created_at DESC,id LIMIT 500) r)
  ) INTO result;
  RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.management_save_staff(uuid,text,boolean,timestamptz),
 public.management_assign_labour(uuid,uuid,date,uuid,text,integer),public.management_pay_labour(uuid,uuid,date,integer,text,text),
 public.management_void_labour(uuid,text),public.management_labour_jobs(date),public.management_labour_month(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_save_staff(uuid,text,boolean,timestamptz),
 public.management_assign_labour(uuid,uuid,date,uuid,text,integer),public.management_pay_labour(uuid,uuid,date,integer,text,text),
 public.management_void_labour(uuid,text),public.management_labour_jobs(date),public.management_labour_month(date) TO authenticated;
COMMIT;
