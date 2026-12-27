// Giữ Supabase không bị tạm dừng (lệnh 021).
//
// Endpoint chỉ đọc một dòng nhỏ trong app_settings; không gửi email.
// Khóa bí mật chỉ dùng ở phía máy chủ, tuyệt đối không đưa vào log hoặc phản hồi.

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function inspectKey(key: string): { format: string; jwtRole: string } {
  if (key.startsWith('sb_secret_')) return { format: 'sb_secret', jwtRole: 'not_applicable' };
  const parts = key.split('.');
  if (parts.length !== 3 || !parts[0].startsWith('eyJ')) {
    return { format: 'other', jwtRole: 'unknown' };
  }
  try {
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const role = typeof payload.role === 'string' ? payload.role : 'missing';
    return { format: 'legacy_jwt', jwtRole: role };
  } catch {
    return { format: 'legacy_jwt', jwtRole: 'unreadable' };
  }
}

export async function GET(req: Request): Promise<Response> {
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.get('authorization') || '';
    if (auth !== `Bearer ${cronSecret}`) return json({ error: 'unauthorized' }, 401);
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const serviceRoleRaw = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const anonRaw = process.env.VITE_SUPABASE_ANON_KEY || '';
  const serviceRoleKey = serviceRoleRaw.trim();
  const anonKey = anonRaw.trim();
  const keySource = serviceRoleKey ? 'SUPABASE_SERVICE_ROLE_KEY' : anonKey ? 'VITE_SUPABASE_ANON_KEY' : 'missing';
  const supabaseKey = serviceRoleKey || anonKey;
  const keyInfo = inspectKey(supabaseKey);

  // Chỉ ghi loại khóa và role đã giải mã; tuyệt đối không ghi giá trị khóa.
  console.info(`keep-alive: key_source=${keySource}; service_key_present=${Boolean(serviceRoleKey)}; service_key_length=${serviceRoleKey.length}; key_format=${keyInfo.format}; jwt_role=${keyInfo.jwtRole}`);

  if (!supabaseUrl || !supabaseKey) {
    console.error('keep-alive: thiếu biến môi trường Supabase');
    return json({ error: 'Thiếu biến môi trường Supabase trên máy chủ triển khai' }, 500);
  }

  const startedAt = new Date().toISOString();
  try {
    const headers: Record<string, string> = { apikey: supabaseKey };
    // Khóa JWT legacy cần Authorization để PostgREST nhận đúng role.
    // Khóa sb_secret_ không phải JWT; chỉ gửi apikey theo hướng dẫn Supabase.
    if (keyInfo.format === 'legacy_jwt') {
      headers.Authorization = `Bearer ${supabaseKey}`;
    }
    const res = await fetch(`${supabaseUrl}/rest/v1/app_settings?select=id&limit=1`, { headers });
    if (!res.ok) {
      const errorBody = (await res.text()).slice(0, 500);
      console.error(`keep-alive: Supabase trả mã ${res.status}; nội dung: ${errorBody}`);
      return json({ ok: false, status: res.status, at: startedAt }, 502);
    }
    await res.text();
    return json({ ok: true, status: res.status, at: startedAt });
  } catch (err: unknown) {
    console.error('keep-alive: không gọi được Supabase', err instanceof Error ? err.message : 'unknown');
    return json({ ok: false, error: 'Không gọi được Supabase', at: startedAt }, 502);
  }
}
