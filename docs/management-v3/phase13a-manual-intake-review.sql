-- Phase 13A: manual enquiry intake, local synthetic preview only.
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


-- Public website inserts remain unchanged. Only an authorized admin may mark a
-- lead as staff-entered, even when the public intake policy allows inserts.
CREATE OR REPLACE FUNCTION public.management_protect_manual_enquiry_source()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.source IN ('facebook-manual-local-test','phone-manual-local-test') THEN
    IF TG_OP='UPDATE' AND NEW.source IS NOT DISTINCT FROM OLD.source THEN RETURN NEW; END IF;
    IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'Admin access required for staff enquiries' USING ERRCODE='42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.management_protect_manual_enquiry_source() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS management_manual_enquiry_source ON public.leads;
CREATE TRIGGER management_manual_enquiry_source BEFORE INSERT OR UPDATE OF source ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.management_protect_manual_enquiry_source();

-- The existing lead storage has required string fields for email and phone.
-- Missing contact information is stored as an empty string, not fabricated.
-- The local RPC never creates appointments, customers, quotes or notifications.
CREATE OR REPLACE FUNCTION public.management_create_manual_enquiry(p_id uuid,p jsonb)
RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
DECLARE src text; nm text; em text; ph text; yr text; mk text; mdl text; clr text; svc text;
        dt date; tm text; note text; existing public.leads%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_create_manual_enquiry(uuid,jsonb) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_create_manual_enquiry(uuid,jsonb) TO authenticated;
COMMIT;
