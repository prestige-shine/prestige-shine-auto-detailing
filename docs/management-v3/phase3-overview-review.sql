-- Local test only. Read-only overview; deliberately not in production migrations.
BEGIN;
CREATE OR REPLACE FUNCTION public.management_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=''
AS $$
DECLARE
  today date := (now() AT TIME ZONE 'America/Moncton')::date;
  month_start date := date_trunc('month', today::timestamp)::date;
  window_end timestamptz := ((today + 7)::timestamp AT TIME ZONE 'America/Moncton');
  result jsonb;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_overview() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_overview() TO authenticated;
COMMIT;
