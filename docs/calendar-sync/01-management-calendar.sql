-- Run ONLY in Prestige Shine Management Canada (qkiefjwsbelryrwszqgi).
-- Additive, read-only public availability endpoint. No tables, policies, or booking writes changed.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DO $$
BEGIN
  IF to_regclass('public.management_owner_access') IS NULL OR
     to_regclass('public.management_availability_months') IS NULL OR
     to_regclass('public.appointments') IS NULL OR
     to_regprocedure('public.management_public_booking_windows(date,integer,integer)') IS NULL THEN
    RAISE EXCEPTION 'Wrong project: use Prestige Shine Management Canada only';
  END IF;
END $$;

CREATE FUNCTION public.management_website_calendar(p_from date, p_days integer)
RETURNS TABLE(available_date date, opens text, closes text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE today date := (now() AT TIME ZONE 'America/Moncton')::date;
BEGIN
  IF p_from IS NULL OR p_days IS NULL OR p_days NOT BETWEEN 1 AND 31 OR
     p_from < today - 31 OR p_from > today + 180 THEN
    RAISE EXCEPTION 'Invalid availability range' USING ERRCODE='22023';
  END IF;
  RETURN QUERY
  WITH dates AS (
    SELECT p_from+i AS d FROM pg_catalog.generate_series(0,p_days-1) AS g(i)
    WHERE p_from+i >= today AND p_from+i <= today+180
  ), avail AS (
    SELECT dates.d,
      (dates.d+(h.value->>'opens')::time) AT TIME ZONE 'America/Moncton' AS begins,
      (dates.d+(h.value->>'closes')::time) AT TIME ZONE 'America/Moncton' AS ends
    FROM dates
    JOIN public.management_availability_months m ON m.month=date_trunc('month',dates.d)::date
    CROSS JOIN LATERAL jsonb_array_elements(m.days) h
    WHERE h.value->>'date'=to_char(dates.d,'YYYY-MM-DD') AND h.value->>'available'='true'
      AND NOT EXISTS (
        SELECT 1 FROM public.appointments a
        WHERE a.status IN ('scheduled','confirmed','in_progress','completed')
          AND tstzrange(a.starts_at,a.ends_at,'[)') &&
            tstzrange(dates.d::timestamp AT TIME ZONE 'America/Moncton',
                       (dates.d+1)::timestamp AT TIME ZONE 'America/Moncton','[)')
      )
  ), work AS (
    SELECT d,greatest(begins,date_trunc('minute',now())+interval '1 minute') AS b,ends AS e
    FROM avail
  )
  SELECT w.d,to_char(w.b AT TIME ZONE 'America/Moncton','HH24:MI'),
    to_char(w.e AT TIME ZONE 'America/Moncton','HH24:MI')
  FROM work w WHERE w.e-w.b>=interval '30 minutes'
  ORDER BY w.d,w.b;
END $$;
-- Deliberately expose only the narrow result above, never raw schedule/customer rows.
REVOKE ALL ON FUNCTION public.management_website_calendar(date,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_website_calendar(date,integer) TO anon;
COMMIT;
