-- Local synthetic preview only. No production deployment.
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
REVOKE ALL ON FUNCTION public.management_save_availability_month(date,jsonb,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_save_availability_month(date,jsonb,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.management_enforce_booking_availability()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE shop_start timestamp; shop_end timestamp; d date; last_day date; plan jsonb; h jsonb; op time; cl time;
BEGIN
  -- Allow cancellation, completion and unchanged existing reservations, even if an imported
  -- roster later conflicts. Existing jobs and historical records are never moved or deleted.
  IF NEW.status NOT IN ('scheduled','confirmed','in_progress') THEN RETURN NEW; END IF;
  IF TG_OP='UPDATE' THEN
    IF OLD.status IN ('scheduled','confirmed','in_progress') AND
      NEW.starts_at=OLD.starts_at AND NEW.ends_at=OLD.ends_at THEN RETURN NEW; END IF;
  END IF;
  IF NEW.ends_at<=NEW.starts_at THEN RETURN NEW; END IF; -- existing check constraint rejects this
  shop_start:=NEW.starts_at AT TIME ZONE 'America/Moncton';
  shop_end:=NEW.ends_at AT TIME ZONE 'America/Moncton';
  d:=shop_start::date; last_day:=shop_end::date;
  IF last_day-d>31 THEN RAISE EXCEPTION 'Reservation is too long for this calendar' USING ERRCODE='23514'; END IF;
  PERFORM pg_advisory_xact_lock(68120412::bigint);
  WHILE d<=last_day LOOP
    SELECT days INTO plan FROM public.management_availability_months WHERE month=date_trunc('month',d)::date;
    IF NOT FOUND THEN RAISE EXCEPTION 'No availability saved for this date. Import and review the month first.' USING ERRCODE='23514'; END IF;
    SELECT value INTO h FROM jsonb_array_elements(plan) WHERE value->>'date'=to_char(d,'YYYY-MM-DD');
    IF NOT FOUND OR (h->>'available') IS DISTINCT FROM 'true' THEN
      RAISE EXCEPTION 'This date is unavailable. Choose an open date or review your availability.' USING ERRCODE='23514';
    END IF;
    op:=(h->>'opens')::time; cl:=(h->>'closes')::time;
    -- Multi-day jobs reserve the single bay continuously. The first/last working times
    -- must fit, and all included calendar days must be available.
    IF (d=shop_start::date AND (shop_start::time<op OR shop_start::time>=cl))
      OR (d=shop_end::date AND (shop_end::time<=op OR shop_end::time>cl)) THEN
      RAISE EXCEPTION 'The reservation is outside the saved availability hours.' USING ERRCODE='23514';
    END IF;
    d:=d+1;
  END LOOP;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.management_enforce_booking_availability() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS management_booking_availability ON public.appointments;
CREATE TRIGGER management_booking_availability BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.management_enforce_booking_availability();

-- A read-only projection for public booking requests; never exposes work shift labels,
-- names, addresses, customer details, booking IDs, or private notes.
CREATE OR REPLACE FUNCTION public.management_public_booking_windows(
  p_from date,p_days integer,p_min_minutes integer
) RETURNS TABLE(available_date date,opens text,closes text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/Moncton')::date;
BEGIN
  IF p_from IS NULL OR p_days IS NULL OR p_min_minutes IS NULL OR
    p_from<today-31 OR p_from>today+730 OR p_days NOT BETWEEN 1 AND 31 OR
    p_min_minutes NOT BETWEEN 15 AND 720 THEN
    RAISE EXCEPTION 'Invalid availability range' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH dates AS (
    SELECT p_from+i AS d FROM generate_series(0,p_days-1) AS g(i)
    WHERE p_from+i>=today AND p_from+i<=today+730
  ), avail AS (
    SELECT dates.d, (dates.d+(h.value->>'opens')::time) AT TIME ZONE 'America/Moncton' AS begins,
      (dates.d+(h.value->>'closes')::time) AT TIME ZONE 'America/Moncton' AS ends
    FROM dates JOIN public.management_availability_months m ON m.month=date_trunc('month',dates.d)::date
    CROSS JOIN LATERAL jsonb_array_elements(m.days) h
    WHERE h.value->>'date'=to_char(dates.d,'YYYY-MM-DD') AND h.value->>'available'='true'
  ), work AS (
    SELECT d,greatest(begins,date_trunc('minute',now())+interval '1 minute') AS begins,ends
    FROM avail WHERE ends>greatest(begins,date_trunc('minute',now())+interval '1 minute')
  ), span AS (
    SELECT d,tstzrange(begins,ends,'[)') AS w FROM work
  ), remaining AS (
    SELECT s.d,unnest(
      tstzmultirange(s.w)-coalesce((
        SELECT range_agg(tstzrange(a.starts_at,a.ends_at,'[)')*s.w)
        FROM public.appointments a WHERE a.status IN ('scheduled','confirmed','in_progress','completed')
          AND tstzrange(a.starts_at,a.ends_at,'[)') && s.w
      ),'{}'::tstzmultirange)
    ) AS free FROM span s
  ), normalized AS (
    SELECT r.d,date_trunc('minute',lower(r.free))+
      CASE WHEN lower(r.free)>date_trunc('minute',lower(r.free)) THEN interval '1 minute'
        ELSE interval '0 minute' END AS b,
      date_trunc('minute',upper(r.free)) AS e
    FROM remaining r
  )
  SELECT n.d,to_char(n.b AT TIME ZONE 'America/Moncton','HH24:MI'),
    to_char(n.e AT TIME ZONE 'America/Moncton','HH24:MI')
  FROM normalized n WHERE n.e-n.b>=make_interval(mins=>p_min_minutes)
  ORDER BY n.d,n.b;
END $$;
REVOKE ALL ON FUNCTION public.management_public_booking_windows(date,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_public_booking_windows(date,integer,integer) TO anon,authenticated;
COMMIT;
