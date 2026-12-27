-- Local synthetic preview only. Not a production migration.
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

CREATE OR REPLACE FUNCTION public.management_intake_enquiry(
  p_lead uuid, p_customer uuid, p_vehicle uuid, p_add_vehicle boolean, p_confirm_duplicate boolean, p_contact_type text
) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
DECLARE
  l public.leads%ROWTYPE;
  c uuid;
  v uuid;
  y integer;
BEGIN
  IF auth.uid() IS NULL OR public.has_role(auth.uid(),'admin'::public.app_role) IS DISTINCT FROM true THEN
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
REVOKE ALL ON FUNCTION public.management_intake_enquiry(uuid,uuid,uuid,boolean,boolean,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_intake_enquiry(uuid,uuid,uuid,boolean,boolean,text) TO authenticated;
COMMIT;
