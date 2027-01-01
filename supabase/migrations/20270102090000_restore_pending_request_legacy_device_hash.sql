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

  foreach v_table in array v_delete_order loop
    execute format('delete from public.%I where true', v_table);
  end loop;

  foreach v_table in array v_insert_order loop
    v_rows := p_tables -> v_table;
    -- Older snapshots may omit device_token_hash; null is not valid for this NOT NULL column.
    -- Preserve a supplied hash, and normalize only a missing/null legacy value to the schema default.
    if v_table = 'pending_requests' then
      select coalesce(
        jsonb_agg(
          jsonb_set(
            row_value,
            '{device_token_hash}',
            to_jsonb(coalesce(row_value ->> 'device_token_hash', '')),
            true
          )
        ),
        '[]'::jsonb
      )
      into v_rows
      from jsonb_array_elements(v_rows) as row_value;
    end if;

    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(format('r.%I', a.attname), ', ' order by a.attnum)
      into v_columns, v_select
    from pg_attribute a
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
