-- Local synthetic preview only. Review separately before any production migration.
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads)
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name <> 'John Test')
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.management_expenses (
  id uuid PRIMARY KEY,
  expense_date date NOT NULL,
  category text NOT NULL CHECK(category IN ('supplies','equipment','helper_payments','propane','electricity','advertising','maintenance','insurance','software','vehicle','other')),
  vendor text NOT NULL CHECK(length(btrim(vendor)) BETWEEN 1 AND 200),
  description text NOT NULL CHECK(length(btrim(description)) BETWEEN 1 AND 300),
  amount_cents integer NOT NULL CHECK(amount_cents BETWEEN 1 AND 100000000),
  tax_cents integer CHECK(tax_cents BETWEEN 0 AND amount_cents),
  method text NOT NULL CHECK(method IN ('cash','e_transfer','cheque','card','other')),
  reference text CHECK(length(reference)<=200),
  notes text CHECK(length(notes)<=2000),
  recorded_by uuid NOT NULL REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  voided_at timestamptz,
  voided_by uuid REFERENCES auth.users(id),
  void_reason text CHECK(length(btrim(void_reason)) BETWEEN 1 AND 300),
  CHECK ((voided_at IS NULL AND voided_by IS NULL AND void_reason IS NULL)
      OR (voided_at IS NOT NULL AND voided_by IS NOT NULL AND void_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS management_expenses_date_idx ON public.management_expenses(expense_date DESC,created_at DESC,id);
ALTER TABLE public.management_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.management_expenses FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.management_expenses TO authenticated;
DROP POLICY IF EXISTS management_expense_admin_read ON public.management_expenses;
CREATE POLICY management_expense_admin_read ON public.management_expenses FOR SELECT TO authenticated
  USING(public.has_role((SELECT auth.uid()),'admin'::public.app_role));
CREATE OR REPLACE FUNCTION public.management_record_expense(
  p_id uuid,p_date date,p_category text,p_vendor text,p_description text,p_amount integer,p_tax integer,p_method text,p_reference text,p_notes text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid := auth.uid();
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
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
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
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
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_record_expense(uuid,date,text,text,text,integer,integer,text,text,text),public.management_void_expense(uuid,text),public.management_expense_month(date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_record_expense(uuid,date,text,text,text,integer,integer,text,text,text),public.management_void_expense(uuid,text),public.management_expense_month(date) TO authenticated;
COMMIT;
