-- Isolated local preview only. No production migration, real roster or public access.
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads WHERE id <> 'f1000000-0000-4000-8000-000000000010' OR email <> 'preview-intake@example.invalid')
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.management_availability_months (
  month date PRIMARY KEY CHECK(month BETWEEN '2000-01-01' AND '2099-12-01' AND EXTRACT(day FROM month)=1),
  days jsonb NOT NULL CHECK(jsonb_typeof(days)='array' AND jsonb_array_length(days) BETWEEN 28 AND 31),
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL REFERENCES auth.users(id)
);
ALTER TABLE public.management_availability_months ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.management_availability_months FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.management_availability_months TO authenticated;
DROP POLICY IF EXISTS management_availability_admin_read ON public.management_availability_months;
CREATE POLICY management_availability_admin_read ON public.management_availability_months FOR SELECT TO authenticated
  USING(public.has_role((SELECT auth.uid()),'admin'::public.app_role));

CREATE OR REPLACE FUNCTION public.management_save_availability_month(
  p_month date,p_days jsonb,p_expected_revision uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE next_month date; total integer; d jsonb; rev uuid:=gen_random_uuid(); actor uuid:=auth.uid();
BEGIN
  IF actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_save_availability_month(date,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_save_availability_month(date,jsonb,uuid) TO authenticated;
COMMIT;
