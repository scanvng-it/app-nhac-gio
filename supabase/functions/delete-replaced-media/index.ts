import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!token) return reply(401, { error: "Cần đăng nhập." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return reply(500, { error: "Thiếu cấu hình máy chủ." });

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: authData, error: authError } = await admin.auth.getUser(token);
  if (authError || !authData.user) return reply(401, { error: "Phiên đăng nhập không hợp lệ." });

  const role = String(authData.user.app_metadata?.role ?? "");
  if (role !== "admin" && role !== "member") return reply(403, { error: "Không có quyền dọn ảnh." });

  let body: { path?: unknown };
  try {
    body = await req.json();
  } catch {
    return reply(400, { error: "Dữ liệu yêu cầu không hợp lệ." });
  }
  const path = typeof body.path === "string" ? body.path.trim() : "";
  const isPhotoPath = path.includes("/photo-");
  if (!path || path.startsWith("/") || path.includes("..") || path.includes(String.fromCharCode(92)) ||
      !(path.startsWith("avatars/") || path.startsWith("mo/") || isPhotoPath)) {
    return reply(400, { error: "Đường dẫn ảnh không hợp lệ." });
  }

  // Không xóa object còn được bất kỳ bản ghi ảnh nào tham chiếu.
  const { data: references, error: referenceError } = await admin
    .from("member_media")
    .select("id")
    .eq("url", path)
    .limit(1);
  if (referenceError) return reply(500, { error: "Không kiểm tra được ảnh đang được sử dụng." });
  if (references?.length) return reply(409, { error: "Ảnh cũ vẫn đang được bản ghi khác sử dụng; giữ nguyên file." });

  // Chỉ cho phép dọn file có lịch sử thay ảnh tương ứng, không mở quyền xóa kho ảnh chung.
  const allowedFields = path.startsWith("avatars/") ? ["avatar_url"] : ["anh_mo", "photo_url"];
  const { data: history, error: historyError } = await admin
    .from("member_changes")
    .select("field, source")
    .eq("old_value", path)
    .in("field", allowedFields)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (historyError) return reply(500, { error: "Không kiểm tra được lịch sử thay ảnh." });
  if (!history) return reply(403, { error: "Không có lịch sử thay ảnh hợp lệ cho file này." });

  const source = String(history.source ?? "");
  const memberAllowed =
    (history.field === "avatar_url" && source === "avatar-member") ||
    (history.field === "anh_mo" && source === "thay-mo-member");
  const adminAllowed =
    (history.field === "avatar_url" && source === "avatar-admin") ||
    (history.field === "anh_mo" && source === "thay-mo-admin") ||
    (history.field === "photo_url" && source === "photo-replace-admin");
  if (!(role === "member" ? memberAllowed : adminAllowed)) {
    return reply(403, { error: "Lịch sử thay ảnh không khớp quyền hiện tại." });
  }

  const { error: removeError } = await admin.storage.from("gia-pha-media").remove([path]);
  if (removeError) return reply(500, { error: `Không xóa được file trong kho: ${removeError.message}` });
  return reply(200, { ok: true, deleted: true });
});
