-- Local review only. Never apply this file to the production project without a separate review.
-- Depends on the tested Phase 1 schema. No changes to leads or existing public flows.
BEGIN;

CREATE SEQUENCE public.management_quote_number;
CREATE SEQUENCE public.management_invoice_number;
REVOKE ALL ON SEQUENCE public.management_quote_number, public.management_invoice_number FROM PUBLIC, anon, authenticated;

CREATE TABLE public.management_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  document_type text NOT NULL CHECK (document_type IN ('quote','invoice')),
  document_number text NOT NULL UNIQUE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id uuid,
  source_quote_id uuid UNIQUE REFERENCES public.management_documents(id) ON DELETE RESTRICT,
  bill_to_name text NOT NULL CHECK (length(btrim(bill_to_name)) BETWEEN 1 AND 200),
  bill_to_email text CHECK (bill_to_email IS NULL OR length(bill_to_email) <= 320),
  bill_to_phone text CHECK (bill_to_phone IS NULL OR length(bill_to_phone) <= 64),
  vehicle_label text CHECK (vehicle_label IS NULL OR length(vehicle_label) <= 400),
  status text NOT NULL DEFAULT 'draft',
  items jsonb NOT NULL,
  discount_cents bigint NOT NULL DEFAULT 0,
  tax_bps integer CHECK (tax_bps BETWEEN 0 AND 3000),
  subtotal_cents bigint NOT NULL DEFAULT 0,
  tax_cents bigint,
  total_cents bigint,
  notes text CHECK (notes IS NULL OR length(notes) <= 10000),
  issued_at timestamptz,
  due_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT billing_document_status CHECK (
    (document_type='quote' AND status IN ('draft','issued','accepted','declined','void')) OR
    (document_type='invoice' AND status IN ('draft','issued','void'))
  ),
  CONSTRAINT billing_source_invoice CHECK (source_quote_id IS NULL OR document_type='invoice'),
  FOREIGN KEY (customer_id,vehicle_id) REFERENCES public.vehicles(customer_id,id) ON DELETE RESTRICT
);
CREATE INDEX management_documents_customer_idx ON public.management_documents(customer_id,created_at DESC);

CREATE TABLE public.management_payments (
  id uuid PRIMARY KEY,
  invoice_id uuid NOT NULL REFERENCES public.management_documents(id) ON DELETE RESTRICT,
  amount_cents bigint NOT NULL CHECK (amount_cents BETWEEN 1 AND 100000000),
  method text NOT NULL CHECK (method IN ('cash','e_transfer','cheque','card','other')),
  paid_on date NOT NULL,
  reference text CHECK (reference IS NULL OR length(reference) <= 300),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  reversed_at timestamptz,
  reversed_by uuid,
  reversal_reason text CHECK (reversal_reason IS NULL OR length(btrim(reversal_reason)) BETWEEN 1 AND 300),
  CONSTRAINT management_payment_reversal CHECK (
    (reversed_at IS NULL AND reversed_by IS NULL AND reversal_reason IS NULL) OR
    (reversed_at IS NOT NULL AND reversed_by IS NOT NULL AND reversal_reason IS NOT NULL)
  )
);
CREATE INDEX management_payments_invoice_idx ON public.management_payments(invoice_id,paid_on);

-- Financial calculations are in integer cents. Tax applies after the document discount.
-- Quantity is a positive whole number; unit price is expressed as cents.
CREATE FUNCTION public.management_calculate_document()
RETURNS trigger LANGUAGE plpgsql SET search_path=''
AS $$
DECLARE
  item jsonb;
  qty numeric;
  price numeric;
  subtotal bigint := 0;
BEGIN
  IF jsonb_typeof(NEW.items) <> 'array' OR jsonb_array_length(NEW.items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Enter between 1 and 50 line items' USING ERRCODE='22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(NEW.items) LOOP
    IF jsonb_typeof(item) IS DISTINCT FROM 'object'
      OR jsonb_typeof(item->'description') IS DISTINCT FROM 'string'
      OR length(btrim(item->>'description')) NOT BETWEEN 1 AND 300
      OR jsonb_typeof(item->'quantity') IS DISTINCT FROM 'number'
      OR jsonb_typeof(item->'unit_cents') IS DISTINCT FROM 'number'
      OR (item - ARRAY['description','quantity','unit_cents']) <> '{}'::jsonb THEN
      RAISE EXCEPTION 'Invalid line item' USING ERRCODE='22023';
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
CREATE TRIGGER management_calculate BEFORE INSERT OR UPDATE ON public.management_documents
FOR EACH ROW EXECUTE FUNCTION public.management_calculate_document();
CREATE TRIGGER management_touch BEFORE UPDATE ON public.management_documents
FOR EACH ROW EXECUTE FUNCTION public.management_touch_updated_at();
CREATE TRIGGER management_audit AFTER INSERT OR UPDATE OR DELETE ON public.management_documents
FOR EACH ROW EXECUTE FUNCTION public.management_audit_change();
CREATE TRIGGER management_audit AFTER INSERT OR UPDATE OR DELETE ON public.management_payments
FOR EACH ROW EXECUTE FUNCTION public.management_audit_change();

-- A private, checked capability; functions below explicitly authorize every operation.
CREATE FUNCTION public.management_billing_admin()
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT coalesce(public.has_role(auth.uid(),'admin'::public.app_role),false) THEN
    RAISE EXCEPTION 'Admin access required' USING ERRCODE='42501';
  END IF;
END;
$$;

-- All financial writes run through these functions. Direct API writes are revoked.
CREATE FUNCTION public.management_save_document(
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
BEGIN
  PERFORM public.management_billing_admin();
  IF p_type NOT IN ('quote','invoice') OR p_type IS NULL THEN RAISE EXCEPTION 'Invalid document type' USING ERRCODE='22023'; END IF;
  SELECT * INTO STRICT c FROM public.customers WHERE id=p_customer_id AND archived_at IS NULL;
  IF p_vehicle_id IS NOT NULL THEN
    SELECT * INTO STRICT v FROM public.vehicles WHERE id=p_vehicle_id AND customer_id=c.id AND archived_at IS NULL;
    label := concat_ws(' ',v.model_year,v.make,v.model);
  END IF;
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

CREATE FUNCTION public.management_transition_document(p_id uuid,p_status text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE d public.management_documents%ROWTYPE;
BEGIN
  PERFORM public.management_billing_admin();
  SELECT * INTO STRICT d FROM public.management_documents WHERE id=p_id FOR UPDATE;
  IF p_status=d.status THEN RETURN d.id; END IF;
  IF p_status='issued' AND d.status='draft' THEN
    IF d.tax_bps IS NULL THEN RAISE EXCEPTION 'Choose the applicable tax treatment before issuing' USING ERRCODE='22023'; END IF;
    UPDATE public.management_documents SET status='issued',issued_at=now() WHERE id=d.id;
  ELSIF d.document_type='quote' AND d.status='issued' AND p_status IN ('accepted','declined') THEN
    UPDATE public.management_documents SET status=p_status WHERE id=d.id;
  ELSIF p_status='void' AND d.status IN ('draft','issued','declined','accepted') THEN
    IF EXISTS(SELECT 1 FROM public.management_documents WHERE source_quote_id=d.id AND status<>'void') OR
       EXISTS(SELECT 1 FROM public.management_payments WHERE invoice_id=d.id AND reversed_at IS NULL) THEN
      RAISE EXCEPTION 'Active invoice or payments must be resolved first' USING ERRCODE='22023';
    END IF;
    UPDATE public.management_documents SET status='void' WHERE id=d.id;
  ELSE RAISE EXCEPTION 'Invalid document status change' USING ERRCODE='22023';
  END IF;
  RETURN d.id;
END;
$$;

CREATE FUNCTION public.management_convert_quote(p_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE q public.management_documents%ROWTYPE; new_id uuid;
BEGIN
  PERFORM public.management_billing_admin();
  SELECT * INTO STRICT q FROM public.management_documents WHERE id=p_id FOR UPDATE;
  IF q.document_type<>'quote' OR q.status<>'accepted' THEN RAISE EXCEPTION 'Only an accepted quote can be converted' USING ERRCODE='22023'; END IF;
  SELECT id INTO new_id FROM public.management_documents WHERE source_quote_id=q.id;
  IF new_id IS NOT NULL THEN RETURN new_id; END IF;
  INSERT INTO public.management_documents(document_type,document_number,customer_id,vehicle_id,source_quote_id,bill_to_name,bill_to_email,bill_to_phone,vehicle_label,items,discount_cents,tax_bps,notes)
  VALUES ('invoice','INV-'||to_char(nextval('public.management_invoice_number'::regclass),'FM000000000000'),
    q.customer_id,q.vehicle_id,q.id,q.bill_to_name,q.bill_to_email,q.bill_to_phone,q.vehicle_label,q.items,q.discount_cents,q.tax_bps,q.notes)
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

-- Serialize on the invoice row to prevent concurrent payments or voids exceeding the balance.
-- The client supplies an idempotency UUID: the same request cannot create multiple payments.
CREATE FUNCTION public.management_record_payment(p_id uuid,p_invoice_id uuid,p_amount_cents bigint,p_method text,p_paid_on date,p_reference text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE d public.management_documents%ROWTYPE; existing public.management_payments%ROWTYPE; paid bigint;
BEGIN
  PERFORM public.management_billing_admin();
  SELECT * INTO STRICT d FROM public.management_documents WHERE id=p_invoice_id FOR UPDATE;
  SELECT * INTO existing FROM public.management_payments WHERE id=p_id;
  IF FOUND THEN
    IF existing.invoice_id=p_invoice_id AND existing.amount_cents=p_amount_cents AND existing.method=p_method
      AND existing.paid_on=p_paid_on AND existing.reference IS NOT DISTINCT FROM p_reference THEN RETURN existing.id; END IF;
    RAISE EXCEPTION 'Payment request already used' USING ERRCODE='22023';
  END IF;
  IF d.document_type<>'invoice' OR d.status<>'issued' OR d.total_cents IS NULL THEN
    RAISE EXCEPTION 'Issue the invoice before recording payment' USING ERRCODE='22023';
  END IF;
  SELECT coalesce(sum(amount_cents),0) INTO paid FROM public.management_payments WHERE invoice_id=d.id AND reversed_at IS NULL;
  IF p_amount_cents IS NULL OR p_amount_cents<=0 OR p_amount_cents>d.total_cents-paid THEN RAISE EXCEPTION 'Payment exceeds invoice balance or is invalid' USING ERRCODE='22023'; END IF;
  IF p_paid_on IS NULL OR p_paid_on > (now() AT TIME ZONE 'America/Moncton')::date THEN RAISE EXCEPTION 'Payment date cannot be in the future' USING ERRCODE='22023'; END IF;
  INSERT INTO public.management_payments(id,invoice_id,amount_cents,method,paid_on,reference,created_by)
  VALUES (p_id,p_invoice_id,p_amount_cents,p_method,p_paid_on,p_reference,auth.uid());
  RETURN p_id;
END;
$$;

CREATE FUNCTION public.management_reverse_payment(p_id uuid,p_reason text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE p public.management_payments%ROWTYPE; d public.management_documents%ROWTYPE;
BEGIN
  PERFORM public.management_billing_admin();
  SELECT * INTO STRICT p FROM public.management_payments WHERE id=p_id;
  SELECT * INTO STRICT d FROM public.management_documents WHERE id=p.invoice_id FOR UPDATE;
  IF d.status <> 'issued' THEN RAISE EXCEPTION 'Invoice is not issued' USING ERRCODE='22023'; END IF;
  IF p_reason IS NULL OR length(btrim(p_reason)) NOT BETWEEN 1 AND 300 THEN RAISE EXCEPTION 'A reversal reason is required' USING ERRCODE='22023'; END IF;
  UPDATE public.management_payments SET reversed_at=now(),reversed_by=auth.uid(),reversal_reason=btrim(p_reason)
    WHERE id=p_id AND reversed_at IS NULL;
  RETURN p_id;
END;
$$;

ALTER TABLE public.management_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.management_payments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.management_documents, public.management_payments FROM PUBLIC,anon,authenticated;
GRANT SELECT ON TABLE public.management_documents,public.management_payments TO authenticated;
CREATE POLICY management_admin_read ON public.management_documents FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()),'admin'::public.app_role));
CREATE POLICY management_admin_read ON public.management_payments FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()),'admin'::public.app_role));
REVOKE ALL ON FUNCTION public.management_calculate_document(),public.management_billing_admin() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION public.management_save_document(uuid,text,uuid,uuid,jsonb,bigint,integer,text,date),
  public.management_transition_document(uuid,text),public.management_convert_quote(uuid),
  public.management_record_payment(uuid,uuid,bigint,text,date,text),public.management_reverse_payment(uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.management_save_document(uuid,text,uuid,uuid,jsonb,bigint,integer,text,date),
  public.management_transition_document(uuid,text),public.management_convert_quote(uuid),
  public.management_record_payment(uuid,uuid,bigint,text,date,text),public.management_reverse_payment(uuid,text) TO authenticated;
COMMIT;
