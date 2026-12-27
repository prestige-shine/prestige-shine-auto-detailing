-- Isolated local preview only. Read-only helpers; no customer or payment changes.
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
CREATE OR REPLACE FUNCTION public.management_customer_matches(p_name text,p_email text,p_phone text,p_exclude uuid)
RETURNS TABLE(id uuid,display_name text,email text,phone text,created_at timestamptz,name_match boolean,email_match boolean,phone_match boolean)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $$
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_customer_matches(text,text,text,uuid),public.management_payment_summary(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_customer_matches(text,text,text,uuid),public.management_payment_summary(uuid[]) TO authenticated;
COMMIT;
