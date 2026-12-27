-- Fictional local-only enquiry. Never send notification or submit on live website.
BEGIN;
DO $$ BEGIN
  IF current_user <> 'supabase_admin' OR inet_server_addr() IS NOT NULL
    OR EXISTS(SELECT 1 FROM auth.users WHERE email IS DISTINCT FROM 'preview-admin@example.com')
    OR EXISTS(SELECT 1 FROM public.leads WHERE id <> 'f1000000-0000-4000-8000-000000000010' OR email <> 'preview-intake@example.invalid')
    OR EXISTS(SELECT 1 FROM public.customers WHERE display_name NOT IN ('John Test','Taylor Preview'))
    OR EXISTS(SELECT 1 FROM public.management_documents WHERE bill_to_name <> 'John Test') THEN
    RAISE EXCEPTION 'Refusing to seed outside expected fictional local database';
  END IF;
END $$;
INSERT INTO public.leads(id,full_name,email,phone,vehicle_make,vehicle_model,vehicle_year,vehicle_color,services,preferred_date,preferred_time,status,source)
VALUES('f1000000-0000-4000-8000-000000000010','Taylor Preview','preview-intake@example.invalid','5065550199','Toyota','RAV4','2025','White',ARRAY['ceramic-coating'],current_date+3,'Morning','new','local-test')
ON CONFLICT(id) DO NOTHING;
COMMIT;
