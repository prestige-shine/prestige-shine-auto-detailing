-- Phase 12B: owner-controlled capacity. Local synthetic preview only.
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

-- The request is consumed by the trigger; it cannot be persisted or accidentally reused.
-- The approval is a private record of the actual overlapping booking.
ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS manual_overlap_requested boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS manual_overlap_approved boolean NOT NULL DEFAULT false;
ALTER TABLE public.appointments
  DROP CONSTRAINT IF EXISTS appointments_overlap_request_consumed;
ALTER TABLE public.appointments
  ADD CONSTRAINT appointments_overlap_request_consumed CHECK (NOT manual_overlap_requested);

-- Ordinary appointments still have a database exclusion constraint, as a second
-- line of defense. A trigger serialized with booking/roster writes checks ALL
-- reservations, including previously approved overlaps.
ALTER TABLE public.appointments DROP CONSTRAINT IF EXISTS appointments_no_overlap;
ALTER TABLE public.appointments ADD CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
  tstzrange(starts_at,ends_at,'[)') WITH &&
) WHERE (status IN ('scheduled','confirmed','in_progress','completed') AND NOT manual_overlap_approved);
CREATE INDEX IF NOT EXISTS appointments_all_reserved_ranges ON public.appointments
  USING gist (tstzrange(starts_at,ends_at,'[)'))
  WHERE status IN ('scheduled','confirmed','in_progress','completed');

CREATE OR REPLACE FUNCTION public.management_require_overlap_approval()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE requested boolean:=coalesce(NEW.manual_overlap_requested,false); actor uuid:=auth.uid(); overlap_exists boolean;
BEGIN
  NEW.manual_overlap_requested:=false;
  NEW.manual_overlap_approved:=false;
  IF requested AND (actor IS NULL OR public.has_role(actor,'admin'::public.app_role) IS DISTINCT FROM true) THEN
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
REVOKE ALL ON FUNCTION public.management_require_overlap_approval() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS management_booking_overlap ON public.appointments;
CREATE TRIGGER management_booking_overlap BEFORE INSERT OR UPDATE ON public.appointments
FOR EACH ROW EXECUTE FUNCTION public.management_require_overlap_approval();

-- Website policy: a reserved job closes the ENTIRE shop-local date, regardless
-- of available hours. All covered dates of multiday jobs close. Only when every
-- reservation on that date is released (cancelled/no-show) may it reopen.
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
  FROM work w WHERE w.e-w.b>=make_interval(mins=>p_min_minutes)
  ORDER BY w.d,w.b;
END $$;
REVOKE ALL ON FUNCTION public.management_public_booking_windows(date,integer,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_public_booking_windows(date,integer,integer) TO anon,authenticated;
COMMIT;
