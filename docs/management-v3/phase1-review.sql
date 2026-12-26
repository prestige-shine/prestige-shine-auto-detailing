-- Prestige Shine Management V3 — Phase 1 schema candidate.
-- REVIEW ONLY: kept outside supabase/migrations intentionally.
-- Apply to an isolated Supabase staging project after testing base migrations.
-- Do not run in production before backup/restore, permission and overlap tests.
-- No existing table is changed, and no live or sample customer data is inserted.
-- Prerequisites: existing public.leads, public.app_role, public.has_role(uuid, app_role).
BEGIN;

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 200),
  contact_type text NOT NULL DEFAULT 'individual' CHECK (contact_type IN ('individual','commercial')),
  email text CHECK (email IS NULL OR length(email) <= 320),
  phone text CHECK (phone IS NULL OR length(phone) <= 64),
  notes text CHECK (notes IS NULL OR length(notes) <= 10000),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_name_idx ON public.customers (lower(display_name));
CREATE INDEX customers_email_idx ON public.customers (lower(btrim(email))) WHERE email IS NOT NULL;
CREATE INDEX customers_phone_idx ON public.customers ((regexp_replace(phone, '[^0-9]', '', 'g'))) WHERE phone IS NOT NULL;
-- Contact indexes support duplicate review, not automatic merges; households and fleets
-- may legitimately share a phone number or email.

CREATE TABLE public.vehicles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  make text NOT NULL CHECK (length(btrim(make)) BETWEEN 1 AND 100),
  model text NOT NULL CHECK (length(btrim(model)) BETWEEN 1 AND 100),
  model_year integer CHECK (model_year BETWEEN 1900 AND 2100),
  color text CHECK (color IS NULL OR length(color) <= 80),
  category text CHECK (category IS NULL OR length(category) <= 100),
  notes text CHECK (notes IS NULL OR length(notes) <= 10000),
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (customer_id,id)
);
CREATE INDEX vehicles_customer_idx ON public.vehicles (customer_id);

-- Each original enquiry can be linked once to a reviewed customer and optional vehicle.
-- Do not auto-create customers from untrusted public lead submissions.
CREATE TABLE public.lead_customer_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL UNIQUE REFERENCES public.leads(id) ON DELETE CASCADE,
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id,vehicle_id) REFERENCES public.vehicles(customer_id,id) ON DELETE RESTRICT
);
CREATE INDEX lead_customer_links_customer_idx ON public.lead_customer_links (customer_id);

CREATE TABLE public.appointments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  vehicle_id uuid NOT NULL,
  -- Leads are linked through lead_customer_links; no direct unvalidated lead FK.
  service_summary text NOT NULL CHECK (length(btrim(service_summary)) BETWEEN 1 AND 300),
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','confirmed','in_progress','completed','cancelled','no_show')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  notes text CHECK (notes IS NULL OR length(notes) <= 10000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (customer_id,vehicle_id) REFERENCES public.vehicles(customer_id,id) ON DELETE RESTRICT,
  CHECK (ends_at > starts_at),
  -- Single active service bay initially. Half-open range allows adjacent jobs.
  -- A completed reservation remains in history; cancelled/no-show slots are released.
  CONSTRAINT appointments_no_overlap EXCLUDE USING gist (
    tstzrange(starts_at,ends_at,'[)') WITH &&
  ) WHERE (status IN ('scheduled','confirmed','in_progress','completed'))
);
CREATE INDEX appointments_customer_idx ON public.appointments (customer_id,starts_at DESC);
CREATE INDEX appointments_vehicle_idx ON public.appointments (vehicle_id,starts_at DESC);
CREATE INDEX appointments_start_idx ON public.appointments (starts_at);

-- Store only the action and record ID here, not a duplicate of customer PII.
CREATE TABLE public.management_audit_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  table_name text NOT NULL,
  record_id uuid NOT NULL,
  operation text NOT NULL CHECK (operation IN ('INSERT','UPDATE','DELETE'))
);
CREATE INDEX management_audit_record_idx ON public.management_audit_events (table_name,record_id,occurred_at DESC);

CREATE FUNCTION public.management_touch_updated_at()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id THEN
    RAISE EXCEPTION 'Record identity cannot be changed';
  END IF;
  NEW.created_at := OLD.created_at;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.management_audit_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO public.management_audit_events(actor_id,table_name,record_id,operation)
    VALUES (auth.uid(),TG_TABLE_NAME,OLD.id,TG_OP);
    RETURN OLD;
  END IF;
  INSERT INTO public.management_audit_events(actor_id,table_name,record_id,operation)
  VALUES (auth.uid(),TG_TABLE_NAME,NEW.id,TG_OP);
  RETURN NEW;
END;
$$;

-- The following loops operate only on the four named, newly created tables.
-- Revoke default Supabase API grants before granting only intended API operations.
DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['customers','vehicles','lead_customer_links','appointments'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',table_name);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated',table_name);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON TABLE public.%I TO authenticated',table_name);
    EXECUTE format('CREATE POLICY management_admin_read ON public.%I FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), ''admin''::public.app_role))',table_name);
    EXECUTE format('CREATE POLICY management_admin_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (public.has_role((SELECT auth.uid()), ''admin''::public.app_role))',table_name);
    EXECUTE format('CREATE POLICY management_admin_update ON public.%I FOR UPDATE TO authenticated USING (public.has_role((SELECT auth.uid()), ''admin''::public.app_role)) WITH CHECK (public.has_role((SELECT auth.uid()), ''admin''::public.app_role))',table_name);
    EXECUTE format('CREATE TRIGGER management_touch BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.management_touch_updated_at()',table_name);
    EXECUTE format('CREATE TRIGGER management_audit AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.management_audit_change()',table_name);
  END LOOP;
END;
$$;

ALTER TABLE public.management_audit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.management_audit_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.management_audit_events TO authenticated;
CREATE POLICY management_admin_read ON public.management_audit_events
FOR SELECT TO authenticated
USING (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));

REVOKE ALL ON FUNCTION public.management_touch_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.management_audit_change() FROM PUBLIC, anon, authenticated;

COMMIT;

-- Required staged acceptance checks (not run here):
-- 1. Confirm base migrations match live schema and actual has_role definition.
-- 2. With synthetic accounts, verify anon and authenticated non-admin cannot read/write
--    any management table, and admin can create/read/update but cannot delete.
-- 3. Create two fictional customers/vehicles; reject cross-customer vehicle links.
-- 4. Confirm adjacent appointments work, overlap rejected, cancelled slots released.
-- 5. Check America/Moncton display and correct UTC conversion across DST transitions.
-- 6. Verify audit creation and that ordinary authenticated users cannot modify audit rows.
-- 7. Confirm original public enquiry, lead status, and storage/photo flows are unchanged.
-- 8. Verify backup/restore, privacy handling, no live data in staging, and no message delivery.
-- 9. Confirm service bay scheduling rules with Kevin (drop-off != service time).
-- Next phases: secure service functions/UI, invoice/quote/payment tables,
-- multi-vehicle billing, CSV import review/deduplication and notifications.
