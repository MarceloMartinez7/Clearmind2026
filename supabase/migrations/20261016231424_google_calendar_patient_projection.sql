-- Keep privileged access to private events out of the exposed RPC schema.
BEGIN;
ALTER FUNCTION public.list_google_appointments() SET SCHEMA private;
CREATE FUNCTION public.list_google_appointments()
RETURNS TABLE(id uuid,psychologist_id uuid,patient_id uuid,starts_at timestamptz,duration integer,mode text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT * FROM private.list_google_appointments();
$$;
REVOKE ALL ON FUNCTION public.list_google_appointments() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_google_appointments() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
