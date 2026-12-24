-- Restore Admin media-audit RPCs used by the deployed APP NHẮC GIỖ client.
-- DDL only: no existing member_media, members, or member_changes rows are changed.
CREATE OR REPLACE FUNCTION public.audit_admin_direct_media_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_claims jsonb;
  v_actor text;
BEGIN
  v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  IF public.current_role_name() = 'admin'
     AND coalesce(old.xoa_de_xuat_boi, '') = ''
     AND old.kind IN ('avatar', 'mo') THEN
    v_actor := coalesce(
      nullif(trim(current_setting('app.admin_delete_actor', true)), ''),
      nullif(v_claims ->> 'email', ''),
      'Admin'
    );
    INSERT INTO public.member_changes(
      member_id, field, old_value, new_value, changed_by, source, confirmed_by
    ) VALUES (
      old.member_id,
      CASE WHEN old.kind = 'avatar' THEN 'xoa_anh_dai_dien_truc_tiep' ELSE 'xoa_anh_mo_truc_tiep' END,
      old.url,
      NULL,
      left('Admin (' || v_actor || ')', 80),
      'xoa-anh-admin-tu-xoa',
      'Admin tự xóa trực tiếp bởi (' || v_actor || ') — không phải duyệt đề xuất'
    );
  END IF;
  RETURN old;
END;
$function$;

DROP TRIGGER IF EXISTS trg_audit_admin_direct_media_delete ON public.member_media;
CREATE TRIGGER trg_audit_admin_direct_media_delete
BEFORE DELETE ON public.member_media
FOR EACH ROW EXECUTE FUNCTION public.audit_admin_direct_media_delete();

REVOKE ALL ON FUNCTION public.audit_admin_direct_media_delete() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.xoa_anh_admin_truc_tiep(
  p_media_id uuid,
  p_ten_admin text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_admin text := left(coalesce(nullif(trim(p_ten_admin), ''), 'Admin'), 80);
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc xoa anh truc tiep';
  END IF;
  PERFORM set_config('app.admin_delete_actor', v_admin, true);
  DELETE FROM public.member_media
   WHERE id = p_media_id
     AND kind IN ('avatar', 'mo')
     AND coalesce(xoa_de_xuat_boi, '') = '';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay anh hoac anh dang cho duyet';
  END IF;
END;
$function$;
REVOKE ALL ON FUNCTION public.xoa_anh_admin_truc_tiep(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.xoa_anh_admin_truc_tiep(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.log_member_media_change(
  p_member_id text,
  p_field text,
  p_old_value text,
  p_new_value text,
  p_changed_by text,
  p_source text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc ghi lich su anh tu lieu';
  END IF;
  IF coalesce(trim(p_changed_by), '') = '' THEN
    RAISE EXCEPTION 'Thieu ten Admin thao tac';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.members WHERE id = p_member_id) THEN
    RAISE EXCEPTION 'Khong tim thay ho so thanh vien';
  END IF;
  IF NOT (
    (p_field = 'photo_url' AND p_source IN ('photo-add-admin', 'photo-delete-admin'))
    OR (p_field = 'photo_caption' AND p_source = 'photo-caption-admin')
  ) THEN
    RAISE EXCEPTION 'Loai thay doi anh tu lieu khong hop le';
  END IF;
  IF p_field = 'photo_url' AND p_source = 'photo-add-admin'
     AND (coalesce(trim(p_old_value), '') <> '' OR coalesce(trim(p_new_value), '') = '') THEN
    RAISE EXCEPTION 'Du lieu them anh tu lieu khong hop le';
  END IF;
  IF p_field = 'photo_url' AND p_source = 'photo-delete-admin'
     AND (coalesce(trim(p_old_value), '') = '' OR coalesce(trim(p_new_value), '') <> '') THEN
    RAISE EXCEPTION 'Du lieu xoa anh tu lieu khong hop le';
  END IF;
  INSERT INTO public.member_changes(
    member_id, field, old_value, new_value, changed_by, source, confirmed_by
  ) VALUES (
    p_member_id, p_field, p_old_value, p_new_value,
    left(trim(p_changed_by), 100), p_source, 'Admin thao tac anh tu lieu'
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.log_member_media_change(text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_member_media_change(text, text, text, text, text, text) TO authenticated;
