-- Harden the role helper used by SECURITY DEFINER RPCs and RLS policies.
-- auth.jwt() is schema-qualified, so an empty search_path is safe.
CREATE OR REPLACE FUNCTION public.current_role_name()
RETURNS text
LANGUAGE sql
STABLE
SET search_path = ''
AS $function$
  SELECT COALESCE(auth.jwt() -> 'app_metadata' ->> 'role', '')
$function$;
