-- Phase 16A: financial reporting, local synthetic preview only.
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


-- A read-only snapshot built from existing audited invoice/payment/expense records.
-- Figures are gross CAD, not profit or a statutory tax report. Helper payments
-- are a subset of Expenses and are never subtracted a second time.
CREATE OR REPLACE FUNCTION public.management_finance_report(p_year integer)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Moncton')::date;
  first_day date;
  next_year date;
  last_day date;
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_finance_report(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_finance_report(integer) TO authenticated;
COMMIT;
