-- Make Admin photo caption edits/deletes and their audit events atomic.
-- Existing media and audit rows are untouched by this DDL migration.
CREATE OR REPLACE FUNCTION public.update_member_photo_caption_admin(
  p_media_id uuid,
  p_caption text,
  p_ten_admin text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row public.member_media%rowtype;
  v_caption text := left(coalesce(p_caption, ''), 200);
  v_admin text := left(trim(coalesce(p_ten_admin, '')), 100);
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc sua chu thich anh';
  END IF;
  IF v_admin = '' THEN
    RAISE EXCEPTION 'Thieu ten Admin thao tac';
  END IF;
  SELECT * INTO v_row FROM public.member_media WHERE id = p_media_id FOR UPDATE;
  IF NOT FOUND OR v_row.kind <> 'photo' THEN
    RAISE EXCEPTION 'Khong tim thay anh tu lieu can sua';
  END IF;
  IF coalesce(v_row.caption, '') = v_caption THEN
    RETURN;
  END IF;
  UPDATE public.member_media SET caption = v_caption WHERE id = p_media_id;
  INSERT INTO public.member_changes(
    member_id, field, old_value, new_value, changed_by, source, confirmed_by
  ) VALUES (
    v_row.member_id, 'photo_caption', v_row.caption, v_caption,
    v_admin, 'photo-caption-admin', 'Admin sửa chú thích ảnh tư liệu'
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.update_member_photo_caption_admin(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_member_photo_caption_admin(uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.delete_member_photo_admin(
  p_media_id uuid,
  p_ten_admin text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row public.member_media%rowtype;
  v_admin text := left(trim(coalesce(p_ten_admin, '')), 100);
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc xoa anh tu lieu';
  END IF;
  IF v_admin = '' THEN
    RAISE EXCEPTION 'Thieu ten Admin thao tac';
  END IF;
  SELECT * INTO v_row FROM public.member_media WHERE id = p_media_id FOR UPDATE;
  IF NOT FOUND OR v_row.kind <> 'photo' THEN
    RAISE EXCEPTION 'Khong tim thay anh tu lieu can xoa';
  END IF;
  DELETE FROM public.member_media WHERE id = p_media_id;
  INSERT INTO public.member_changes(
    member_id, field, old_value, new_value, changed_by, source, confirmed_by
  ) VALUES (
    v_row.member_id, 'photo_url', v_row.url, NULL,
    v_admin, 'photo-delete-admin', 'Admin xóa ảnh tư liệu trực tiếp'
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.delete_member_photo_admin(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_member_photo_admin(uuid, text) TO authenticated;
