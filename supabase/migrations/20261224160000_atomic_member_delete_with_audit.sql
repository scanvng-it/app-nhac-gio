-- Delete genealogy rows and attach the audit context in one transaction.
-- If the DELETE fails, the preceding last_* context update is rolled back too.
CREATE OR REPLACE FUNCTION public.delete_members_with_context(
  p_ids text[],
  p_changed_by text,
  p_source text,
  p_confirmed_by text,
  p_batch_id text,
  p_request_id text DEFAULT NULL
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_deleted integer := 0;
  v_actor text := left(trim(coalesce(p_changed_by, '')), 100);
  v_source text := left(trim(coalesce(p_source, '')), 100);
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc xoa ho so thanh vien';
  END IF;
  IF v_actor = '' OR v_source = '' THEN
    RAISE EXCEPTION 'Thieu nguoi thuc hien hoac nguon thao tac de ghi nhat ky';
  END IF;
  IF coalesce(cardinality(p_ids), 0) = 0 THEN
    RETURN 0;
  END IF;

  UPDATE public.members
     SET last_changed_by = v_actor,
         last_change_source = v_source,
         last_change_note = left(coalesce(p_confirmed_by, ''), 500),
         last_batch_id = nullif(trim(coalesce(p_batch_id, '')), ''),
         last_request_id = coalesce(trim(p_request_id), '')
   WHERE id = ANY(p_ids);

  DELETE FROM public.members WHERE id = ANY(p_ids);
  GET DIAGNOSTICS v_deleted = ROW_COUNT;
  RETURN v_deleted;
END;
$function$;
REVOKE ALL ON FUNCTION public.delete_members_with_context(text[], text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_members_with_context(text[], text, text, text, text, text) TO authenticated;
