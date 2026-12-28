-- Phase 15: multi-vehicle commercial billing, local synthetic preview only.
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads WHERE (
      (id='f1000000-0000-4000-8000-000000000010' AND email='preview-intake@example.invalid')
      OR (full_name='Website Preview' AND email='website-preview@example.invalid' AND source='local-test')
      OR (full_name IN ('Facebook Preview','Phone Preview') AND source IN ('facebook-manual-local-test','phone-manual-local-test') AND (email='' OR email LIKE '%@example.invalid'))
    ) IS NOT TRUE)
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview','Fleet Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name NOT IN ('John Test','Taylor Preview','Website Preview','Facebook Preview','Phone Preview','Fleet Preview')) THEN
    RAISE EXCEPTION 'Refusing to install outside expected fictional local database';
  END IF;
END $$;


-- Existing rows have no line assignments. This adds an indexable, trigger-maintained
-- history field without modifying their financial data or historical snapshots.
ALTER TABLE public.management_documents ADD COLUMN IF NOT EXISTS line_vehicle_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[];
CREATE INDEX IF NOT EXISTS management_documents_line_vehicles_idx
  ON public.management_documents USING gin(line_vehicle_ids);

CREATE OR REPLACE FUNCTION public.management_calculate_document()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$
DECLARE
  item jsonb;
  qty numeric;
  price numeric;
  subtotal bigint := 0;
  line_vehicle uuid;
BEGIN
  NEW.line_vehicle_ids := ARRAY[]::uuid[];
  IF jsonb_typeof(NEW.items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Enter between 1 and 50 line items' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(NEW.items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Enter between 1 and 50 line items' USING ERRCODE='22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.items) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'description') IS DISTINCT FROM 'string'
      OR length(btrim(item->>'description')) NOT BETWEEN 1 AND 300
      OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
      OR jsonb_typeof(item->'unit_cents') IS DISTINCT FROM 'number'
      OR (item - ARRAY['description','quantity','unit_cents','vehicle_id','vehicle_label']) <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid line item' USING ERRCODE='22023';
    END IF;
    IF item ? 'vehicle_id' OR item ? 'vehicle_label' THEN
      IF NEW.vehicle_id IS NOT NULL OR jsonb_typeof(item->'vehicle_id') IS DISTINCT FROM 'string'
        OR jsonb_typeof(item->'vehicle_label') IS DISTINCT FROM 'string'
        OR length(btrim(item->>'vehicle_label')) NOT BETWEEN 1 AND 400 THEN
        RAISE EXCEPTION 'Invalid line vehicle' USING ERRCODE='22023';
      END IF;
      BEGIN
        line_vehicle := (item->>'vehicle_id')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Invalid line vehicle' USING ERRCODE='22023';
      END;
      IF NOT line_vehicle = ANY(NEW.line_vehicle_ids) THEN
        NEW.line_vehicle_ids := array_append(NEW.line_vehicle_ids,line_vehicle);
      END IF;
    END IF;
    qty := (item->>'quantity')::numeric;
    price := (item->>'unit_cents')::numeric;
    IF qty <> trunc(qty) OR qty NOT BETWEEN 1 AND 1000 OR
       price <> trunc(price) OR price NOT BETWEEN 0 AND 100000000 THEN
      RAISE EXCEPTION 'Invalid line item quantity or price' USING ERRCODE='22023';
    END IF;
    subtotal := subtotal + (qty*price)::bigint;
    IF subtotal > 100000000 THEN RAISE EXCEPTION 'Document total exceeds limit' USING ERRCODE='22023'; END IF;
  END LOOP;
  NEW.subtotal_cents := subtotal;
  IF NEW.discount_cents NOT BETWEEN 0 AND subtotal THEN RAISE EXCEPTION 'Invalid discount' USING ERRCODE='22023'; END IF;
  IF NEW.tax_bps IS NULL THEN
    NEW.tax_cents := NULL; NEW.total_cents := NULL;
  ELSE
    NEW.tax_cents := round((subtotal-NEW.discount_cents)::numeric * NEW.tax_bps / 10000)::bigint;
    NEW.total_cents := subtotal-NEW.discount_cents+NEW.tax_cents;
    IF NEW.total_cents > 100000000 THEN RAISE EXCEPTION 'Document total exceeds limit' USING ERRCODE='22023'; END IF;
  END IF;
  IF NEW.status NOT IN ('draft','void') AND (NEW.tax_bps IS NULL OR NEW.total_cents IS NULL OR NEW.issued_at IS NULL) THEN
    RAISE EXCEPTION 'Confirm tax and issue date first' USING ERRCODE='22023';
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE FUNCTION public.management_save_document(
  p_id uuid, p_type text, p_customer_id uuid, p_vehicle_id uuid, p_items jsonb,
  p_discount_cents bigint, p_tax_bps integer, p_notes text, p_due_date date
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE
  c public.customers%ROWTYPE;
  v public.vehicles%ROWTYPE;
  d public.management_documents%ROWTYPE;
  new_number text;
  label text;
  item jsonb;
  normalized jsonb := '[]'::jsonb;
  line_vehicle uuid;
BEGIN
  PERFORM public.management_billing_admin();
  IF p_type NOT IN ('quote','invoice') OR p_type IS NULL THEN RAISE EXCEPTION 'Invalid document type' USING ERRCODE='22023'; END IF;
  SELECT * INTO STRICT c FROM public.customers WHERE id=p_customer_id AND archived_at IS NULL;
  IF p_id IS NOT NULL THEN
    SELECT * INTO STRICT d FROM public.management_documents WHERE id=p_id FOR UPDATE;
    IF d.status <> 'draft' OR d.document_type <> p_type OR d.customer_id <> p_customer_id THEN
      RAISE EXCEPTION 'Only a draft can be edited' USING ERRCODE='22023';
    END IF;
    IF d.source_quote_id IS NOT NULL THEN
      IF d.vehicle_id IS DISTINCT FROM p_vehicle_id OR d.items IS DISTINCT FROM p_items OR
         d.discount_cents IS DISTINCT FROM p_discount_cents OR d.tax_bps IS DISTINCT FROM p_tax_bps THEN
        RAISE EXCEPTION 'Converted invoice must retain the accepted quote prices and vehicle' USING ERRCODE='22023';
      END IF;
      UPDATE public.management_documents SET notes=p_notes,due_date=p_due_date WHERE id=d.id;
      RETURN d.id;
    END IF;
  END IF;
  IF p_vehicle_id IS NOT NULL THEN
    SELECT * INTO STRICT v FROM public.vehicles WHERE id=p_vehicle_id AND customer_id=c.id AND archived_at IS NULL;
    label := concat_ws(' ',v.model_year,v.make,v.model);
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Enter between 1 and 50 line items' USING ERRCODE='22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Enter between 1 and 50 line items' USING ERRCODE='22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR (item - ARRAY['description','quantity','unit_cents','vehicle_id','vehicle_label']) <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid line item' USING ERRCODE='22023';
    END IF;
    IF item ? 'vehicle_id' THEN
      IF p_vehicle_id IS NOT NULL OR jsonb_typeof(item->'vehicle_id') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Choose either a document vehicle or line vehicles' USING ERRCODE='22023';
      END IF;
      BEGIN
        line_vehicle := (item->>'vehicle_id')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RAISE EXCEPTION 'Invalid line vehicle' USING ERRCODE='22023';
      END;
      SELECT * INTO v FROM public.vehicles
        WHERE id=line_vehicle AND customer_id=c.id AND archived_at IS NULL;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose an active vehicle belonging to this customer' USING ERRCODE='22023';
      END IF;
      -- The vehicle snapshot is derived from the database, not the caller.
      item := item || jsonb_build_object('vehicle_id',v.id,'vehicle_label',
        concat_ws(' ',v.model_year,v.make,v.model) ||
        CASE WHEN nullif(btrim(v.color),'') IS NOT NULL THEN ' · ' || btrim(v.color) ELSE '' END);
    ELSIF item ? 'vehicle_label' THEN
      RAISE EXCEPTION 'Invalid line vehicle' USING ERRCODE='22023';
    END IF;
    normalized := normalized || jsonb_build_array(item);
  END LOOP;
  p_items := normalized;
  IF p_id IS NOT NULL THEN
    UPDATE public.management_documents SET vehicle_id=p_vehicle_id,vehicle_label=label,
      bill_to_name=c.display_name,bill_to_email=c.email,bill_to_phone=c.phone,
      items=p_items,discount_cents=p_discount_cents,tax_bps=p_tax_bps,notes=p_notes,due_date=p_due_date
      WHERE id=p_id;
    RETURN p_id;
  END IF;
  IF p_type='quote' THEN new_number := 'Q-' || to_char(nextval('public.management_quote_number'::regclass),'FM000000000000');
  ELSE new_number := 'INV-' || to_char(nextval('public.management_invoice_number'::regclass),'FM000000000000'); END IF;
  INSERT INTO public.management_documents(document_type,document_number,customer_id,vehicle_id,bill_to_name,bill_to_email,bill_to_phone,vehicle_label,items,discount_cents,tax_bps,notes,due_date)
  VALUES (p_type,new_number,c.id,p_vehicle_id,c.display_name,c.email,c.phone,label,p_items,p_discount_cents,p_tax_bps,p_notes,p_due_date)
  RETURNING id INTO p_id;
  RETURN p_id;
END;
$$;


-- Existing grants are preserved by CREATE OR REPLACE. Reassert restricted capabilities.
REVOKE ALL ON FUNCTION public.management_calculate_document() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.management_save_document(uuid,text,uuid,uuid,jsonb,bigint,integer,text,date) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.management_save_document(uuid,text,uuid,uuid,jsonb,bigint,integer,text,date) TO authenticated;
COMMIT;
