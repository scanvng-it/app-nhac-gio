-- Legacy APP backups intentionally omit device token hashes for privacy.
-- device_notifications.device_token_hash is NOT NULL and has no DB default,
-- so restore it as an empty, non-routable value when the backup omits it.
-- Existing non-empty hashes in a supplied backup remain unchanged.
create or replace function app_private.restore_app_nhac_gio_full_backup(p_tables jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_table text;
  v_columns text;
  v_select text;
  v_rows jsonb;
  v_invalid boolean := false;
  v_total bigint := 0;
  v_expected text[] := array[
    'members','pending_requests','app_settings','print_editions','member_media',
    'member_stories','member_changes','exports','member_confirmations',
    'member_editor_identities','member_editor_identity_change_requests',
    'member_login_events','member_app_open_events','member_real_name_change_requests',
    'device_notifications','member_story_proposals','admin_contact_settings',
    'family_announcements','announcement_read_receipts','shared_lunar_anniversaries'
  ];
  v_delete_order text[] := array[
    'announcement_read_receipts','member_story_proposals','member_app_open_events',
    'member_login_events','member_editor_identity_change_requests',
    'member_real_name_change_requests','member_confirmations','member_media',
    'member_stories','member_changes','pending_requests','device_notifications',
    'exports','print_editions','shared_lunar_anniversaries','admin_contact_settings',
    'app_settings','family_announcements','member_editor_identities','members'
  ];
  v_insert_order text[] := array[
    'members','family_announcements','member_editor_identities','pending_requests',
    'app_settings','print_editions','member_media','member_stories','member_changes',
    'exports','member_confirmations','member_editor_identity_change_requests',
    'member_real_name_change_requests','device_notifications','member_login_events',
    'member_app_open_events','member_story_proposals','admin_contact_settings',
    'shared_lunar_anniversaries','announcement_read_receipts'
  ];
begin
  if auth.uid() is null or public.current_role_name() <> 'admin' then
    raise exception 'Chỉ Admin mới được phép khôi phục toàn bộ dữ liệu.';
  end if;
  if jsonb_typeof(p_tables) <> 'object' then
    raise exception 'Gói dữ liệu khôi phục không hợp lệ.';
  end if;
  if (select count(*) from jsonb_object_keys(p_tables)) <> cardinality(v_expected)
     or exists (select 1 from unnest(v_expected) as e(name)
                where not (p_tables ? e.name) or jsonb_typeof(p_tables -> e.name) <> 'array')
     or exists (select 1 from jsonb_object_keys(p_tables) as k(name)
                where not (k.name = any(v_expected))) then
    raise exception 'Gói khôi phục phải có đủ và chỉ đúng 20 bảng của APP NHẮC GIỖ.';
  end if;
  foreach v_table in array v_expected loop
    if exists (select 1 from jsonb_array_elements(p_tables -> v_table) as row_value
               where jsonb_typeof(row_value) <> 'object') then
      raise exception 'Dữ liệu bảng % chứa bản ghi không hợp lệ.', v_table;
    end if;
  end loop;

  -- Validate all required columns without defaults before deleting anything.
  -- The sole intentional omission is the privacy-redacted device token hash.
  foreach v_table in array v_expected loop
    execute format(
      'select exists (
         select 1
         from jsonb_array_elements($1) as item(value)
         where %s
       )',
      coalesce((
        select string_agg(
          format(
            'not (item.value ? %L) or item.value -> %L = ''null''::jsonb',
            a.attname, a.attname
          ),
          ' or '
          order by a.attnum
        )
        from pg_attribute a
        left join pg_attrdef d
          on d.adrelid = a.attrelid and d.adnum = a.attnum
        where a.attrelid = format('public.%I', v_table)::regclass
          and a.attnum > 0 and not a.attisdropped
          and a.attgenerated = '' and a.attidentity <> 'a'
          and a.attnotnull and d.adbin is null
          and not (v_table = 'device_notifications' and a.attname = 'device_token_hash')
      ), 'false')
    ) into v_invalid using p_tables -> v_table;
    if v_invalid then
      raise exception 'Bản sao lưu thiếu dữ liệu bắt buộc của bảng %; chưa thay dữ liệu hiện tại.', v_table;
    end if;
  end loop;

  foreach v_table in array v_delete_order loop
    execute format('delete from public.%I where true', v_table);
  end loop;

  foreach v_table in array v_insert_order loop
    v_rows := p_tables -> v_table;

    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(
             case
               when a.attnotnull and d.adbin is not null
                 then format('coalesce(r.%I, (%s))', a.attname, pg_get_expr(d.adbin, d.adrelid))
               when v_table = 'device_notifications' and a.attname = 'device_token_hash'
                 then 'coalesce(r.device_token_hash, '''')'
               else format('r.%I', a.attname)
             end,
             ', ' order by a.attnum
           )
      into v_columns, v_select
    from pg_attribute a
    left join pg_attrdef d
      on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = format('public.%I', v_table)::regclass
      and a.attnum > 0 and not a.attisdropped
      and a.attgenerated = '' and a.attidentity <> 'a';

    if jsonb_array_length(v_rows) > 0 then
      execute format(
        'insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1) as r',
        v_table, v_columns, v_select, v_table
      ) using v_rows;
    end if;
    v_total := v_total + jsonb_array_length(v_rows);
  end loop;

  return jsonb_build_object('success', true, 'tables', cardinality(v_expected),
                            'rows', v_total, 'mode', 'replace_all');
end;
$function$;
