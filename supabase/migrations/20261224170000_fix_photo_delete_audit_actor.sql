-- Preserve the member who submitted the photo-delete proposal separately
-- from the Admin who approved/rejected it. No media rows are changed here.
CREATE OR REPLACE FUNCTION public.xu_ly_de_xuat_xoa_anh(
  p_media_id uuid,
  p_duyet boolean,
  p_ten_admin text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_row public.member_media%rowtype;
  v_field text;
  v_admin text := left(coalesce(nullif(trim(p_ten_admin), ''), 'Admin'), 80);
  v_requester text;
  v_editor text;
BEGIN
  IF public.current_role_name() <> 'admin' THEN
    RAISE EXCEPTION 'Chi Admin moi duoc xu ly de xuat xoa anh';
  END IF;
  IF p_duyet IS NULL THEN
    RAISE EXCEPTION 'Thieu quyet dinh duyet hoac giu anh';
  END IF;

  SELECT * INTO v_row
    FROM public.member_media
   WHERE id = p_media_id
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Khong tim thay anh can xu ly';
  END IF;
  IF coalesce(v_row.xoa_de_xuat_boi, '') = '' THEN
    RAISE EXCEPTION 'De xuat xoa anh nay khong con o trang thai cho duyet';
  END IF;
  IF v_row.kind NOT IN ('avatar', 'mo') THEN
    RAISE EXCEPTION 'Loai anh khong ho tro de xuat xoa';
  END IF;

  v_field := CASE WHEN v_row.kind = 'avatar'
    THEN 'ket_qua_de_xuat_xoa_anh_dai_dien'
    ELSE 'ket_qua_de_xuat_xoa_anh_mo' END;
  v_requester := left(coalesce(nullif(trim(v_row.xoa_de_xuat_boi), ''), 'Thành viên'), 80);
  v_editor := left(coalesce(nullif(trim(v_row.xoa_de_sua_boi), ''), v_requester), 80);

  IF p_duyet THEN
    DELETE FROM public.member_media WHERE id = p_media_id;
  ELSE
    UPDATE public.member_media
       SET xoa_de_xuat_boi = '',
           xoa_de_xuat_luc = NULL,
           xoa_de_xuat_device_id = '',
           xoa_de_xuat_device_token_hash = ''
     WHERE id = p_media_id;
  END IF;

  INSERT INTO public.member_changes(
    member_id, field, old_value, new_value, changed_by, source, confirmed_by
  ) VALUES (
    v_row.member_id,
    v_field,
    v_row.url,
    CASE WHEN p_duyet THEN NULL ELSE v_row.url END,
    v_editor,
    CASE WHEN p_duyet THEN 'xoa-anh-admin-da-duyet' ELSE 'xoa-anh-admin-tu-choi' END,
    CASE
      WHEN p_duyet THEN 'Admin thao tác (' || v_admin || ') đã duyệt đề xuất của ' || v_requester || ' và xóa ảnh thành công'
      ELSE 'Admin thao tác (' || v_admin || ') không duyệt đề xuất của ' || v_requester || ', giữ lại ảnh'
    END
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.xu_ly_de_xuat_xoa_anh(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.xu_ly_de_xuat_xoa_anh(uuid, boolean, text) TO authenticated;
