import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { SupabaseClient } from '@supabase/supabase-js';

export const APP_BACKUP_TABLES = [
  'members',
  'pending_requests',
  'app_settings',
  'print_editions',
  'member_media',
  'member_stories',
  'member_changes',
  'exports',
  'member_confirmations',
  'member_editor_identities',
  'member_editor_identity_change_requests',
  'member_login_events',
  'member_app_open_events',
  'member_real_name_change_requests',
  'device_notifications',
  'member_story_proposals',
  'admin_contact_settings',
  'family_announcements',
  'announcement_read_receipts',
  'shared_lunar_anniversaries',
] as const;

const BUCKET = 'gia-pha-media';
type BackupManifest = { format: string; version: number; project_id: string; created_at: string; tables: string[]; storage_bucket: string; storage_files: string[]; storage_mime_types?: Record<string, string>; includes_auth_credentials: false };

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes.slice().buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}

function isSafeArchivePath(path: string): boolean {
  return Boolean(path) && !path.startsWith('/') && !path.includes('\\') &&
    !path.split('/').some((part) => part === '..' || part === '' || part === '.');
}

async function readAllRows(client: SupabaseClient, table: string) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from(table).select('*').range(from, from + 499);
    if (error) throw new Error(`Không đọc được bảng ${table}: ${error.message}`);
    rows.push(...(data || []).map((source) => {
      const safe = { ...source } as Record<string, unknown>;
      // Không đưa hash xác thực thiết bị vào file mang ra khỏi hệ thống.
      for (const key of Object.keys(safe)) if (/token_hash/i.test(key)) delete safe[key];
      return safe;
    }));
    if (!data || data.length < 500) break;
  }
  return rows;
}

async function listAllFiles(client: SupabaseClient, prefix = ''): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 100) {
    const { data, error } = await client.storage.from(BUCKET).list(prefix, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });
    if (error) throw new Error(`Không đọc được danh sách ảnh ${prefix}: ${error.message}`);
    const items = data || [];
    for (const item of items) {
      const path = prefix ? `${prefix}/${item.name}` : item.name;
      if (!item.id && !item.metadata) paths.push(...await listAllFiles(client, path));
      else paths.push(path);
    }
    if (items.length < 100) break;
  }
  return paths;
}

export async function downloadFullAppBackup(client: SupabaseClient, projectId: string, csv: string) {
  const files: Record<string, Uint8Array> = {};
  const tableData: Record<string, unknown[]> = {};
  for (const table of APP_BACKUP_TABLES) {
    const rows = await readAllRows(client, table);
    tableData[table] = rows;
    files[`data/${table}.json`] = strToU8(JSON.stringify(rows, null, 2));
  }
  files['data/thanh-vien.csv'] = strToU8(csv);
  const storageFiles = await listAllFiles(client);
  const included: string[] = [];
  const mimeTypes: Record<string, string> = {};
  for (const path of storageFiles) {
    const { data, error } = await client.storage.from(BUCKET).download(path);
    if (error) throw new Error(`Không tải được ảnh/tệp ${path}: ${error.message}`);
    files[`storage/${BUCKET}/${path}`] = new Uint8Array(await data.arrayBuffer());
    included.push(path);
    mimeTypes[path] = data.type || 'application/octet-stream';
  }
  const manifest: BackupManifest = {
    format: 'app-nhac-gio-full-backup',
    version: 1,
    project_id: projectId,
    created_at: new Date().toISOString(),
    tables: [...APP_BACKUP_TABLES],
    storage_bucket: BUCKET,
    storage_files: included,
    storage_mime_types: mimeTypes,
    includes_auth_credentials: false,
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  // SHA-256 cho mọi tệp trong ZIP (kể cả manifest), trừ chính sha256.txt.
  const checksumLines: string[] = [];
  for (const [path, bytes] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    checksumLines.push(`${await sha256Hex(bytes)}  ${path}`);
  }
  files['sha256.txt'] = strToU8(`${checksumLines.join('\n')}\n`);
  const zip = zipSync(files, { level: 6 });
  const blob = new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `app-nhac-gio-sao-luu-day-du-${new Date().toISOString().slice(0,10)}.zip`;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { people: (tableData.members || []).length, tables: APP_BACKUP_TABLES.length, files: included.length, bytes: zip.length };
}

export async function restoreFullAppBackup(client: SupabaseClient, projectId: string, file: File) {
  if (!file.name.toLowerCase().endsWith('.zip')) throw new Error('Vui lòng chọn file sao lưu .zip.');
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifestBytes = archive['manifest.json'];
  if (!manifestBytes) throw new Error('File không có manifest sao lưu hợp lệ.');
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  if (manifest.format !== 'app-nhac-gio-full-backup' || manifest.version !== 1) throw new Error('Định dạng sao lưu không đúng của APP NHẮC GIỖ.');
  if (manifest.project_id !== projectId) throw new Error('Bản sao lưu thuộc dự án Supabase khác. Đã dừng để tránh ghi nhầm dữ liệu.');
  if (manifest.includes_auth_credentials !== false) throw new Error('Gói sao lưu không hợp lệ: không chấp nhận thông tin đăng nhập.');

  // Kiểm tra toàn bộ ZIP trước khi ghi bất kỳ dữ liệu nào lên Supabase.
  const checksumBytes = archive['sha256.txt'];
  if (!checksumBytes) throw new Error('Bản sao lưu thiếu sha256.txt; đã dừng trước khi khôi phục.');
  const expectedHashes = new Map<string, string>();
  for (const line of strFromU8(checksumBytes).split(/\r?\n/).filter(Boolean)) {
    const match = line.match(/^([a-f0-9]{64})  (.+)$/i);
    if (!match || !isSafeArchivePath(match[2]) || expectedHashes.has(match[2])) {
      throw new Error('Danh sách SHA-256 không hợp lệ; đã dừng trước khi khôi phục.');
    }
    expectedHashes.set(match[2], match[1].toLowerCase());
  }
  const archivePaths = Object.keys(archive).filter((path) => path !== 'sha256.txt');
  if (archivePaths.some((path) => !isSafeArchivePath(path))) {
    throw new Error('ZIP chứa đường dẫn không an toàn; đã dừng trước khi khôi phục.');
  }
  if (expectedHashes.size !== archivePaths.length || archivePaths.some((path) => !expectedHashes.has(path))) {
    throw new Error('Danh sách SHA-256 không khớp các tệp trong ZIP; đã dừng trước khi khôi phục.');
  }
  for (const path of archivePaths) {
    const actual = await sha256Hex(archive[path]);
    if (actual !== expectedHashes.get(path)) {
      throw new Error(`Tệp ${path} bị sai mã kiểm tra SHA-256; chưa khôi phục dữ liệu nào.`);
    }
  }

  const order = [...APP_BACKUP_TABLES];
  if (!Array.isArray(manifest.tables) || manifest.tables.length !== order.length ||
      new Set(manifest.tables).size !== order.length ||
      order.some((table) => !manifest.tables.includes(table)) ||
      manifest.storage_bucket !== BUCKET || !Array.isArray(manifest.storage_files) ||
      new Set(manifest.storage_files).size !== manifest.storage_files.length) {
    throw new Error('Danh mục bảng hoặc kho ảnh trong manifest không hợp lệ; chưa khôi phục gì.');
  }
  if (!archive['data/thanh-vien.csv']) throw new Error('Bản sao lưu thiếu file CSV thành viên; chưa khôi phục gì.');

  // Chỉ chấp nhận đúng các tệp thuộc cấu trúc backup của APP; không ghi dữ liệu
  // từ những đường dẫn lạ được nhét thêm vào ZIP.
  const allowedPaths = new Set<string>([
    'manifest.json',
    'data/thanh-vien.csv',
    ...order.map((table) => `data/${table}.json`),
    ...manifest.storage_files.map((path) => `storage/${BUCKET}/${path}`),
  ]);
  if (archivePaths.some((path) => !allowedPaths.has(path)) ||
      [...allowedPaths].some((path) => !archive[path])) {
    throw new Error('Cấu trúc ZIP không khớp danh mục trong manifest; chưa khôi phục gì.');
  }

  const decoded: Record<string, unknown[]> = {};
  for (const table of order) {
    const bytes = archive[`data/${table}.json`];
    if (!bytes) throw new Error(`Bản sao lưu thiếu dữ liệu bảng ${table}; chưa khôi phục gì.`);
    let rows: unknown;
    try {
      rows = JSON.parse(strFromU8(bytes));
    } catch {
      throw new Error(`Dữ liệu bảng ${table} không phải JSON hợp lệ; chưa khôi phục gì.`);
    }
    if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`Dữ liệu bảng ${table} không hợp lệ; chưa khôi phục gì.`);
    }
    decoded[table] = rows;
  }
  for (const path of manifest.storage_files) {
    if (!isSafeArchivePath(path) || !archive[`storage/${BUCKET}/${path}`]) {
      throw new Error(`Đường dẫn hoặc tệp ảnh ${path} không hợp lệ; chưa khôi phục gì.`);
    }
  }
  // Restore data in dependency order with upsert; no rows are deleted.
  for (const table of order) {
    const rows = decoded[table];
    for (let i = 0; i < rows.length; i += 100) {
      let batch = rows.slice(i, i + 100) as Record<string, unknown>[];
      if (!batch.length) continue;
      // Các cột sinh tự động luôn để PostgreSQL tạo lại; nội dung lịch sử vẫn được giữ.
      if (table === 'member_editor_identities') {
        batch = batch.map((row) => { const copy = { ...row }; delete copy.normalized_editor_name; return copy; });
      }
      if (table === 'member_login_events' || table === 'member_app_open_events') {
        batch = batch.map((row) => { const copy = { ...row }; delete copy.id; return copy; });
        const { error } = await client.from(table).insert(batch);
        if (error) throw new Error(`Khôi phục bảng ${table} bị dừng: ${error.message}. Các bảng trước đó có thể đã được khôi phục; dữ liệu hiện có không bị xóa.`);
      } else {
        const { error } = await client.from(table).upsert(batch);
        if (error) throw new Error(`Khôi phục bảng ${table} bị dừng: ${error.message}. Các bảng trước đó có thể đã được khôi phục; dữ liệu hiện có không bị xóa.`);
      }
    }
  }
  for (const path of manifest.storage_files || []) {
    const bytes = archive[`storage/${BUCKET}/${path}`];
    if (!bytes) throw new Error(`Thiếu tệp ảnh ${path} trong ZIP.`);
    const { error } = await client.storage.from(BUCKET).upload(path, bytes, { upsert: true, contentType: manifest.storage_mime_types?.[path] || 'application/octet-stream' });
    if (error) throw new Error(`Khôi phục tệp ${path} bị dừng: ${error.message}`);
  }
  return { tables: order.length, rows: Object.values(decoded).reduce((sum, rows) => sum + rows.length, 0), files: (manifest.storage_files || []).length };
}
