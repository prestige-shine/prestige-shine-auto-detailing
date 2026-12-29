-- Phase 18A: owner-only management authorization, local synthetic preview only.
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



-- An ordinary lead administrator is NOT automatically a management owner.
-- A single owner is designated only through privileged database administration.
CREATE TABLE IF NOT EXISTS public.management_owner_access (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public.management_owner_access ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.management_owner_access FROM PUBLIC,anon,authenticated;
DO $$ BEGIN
  IF (SELECT count(*) FROM auth.users u JOIN public.user_roles r ON r.user_id=u.id
      WHERE u.email='preview-admin@example.com' AND r.role='admin')<>1 THEN
    RAISE EXCEPTION 'Exactly one fictional preview administrator is required';
  END IF;
END $$;
INSERT INTO public.management_owner_access(singleton,user_id)
SELECT true,u.id FROM auth.users u JOIN public.user_roles r ON r.user_id=u.id
WHERE u.email='preview-admin@example.com' AND r.role='admin'
ON CONFLICT(singleton) DO NOTHING;
DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.management_owner_access o JOIN auth.users u ON o.user_id=u.id
   WHERE o.singleton AND u.email='preview-admin@example.com') THEN
    RAISE EXCEPTION 'Unexpected management owner; refusing to change it';
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.management_has_access()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.uid() IS NOT NULL
   AND EXISTS(SELECT 1 FROM public.management_owner_access o WHERE o.singleton AND o.user_id=auth.uid())
   AND coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false)
$$;
REVOKE ALL ON FUNCTION public.management_has_access() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_has_access() TO authenticated;

-- Restrictive policies are ANDed with all existing permissive policies;
-- keep ordinary website lead access and grants intact.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['customers','vehicles','lead_customer_links','appointments','management_audit_events','management_documents','management_payments','management_expenses','management_availability_months','management_staff','management_labour_assignments','management_labour_payments'] LOOP
    IF NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE n.nspname='public' AND c.relname=t AND c.relrowsecurity) THEN
      RAISE EXCEPTION 'Missing protected table or RLS: %',t;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS management_owner_guard ON public.%I',t);
    EXECUTE format('CREATE POLICY management_owner_guard ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.management_has_access())) WITH CHECK ((SELECT public.management_has_access()))',t);
  END LOOP;
END $$;

-- Staff-entered enquiries are management records, not ordinary website leads.
-- Existing website enquiries remain visible to existing lead administrators.
DROP POLICY IF EXISTS management_private_manual_read ON public.leads;
CREATE POLICY management_private_manual_read ON public.leads AS RESTRICTIVE FOR SELECT TO authenticated
USING ((source IS DISTINCT FROM 'facebook-manual-local-test' AND source IS DISTINCT FROM 'phone-manual-local-test') OR (SELECT public.management_has_access()));
DROP POLICY IF EXISTS management_private_manual_update ON public.leads;
CREATE POLICY management_private_manual_update ON public.leads AS RESTRICTIVE FOR UPDATE TO authenticated
USING ((source IS DISTINCT FROM 'facebook-manual-local-test' AND source IS DISTINCT FROM 'phone-manual-local-test') OR (SELECT public.management_has_access()))
WITH CHECK ((source IS DISTINCT FROM 'facebook-manual-local-test' AND source IS DISTINCT FROM 'phone-manual-local-test') OR (SELECT public.management_has_access()));
DROP POLICY IF EXISTS management_private_manual_delete ON public.leads;
CREATE POLICY management_private_manual_delete ON public.leads AS RESTRICTIVE FOR DELETE TO authenticated
USING ((source IS DISTINCT FROM 'facebook-manual-local-test' AND source IS DISTINCT FROM 'phone-manual-local-test') OR (SELECT public.management_has_access()));

-- Replace the direct admin checks on management RPCs with the owner check.
-- Existing function signatures, grants, data validation, and business rules are unchanged.
CREATE OR REPLACE FUNCTION public.management_billing_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.management_has_access(),false) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.management_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Moncton')::date;
  month_start date := date_trunc('month', today::timestamp)::date;
  window_end timestamptz := ((today + 7)::timestamp AT TIME ZONE 'America/Moncton');
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  -- All figures/list rows are read in one query and use the same transaction snapshot.
  WITH active_payments AS (
    SELECT p.invoice_id,p.amount_cents,p.paid_on
    FROM public.management_payments p
    JOIN public.management_documents d ON d.id=p.invoice_id
    WHERE p.reversed_at IS NULL AND d.document_type='invoice' AND d.status='issued'
  ), invoice_payments AS (
    SELECT invoice_id,sum(amount_cents) AS paid_cents FROM active_payments GROUP BY invoice_id
  ), open_accounts AS (
    SELECT d.id,d.document_number,d.bill_to_name,d.due_date,d.total_cents,
      coalesce(p.paid_cents,0) AS paid_cents,
      d.total_cents-coalesce(p.paid_cents,0) AS balance_cents
    FROM public.management_documents d LEFT JOIN invoice_payments p ON p.invoice_id=d.id
    WHERE d.document_type='invoice' AND d.status='issued'
      AND d.total_cents>coalesce(p.paid_cents,0)
  ), jobs AS (
    SELECT a.id,a.starts_at,a.ends_at,a.status,a.service_summary,c.display_name AS customer_name,
      concat_ws(' ',v.model_year,v.make,v.model) AS vehicle_name
    FROM public.appointments a JOIN public.customers c ON c.id=a.customer_id
    JOIN public.vehicles v ON v.id=a.vehicle_id AND v.customer_id=a.customer_id
    WHERE a.status IN ('scheduled','confirmed','in_progress') AND a.ends_at>now()
      AND a.starts_at<window_end
  ), quotes AS (
    SELECT id,document_number,bill_to_name,total_cents,issued_at
    FROM public.management_documents WHERE document_type='quote' AND status='issued'
  )
  SELECT jsonb_build_object(
    'today',today,
    'month_start',month_start,
    'received_cents',(SELECT coalesce(sum(amount_cents),0) FROM active_payments WHERE paid_on BETWEEN month_start AND today),
    'outstanding_cents',(SELECT coalesce(sum(balance_cents),0) FROM open_accounts),
    'overdue_cents',(SELECT coalesce(sum(balance_cents),0) FROM open_accounts WHERE due_date<today),
    'outstanding_count',(SELECT count(*) FROM open_accounts),
    'overdue_count',(SELECT count(*) FROM open_accounts WHERE due_date<today),
    'upcoming_count',(SELECT count(*) FROM jobs),
    'quote_count',(SELECT count(*) FROM quotes),
    'receivables',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due_date NULLS LAST,x.id),'[]'::jsonb)
      FROM (SELECT * FROM open_accounts ORDER BY due_date NULLS LAST,id LIMIT 10) x),
    'upcoming',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.starts_at,x.id),'[]'::jsonb)
      FROM (SELECT * FROM jobs ORDER BY starts_at,id LIMIT 10) x),
    'quotes',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.issued_at DESC,x.id),'[]'::jsonb)
      FROM (SELECT * FROM quotes ORDER BY issued_at DESC,id LIMIT 10) x)
  ) INTO result;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.management_customer_matches(p_name text,p_email text,p_phone text,p_exclude uuid)
RETURNS TABLE(id uuid,display_name text,email text,phone text,created_at timestamptz,name_match boolean,email_match boolean,phone_match boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  RETURN QUERY
  WITH input AS (
    SELECT lower(btrim(regexp_replace(coalesce(p_name,''),'[[:space:]]+',' ','g'))) AS n,
           lower(btrim(coalesce(p_email,''))) AS e,
           regexp_replace(regexp_replace(coalesce(p_phone,''),'[^0-9]','','g'),'^1([0-9]{10})$','\1') AS p
  ), matches AS (
    SELECT c.id,c.display_name,c.email,c.phone,c.created_at,
      i.n<>'' AND lower(btrim(regexp_replace(c.display_name,'[[:space:]]+',' ','g')))=i.n AS nm,
      i.e<>'' AND lower(btrim(coalesce(c.email,'')))=i.e AS em,
      length(i.p)>=7 AND regexp_replace(regexp_replace(coalesce(c.phone,''),'[^0-9]','','g'),'^1([0-9]{10})$','\1')=i.p AS pm
    FROM public.customers c CROSS JOIN input i
    WHERE c.archived_at IS NULL AND c.id IS DISTINCT FROM p_exclude
  )
  SELECT m.id,m.display_name,m.email,m.phone,m.created_at,m.nm,m.em,m.pm
  FROM matches m WHERE m.nm OR m.em OR m.pm
  ORDER BY (m.em OR m.pm) DESC,m.created_at,m.id LIMIT 10;
END;
$$;

CREATE OR REPLACE FUNCTION public.management_payment_summary(p_ids uuid[])
RETURNS TABLE(invoice_id uuid,paid_cents bigint,balance_cents bigint)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF coalesce(cardinality(p_ids),0)>25 THEN RAISE EXCEPTION 'Too many invoices requested' USING ERRCODE='22023'; END IF;
  RETURN QUERY
  SELECT d.id,coalesce(sum(p.amount_cents),0)::bigint,d.total_cents-coalesce(sum(p.amount_cents),0)::bigint
  FROM public.management_documents d
  LEFT JOIN public.management_payments p ON p.invoice_id=d.id AND p.reversed_at IS NULL
  WHERE d.id=ANY(p_ids) AND d.document_type='invoice' AND d.status='issued' AND d.total_cents IS NOT NULL
  GROUP BY d.id,d.total_cents;
END;
$$;

CREATE OR REPLACE FUNCTION public.management_record_expense(
  p_id uuid,p_date date,p_category text,p_vendor text,p_description text,p_amount integer,p_tax integer,p_method text,p_reference text,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_id IS NULL OR p_date IS NULL OR p_date<'2000-01-01'::date OR p_date>(now() AT TIME ZONE 'America/Moncton')::date THEN
    RAISE EXCEPTION 'Enter a valid expense date not in the future' USING ERRCODE='22023';
  END IF;
  INSERT INTO public.management_expenses(id,expense_date,category,vendor,description,amount_cents,tax_cents,method,reference,notes,recorded_by)
  VALUES(p_id,p_date,p_category,btrim(p_vendor),btrim(p_description),p_amount,p_tax,p_method,nullif(btrim(p_reference),''),nullif(btrim(p_notes),''),actor)
  ON CONFLICT(id) DO NOTHING;
  IF NOT EXISTS(SELECT 1 FROM public.management_expenses e WHERE e.id=p_id AND e.recorded_by=actor
    AND e.expense_date=p_date AND e.category=p_category AND e.vendor=btrim(p_vendor) AND e.description=btrim(p_description)
    AND e.amount_cents=p_amount AND e.tax_cents IS NOT DISTINCT FROM p_tax AND e.method=p_method
    AND e.reference IS NOT DISTINCT FROM nullif(btrim(p_reference),'') AND e.notes IS NOT DISTINCT FROM nullif(btrim(p_notes),'')
    AND e.voided_at IS NULL) THEN
    RAISE EXCEPTION 'Expense request already used' USING ERRCODE='22023';
  END IF;
  RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.management_void_expense(p_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 300 THEN
    RAISE EXCEPTION 'Enter a correction reason' USING ERRCODE='22023';
  END IF;
  UPDATE public.management_expenses SET voided_at=now(),voided_by=actor,void_reason=btrim(p_reason)
  WHERE id=p_id AND voided_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expense not found or already voided' USING ERRCODE='22023'; END IF;
  RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.management_expense_month(p_month date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb; next_month date;
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_month IS NULL OR p_month< '2000-01-01'::date OR p_month>date_trunc('month',now() AT TIME ZONE 'America/Moncton')::date OR extract(day FROM p_month)<>1 THEN
    RAISE EXCEPTION 'Invalid month' USING ERRCODE='22023';
  END IF;
  next_month := (p_month+interval '1 month')::date;
  WITH selected AS (
    SELECT id,expense_date,category,vendor,description,amount_cents,tax_cents,method,reference,notes,created_at,voided_at,void_reason
    FROM public.management_expenses WHERE expense_date>=p_month AND expense_date<next_month
  )
  SELECT jsonb_build_object(
    'month',p_month,
    'count',(SELECT count(*) FROM selected),
    'active_count',(SELECT count(*) FROM selected WHERE voided_at IS NULL),
    'expense_cents',(SELECT coalesce(sum(amount_cents),0) FROM selected WHERE voided_at IS NULL),
    'received_cents',(SELECT coalesce(sum(p.amount_cents),0) FROM public.management_payments p
        JOIN public.management_documents d ON d.id=p.invoice_id
        WHERE p.paid_on>=p_month AND p.paid_on<next_month AND p.reversed_at IS NULL AND d.document_type='invoice' AND d.status='issued'),
    'categories',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.total_cents DESC,t.category),'[]'::jsonb)
      FROM (SELECT category,sum(amount_cents) AS total_cents FROM selected WHERE voided_at IS NULL GROUP BY category) t),
    'rows',(SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.expense_date DESC,t.created_at DESC,t.id),'[]'::jsonb)
      FROM (SELECT * FROM selected ORDER BY expense_date DESC,created_at DESC,id LIMIT 500) t)
  ) INTO result;
  RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.management_intake_enquiry(
  p_lead uuid, p_customer uuid, p_vehicle uuid, p_add_vehicle boolean, p_confirm_duplicate boolean, p_contact_type text
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  l public.leads%ROWTYPE;
  c uuid;
  v uuid;
  y integer;
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  -- Serializes any repeated intake of the same enquiry. The unique lead link
  -- also protects against concurrent manual linking; a failed link rolls back all inserts.
  SELECT * INTO l FROM public.leads WHERE id=p_lead FOR UPDATE;
  IF NOT FOUND OR l.status='archived' THEN
    RAISE EXCEPTION 'Enquiry missing or archived' USING ERRCODE='22023';
  END IF;
  IF EXISTS(SELECT 1 FROM public.lead_customer_links WHERE lead_id=p_lead) THEN
    RAISE EXCEPTION 'Enquiry already linked' USING ERRCODE='23505';
  END IF;
  IF coalesce(p_add_vehicle,false) AND p_vehicle IS NOT NULL THEN
    RAISE EXCEPTION 'Choose an existing vehicle or add a vehicle, not both' USING ERRCODE='22023';
  END IF;
  IF p_customer IS NULL THEN
    IF p_vehicle IS NOT NULL OR p_contact_type IS NULL OR p_contact_type NOT IN ('individual','commercial') THEN
      RAISE EXCEPTION 'Invalid new customer selection' USING ERRCODE='22023';
    END IF;
    IF NOT coalesce(p_confirm_duplicate,false) AND EXISTS(
      SELECT 1 FROM public.management_customer_matches(l.full_name,l.email,l.phone,NULL)
    ) THEN
      RAISE EXCEPTION 'Review possible duplicate customers' USING ERRCODE='23505';
    END IF;
    INSERT INTO public.customers(display_name,contact_type,email,phone)
      VALUES(btrim(l.full_name),p_contact_type,nullif(btrim(l.email),''),nullif(btrim(l.phone),''))
      RETURNING id INTO c;
  ELSE
    SELECT id INTO c FROM public.customers WHERE id=p_customer AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Active customer not found' USING ERRCODE='22023'; END IF;
  END IF;
  IF p_vehicle IS NOT NULL THEN
    SELECT id INTO v FROM public.vehicles WHERE id=p_vehicle AND customer_id=c AND archived_at IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Vehicle does not belong to selected active customer' USING ERRCODE='22023'; END IF;
  ELSIF coalesce(p_add_vehicle,false) THEN
    IF nullif(btrim(l.vehicle_make),'') IS NULL OR nullif(btrim(l.vehicle_model),'') IS NULL THEN
      RAISE EXCEPTION 'Vehicle make and model are needed; link without a vehicle or add it manually' USING ERRCODE='22023';
    END IF;
    IF btrim(coalesce(l.vehicle_year,'')) ~ '^[0-9]{4}$' THEN
      y:=btrim(l.vehicle_year)::integer;
      IF y NOT BETWEEN 1900 AND 2100 THEN y:=NULL; END IF;
    END IF;
    INSERT INTO public.vehicles(customer_id,make,model,model_year,color)
      VALUES(c,btrim(l.vehicle_make),btrim(l.vehicle_model),y,nullif(btrim(l.vehicle_color),''))
      RETURNING id INTO v;
  END IF;
  INSERT INTO public.lead_customer_links(lead_id,customer_id,vehicle_id) VALUES(p_lead,c,v);
  -- Never confirm a booking, set lead status, send notifications or create billing.
  RETURN c;
END $$;

CREATE OR REPLACE FUNCTION public.management_save_availability_month(
  p_month date,p_days jsonb,p_expected_revision uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE next_month date; total integer; d jsonb; rev uuid:=gen_random_uuid(); actor uuid:=auth.uid();
BEGIN
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_month IS NULL OR p_month NOT BETWEEN '2000-01-01' AND '2099-12-01' OR EXTRACT(day FROM p_month)<>1 THEN
    RAISE EXCEPTION 'Invalid month' USING ERRCODE='22023';
  END IF;
  next_month:=(p_month+interval '1 month')::date; total:=next_month-p_month;
  IF p_days IS NULL OR jsonb_typeof(p_days)<>'array' THEN RAISE EXCEPTION 'Invalid day list' USING ERRCODE='22023'; END IF;
  IF jsonb_array_length(p_days)<>total THEN RAISE EXCEPTION 'Every day of the month must be included' USING ERRCODE='22023'; END IF;
  FOR d IN SELECT value FROM jsonb_array_elements(p_days) LOOP
    IF jsonb_typeof(d)<>'object' OR NOT (d ?& ARRAY['date','shift','available','opens','closes'])
      OR d-ARRAY['date','shift','available','opens','closes']<>'{}'::jsonb
      OR jsonb_typeof(d->'date')<>'string' OR jsonb_typeof(d->'shift')<>'string'
      OR (d->>'shift') NOT IN ('day','night','float','off')
      OR jsonb_typeof(d->'available')<>'boolean' THEN
      RAISE EXCEPTION 'Invalid day record' USING ERRCODE='22023';
    END IF;
    IF NOT EXISTS(SELECT 1 FROM generate_series(0,total-1) AS g(i) WHERE to_char(p_month+g.i,'YYYY-MM-DD')=d->>'date') THEN
      RAISE EXCEPTION 'Date outside selected month' USING ERRCODE='22023';
    END IF;
    IF (d->>'available')='true' THEN
      IF jsonb_typeof(d->'opens')<>'string' OR jsonb_typeof(d->'closes')<>'string'
        OR (d->>'opens') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        OR (d->>'closes') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        OR (d->>'opens') >= (d->>'closes') THEN
        RAISE EXCEPTION 'Invalid availability hours' USING ERRCODE='22023';
      END IF;
    ELSIF jsonb_typeof(d->'opens')<>'null' OR jsonb_typeof(d->'closes')<>'null' THEN
      RAISE EXCEPTION 'Blocked days must not have opening hours' USING ERRCODE='22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT value->>'date') FROM jsonb_array_elements(p_days))<>total THEN
    RAISE EXCEPTION 'Repeated or missing date' USING ERRCODE='22023';
  END IF;
  -- Serialize calendar changes and new or moved reservations. Existing jobs are not changed.
  PERFORM pg_advisory_xact_lock(68120412::bigint);
  IF p_expected_revision IS NULL THEN
    INSERT INTO public.management_availability_months(month,days,revision,updated_by)
    VALUES(p_month,p_days,rev,actor) ON CONFLICT(month) DO NOTHING;
  ELSE
    UPDATE public.management_availability_months SET days=p_days,revision=rev,updated_by=actor,updated_at=now()
    WHERE month=p_month AND revision=p_expected_revision;
  END IF;
  IF NOT FOUND THEN RAISE EXCEPTION 'Schedule changed; reload and review before replacing it' USING ERRCODE='40001'; END IF;
  RETURN rev;
END $$;

CREATE OR REPLACE FUNCTION public.management_require_overlap_approval()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE requested boolean:=coalesce(NEW.manual_overlap_requested,false); actor uuid:=auth.uid(); overlap_exists boolean;
BEGIN
  NEW.manual_overlap_requested:=false;
  NEW.manual_overlap_approved:=false;
  IF requested AND (actor IS NULL OR public.management_has_access() IS DISTINCT FROM true) THEN
    RAISE EXCEPTION 'Administrator approval is required' USING ERRCODE='42501';
  END IF;
  -- All booking changes obtain the same lock. Use fresh READ COMMITTED snapshots
  -- after the lock; disallow stronger snapshot isolation for appointment mutations.
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'Booking changes require read committed isolation' USING ERRCODE='25001';
  END IF;
  PERFORM pg_advisory_xact_lock(68120412::bigint);
  IF NEW.status NOT IN ('scheduled','confirmed','in_progress','completed') THEN
    IF TG_OP='UPDATE' THEN NEW.manual_overlap_approved:=OLD.manual_overlap_approved; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.status IN ('scheduled','confirmed','in_progress','completed')
      AND NEW.starts_at=OLD.starts_at AND NEW.ends_at=OLD.ends_at AND NEW.vehicle_id=OLD.vehicle_id
      AND NEW.customer_id=OLD.customer_id THEN
      -- Preserve the recorded decision on notes and unchanged active status edits.
      NEW.manual_overlap_approved:=OLD.manual_overlap_approved;
      RETURN NEW;
    END IF;
  END IF;
  IF NEW.ends_at<=NEW.starts_at THEN RETURN NEW; END IF;
  IF EXISTS(
    SELECT 1 FROM public.appointments a
    WHERE a.id<>NEW.id AND a.vehicle_id=NEW.vehicle_id AND a.status IN ('scheduled','confirmed','in_progress','completed')
      AND tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')
  ) THEN
    RAISE EXCEPTION 'This vehicle already has an overlapping appointment. Edit its existing booking instead.' USING ERRCODE='23P01';
  END IF;
  SELECT EXISTS(
    SELECT 1 FROM public.appointments a
    WHERE a.id<>NEW.id AND a.status IN ('scheduled','confirmed','in_progress','completed')
      AND tstzrange(a.starts_at,a.ends_at,'[)') && tstzrange(NEW.starts_at,NEW.ends_at,'[)')
  ) INTO overlap_exists;
  IF overlap_exists AND NOT requested THEN
    RAISE EXCEPTION 'This appointment overlaps another booking. Review the schedule and explicitly approve a manual overlap.' USING ERRCODE='23P01';
  END IF;
  NEW.manual_overlap_approved:=overlap_exists;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.management_protect_manual_enquiry_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.source IN ('facebook-manual-local-test','phone-manual-local-test') THEN
    IF TG_OP='UPDATE' AND NEW.source IS NOT DISTINCT FROM OLD.source THEN RETURN NEW; END IF;
    IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Admin access required for staff enquiries' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE OR REPLACE FUNCTION public.management_create_manual_enquiry(p_id uuid,p jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
DECLARE src text; nm text; em text; ph text; yr text; mk text; mdl text; clr text; svc text;
        dt date; tm text; note text; existing public.leads%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
   RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
 END IF;
 IF p_id IS NULL OR p IS NULL OR jsonb_typeof(p)<>'object' OR
    (p-ARRAY['source','name','email','phone','year','make','model','color','service','date','time','notes'])<>'{}'::jsonb OR
    EXISTS(SELECT 1 FROM jsonb_each(p) e WHERE jsonb_typeof(e.value) NOT IN ('string','null')) THEN
   RAISE EXCEPTION 'Invalid enquiry fields' USING ERRCODE='22023';
 END IF;
 src:=p->>'source'; nm:=btrim(coalesce(p->>'name','')); em:=lower(btrim(coalesce(p->>'email','')));
 ph:=regexp_replace(coalesce(p->>'phone',''),'[^0-9]','','g');
 yr:=nullif(btrim(p->>'year'),''); mk:=nullif(btrim(p->>'make'),''); mdl:=nullif(btrim(p->>'model'),'');
 clr:=nullif(btrim(p->>'color'),''); svc:=nullif(btrim(p->>'service'),''); note:=nullif(btrim(p->>'notes'),'');
 tm:=nullif(btrim(p->>'time'),'');
 IF src IS NULL OR src NOT IN ('facebook-manual-local-test','phone-manual-local-test')
    OR nm<>(CASE WHEN src='facebook-manual-local-test' THEN 'Facebook Preview' ELSE 'Phone Preview' END)
    OR (em<>'' AND (length(em)>320 OR em !~ '^[^ @]+@example\.invalid$'))
    OR (ph<>'' AND ph !~ '^50655501[0-9]{2}$') THEN
   RAISE EXCEPTION 'Local preview only: use fictional name and optional fictional contact details' USING ERRCODE='22023';
 END IF;
 IF (yr IS NOT NULL AND yr !~ '^(19[0-9]{2}|20[0-9]{2}|2100)$') OR
    length(mk)>100 OR length(mdl)>100 OR length(clr)>80 OR svc IS NULL OR length(svc)>300 OR length(note)>2000
    OR (tm IS NOT NULL AND tm !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') THEN
   RAISE EXCEPTION 'Review vehicle, service, time and notes' USING ERRCODE='22023';
 END IF;
 IF nullif(btrim(p->>'date'),'') IS NOT NULL THEN
   IF (p->>'date') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' THEN RAISE EXCEPTION 'Use an exact date' USING ERRCODE='22023'; END IF;
   dt:=(p->>'date')::date;
   IF dt NOT BETWEEN '2000-01-01' AND '2099-12-31' THEN RAISE EXCEPTION 'Date out of range' USING ERRCODE='22023'; END IF;
 END IF;
 IF tm IS NOT NULL AND dt IS NULL THEN RAISE EXCEPTION 'Choose a date for the preferred time' USING ERRCODE='22023'; END IF;
 INSERT INTO public.leads(id,full_name,email,phone,vehicle_year,vehicle_make,vehicle_model,vehicle_color,
     services,condition_notes,preferred_date,preferred_time,source,status)
 VALUES(p_id,nm,em,ph,yr,mk,mdl,clr,ARRAY[svc],note,dt,tm,src,'new')
 ON CONFLICT(id) DO NOTHING;
 SELECT * INTO existing FROM public.leads WHERE id=p_id;
 IF NOT FOUND OR existing.source IS DISTINCT FROM src OR existing.full_name IS DISTINCT FROM nm
   OR existing.email IS DISTINCT FROM em OR existing.phone IS DISTINCT FROM ph OR existing.vehicle_year IS DISTINCT FROM yr
   OR existing.vehicle_make IS DISTINCT FROM mk OR existing.vehicle_model IS DISTINCT FROM mdl OR existing.vehicle_color IS DISTINCT FROM clr
   OR existing.services IS DISTINCT FROM ARRAY[svc] OR existing.condition_notes IS DISTINCT FROM note
   OR existing.preferred_date IS DISTINCT FROM dt OR existing.preferred_time IS DISTINCT FROM tm THEN
   RAISE EXCEPTION 'Request identity already used; review existing enquiries' USING ERRCODE='23505';
 END IF;
 RETURN p_id;
END $$;

CREATE OR REPLACE FUNCTION public.management_save_staff(p_id uuid,p_name text,p_active boolean,p_expected timestamptz)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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
  IF actor IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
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

CREATE OR REPLACE FUNCTION public.management_finance_report(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Moncton')::date;
  first_day date;
  next_year date;
  last_day date;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.management_has_access() IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
  IF p_year IS NULL OR p_year<2000 OR p_year>extract(year FROM today)::integer THEN
    RAISE EXCEPTION 'Choose a valid reporting year' USING ERRCODE='22023';
  END IF;
  first_day:=make_date(p_year,1,1);
  next_year:=make_date(p_year+1,1,1);
  last_day:=least(today,next_year-1);
  WITH months AS (
    SELECT s::date AS month FROM generate_series(first_day::timestamp,date_trunc('month',last_day::timestamp),interval '1 month') s
  ), issued AS (
    SELECT d.id,d.customer_id,d.document_number,d.bill_to_name,d.due_date,d.issued_at,d.total_cents,d.tax_cents,
      c.contact_type
    FROM public.management_documents d JOIN public.customers c ON c.id=d.customer_id
    WHERE d.document_type='invoice' AND d.status='issued'
  ), active_payments AS (
    SELECT p.invoice_id,p.paid_on,p.amount_cents FROM public.management_payments p JOIN issued i ON i.id=p.invoice_id
    WHERE p.reversed_at IS NULL AND p.paid_on<=today
  ), received AS (
    SELECT date_trunc('month',paid_on::timestamp)::date AS month,sum(amount_cents) AS received_cents
    FROM active_payments WHERE paid_on BETWEEN first_day AND last_day GROUP BY 1
  ), invoice_totals AS (
    SELECT date_trunc('month',issued_at AT TIME ZONE 'America/Moncton')::date AS month,
      sum(total_cents) AS billed_cents,sum(tax_cents) AS billed_tax_cents,count(*) AS invoice_count
    FROM issued WHERE issued_at>=(first_day::timestamp AT TIME ZONE 'America/Moncton')
       AND issued_at<((last_day+1)::timestamp AT TIME ZONE 'America/Moncton') GROUP BY 1
  ), expense_categories AS (
    SELECT date_trunc('month',expense_date::timestamp)::date AS month,category,sum(amount_cents) AS total_cents,
      coalesce(sum(tax_cents),0) AS known_tax_cents, count(*) FILTER (WHERE tax_cents IS NULL) AS unknown_tax_count
    FROM public.management_expenses WHERE voided_at IS NULL AND expense_date BETWEEN first_day AND last_day
    GROUP BY 1,2
  ), expense_totals AS (
    SELECT month,sum(total_cents) AS expense_cents,coalesce(sum(total_cents) FILTER (WHERE category='helper_payments'),0) AS helper_cents,
      sum(known_tax_cents) AS known_expense_tax_cents,sum(unknown_tax_count) AS unknown_expense_tax_count,
      jsonb_agg(jsonb_build_object('category',category,'total_cents',total_cents) ORDER BY category) AS categories
    FROM expense_categories GROUP BY month
  ), monthly AS (
    SELECT m.month,coalesce(r.received_cents,0) AS received_cents,coalesce(it.billed_cents,0) AS billed_cents,
      coalesce(it.billed_tax_cents,0) AS billed_tax_cents,coalesce(it.invoice_count,0) AS invoice_count,
      coalesce(e.expense_cents,0) AS expense_cents,coalesce(e.helper_cents,0) AS helper_cents,
      coalesce(e.known_expense_tax_cents,0) AS known_expense_tax_cents,coalesce(e.unknown_expense_tax_count,0) AS unknown_expense_tax_count,
      coalesce(e.categories,'[]'::jsonb) AS categories
    FROM months m LEFT JOIN received r USING(month) LEFT JOIN invoice_totals it USING(month) LEFT JOIN expense_totals e USING(month)
  ), invoice_payments AS (
    SELECT invoice_id,sum(amount_cents) AS paid_cents FROM active_payments GROUP BY invoice_id
  ), balances AS (
    SELECT i.id,i.document_number,i.bill_to_name,i.contact_type,i.due_date,i.total_cents,
      coalesce(p.paid_cents,0) AS paid_cents,
      i.total_cents-coalesce(p.paid_cents,0) AS balance_cents
    FROM issued i LEFT JOIN invoice_payments p ON p.invoice_id=i.id
    WHERE i.total_cents>coalesce(p.paid_cents,0)
  )
  SELECT jsonb_build_object(
    'year',p_year,'today',today,
    'months',(SELECT jsonb_agg(to_jsonb(m) ORDER BY m.month) FROM monthly m),
    'receivables',jsonb_build_object(
      'outstanding_cents',(SELECT coalesce(sum(balance_cents),0) FROM balances),
      'overdue_cents',(SELECT coalesce(sum(balance_cents),0) FROM balances WHERE due_date<today),
      'commercial_cents',(SELECT coalesce(sum(balance_cents),0) FROM balances WHERE contact_type='commercial'),
      'no_due_date_cents',(SELECT coalesce(sum(balance_cents),0) FROM balances WHERE due_date IS NULL),
      'count',(SELECT count(*) FROM balances),
      'overdue_count',(SELECT count(*) FROM balances WHERE due_date<today),
      'rows',(SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.due_date NULLS LAST,x.id),'[]'::jsonb)
        FROM (SELECT * FROM balances ORDER BY due_date NULLS LAST,id LIMIT 50) x)
    )
  ) INTO result;
  RETURN result;
END $$;

-- Audit the known management routines for any remaining direct website-admin checks.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE n.nspname='public' AND p.proname LIKE 'management\_%' ESCAPE '\'
      AND p.proname<>'management_has_access'
      AND p.prosrc ~ 'public[.]has_role') THEN
    RAISE EXCEPTION 'A management routine still has a website-admin-only check';
  END IF;
END $$;
COMMIT;
