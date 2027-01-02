import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import type { SupabaseClient } from '@supabase/supabase-js';

export const APP_BACKUP_TABLES = [
  'members', 'pending_requests', 'app_settings', 'print_editions', 'member_media',
  'member_stories', 'member_changes', 'exports', 'member_confirmations',
  'member_editor_identities', 'member_editor_identity_change_requests',
  'member_login_events', 'member_app_open_events', 'member_real_name_change_requests',
  'device_notifications', 'member_story_proposals', 'admin_contact_settings',
  'family_announcements', 'announcement_read_receipts', 'shared_lunar_anniversaries',
] as const;

const BUCKET = 'gia-pha-media';
type BackupManifest = {
  format: string; version: number; project_id: string; created_at: string;
  tables: string[]; storage_bucket: string; storage_files: string[];
  storage_mime_types?: Record<string, string>; includes_auth_credentials: false;
};
type FullBackupPayload = {
  format: 'app-nhac-gio-full-backup'; version: 2; project_id: string;
  created_at: string; tables: Record<string, Record<string, unknown>[]>;
};

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', bytes.slice().buffer as ArrayBuffer);
  return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, '0')).join('');
}
function isSafeArchivePath(path: string): boolean {
  return Boolean(path) && !path.startsWith('/') && !path.includes('\\') &&
    !path.split('/').some((part) => part === '..' || part === '' || part === '.');
}
function downloadZip(files: Record<string, Uint8Array>, projectId: string, shouldDownload = true) {
  const zip = zipSync(files, { level: 6 });
  const blob = new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' });
  const fileName = `app-nhac-gio-sao-luu-${projectId}-${new Date().toISOString().slice(0,10)}.zip`;
  if (shouldDownload) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
  return { bytes: zip.length, blob, fileName };
}
async function readAllRows(client: SupabaseClient, table: string) {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await client.from(table).select('*').range(from, from + 499);
    if (error) throw new Error(`Không đọc được bảng ${table}: ${error.message}`);
    rows.push(...(data || []).map((source) => {
      const safe = { ...source } as Record<string, unknown>;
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

/** ZIP tương thích bố cục bộ sao lưu Họ Lê: CSV, DOC-TRUOC, JSON tổng,
 * JSON kiểm tra, thư mục anh/ và SHA-256. Manifest giữ metadata cho restore. */
export async function downloadFullAppBackup(client: SupabaseClient, projectId: string, csv: string, options: { download?: boolean } = {}) {
  const createdAt = new Date().toISOString();
  const date = createdAt.slice(0, 10);
  const files: Record<string, Uint8Array> = {};
  const tables: Record<string, Record<string, unknown>[]> = {};
  const tableChecks: Record<string, { rows: number; sha256: string }> = {};
  for (const table of APP_BACKUP_TABLES) {
    const rows = await readAllRows(client, table);
    tables[table] = rows;
    const bytes = strToU8(JSON.stringify(rows));
    tableChecks[table] = { rows: rows.length, sha256: await sha256Hex(bytes) };
  }

  const payload: FullBackupPayload = {
    format: 'app-nhac-gio-full-backup', version: 2, project_id: projectId,
    created_at: createdAt, tables,
  };
  const jsonBytes = strToU8(JSON.stringify(payload));
  const csvBytes = strToU8(csv);
  files[`gia-pha-${date}.csv`] = csvBytes;
  files['DOC-TRUOC.txt'] = strToU8(
    'APP NHẮC GIỖ — HƯỚNG DẪN KHÔI PHỤC\n\n' +
    '1. Chỉ khôi phục file ZIP được tạo từ đúng APP NHẮC GIỖ và đúng dự án Supabase.\n' +
    '2. Trước khi khôi phục, hãy tải một bản sao lưu mới của dữ liệu hiện tại.\n' +
    '3. Ứng dụng kiểm tra manifest, SHA-256, danh sách bảng và toàn bộ ảnh trước khi ghi dữ liệu.\n' +
    '4. Khôi phục THAY TOÀN BỘ 20 bảng dữ liệu theo đúng thời điểm tạo file; dữ liệu thêm sau thời điểm sao lưu sẽ bị thay thế.\n' +
    '5. Ảnh/tư liệu trong kho APP cũng được đồng bộ đúng theo file sao lưu.\n' +
    '6. Không chứa mật khẩu hoặc thông tin xác thực tài khoản.\n' +
    '7. Cơ sở dữ liệu được thay trong một giao dịch; nếu lỗi, giao dịch tự hủy và giữ dữ liệu bảng cũ.\n'
  );
  files[`sao-luu-${projectId}-${date}.json`] = jsonBytes;

  const storageFiles = await listAllFiles(client);
  const mimeTypes: Record<string, string> = {};
  const storageChecks: Record<string, string> = {};
  for (const path of storageFiles) {
    const { data, error } = await client.storage.from(BUCKET).download(path);
    if (error) throw new Error(`Không tải được ảnh/tệp ${path}: ${error.message}`);
    const bytes = new Uint8Array(await data.arrayBuffer());
    files[`anh/${path}`] = bytes;
    mimeTypes[path] = data.type || 'application/octet-stream';
    storageChecks[path] = await sha256Hex(bytes);
  }

  const manifest: BackupManifest = {
    format: 'app-nhac-gio-full-backup', version: 2, project_id: projectId,
    created_at: createdAt, tables: [...APP_BACKUP_TABLES], storage_bucket: BUCKET,
    storage_files: storageFiles, storage_mime_types: mimeTypes,
    includes_auth_credentials: false,
  };
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  const verification = {
    format: 'app-nhac-gio-backup-verification', version: 1, project_id: projectId,
    created_at: createdAt, table_count: APP_BACKUP_TABLES.length,
    total_rows: Object.values(tables).reduce((sum, rows) => sum + rows.length, 0),
    tables: tableChecks, image_count: storageFiles.length, images: storageChecks,
    backup_json_sha256: await sha256Hex(jsonBytes), csv_sha256: await sha256Hex(csvBytes),
  };
  files[`kiem-${projectId}-${date}.json`] = strToU8(JSON.stringify(verification, null, 2));

  const checksumLines: string[] = [];
  for (const [name, bytes] of Object.entries(files).sort(([a], [b]) => a.localeCompare(b))) {
    checksumLines.push(`${await sha256Hex(bytes)}  ${name}`);
  }
  files['sha256.txt'] = strToU8(`${checksumLines.join('\n')}\n`);
  const archive = downloadZip(files, projectId, options.download !== false);
  return {
    people: (tables.members || []).length, tables: APP_BACKUP_TABLES.length,
    files: storageFiles.length, bytes: archive.bytes, blob: archive.blob, fileName: archive.fileName,
  };
}

/** Đọc nhanh thông tin hiển thị trong hộp xác nhận; chưa ghi dữ liệu. */
export async function inspectFullAppBackup(file: File, projectId: string) {
  if (!file.name.toLowerCase().endsWith('.zip')) throw new Error('Vui lòng chọn file sao lưu .zip.');
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifestBytes = archive['manifest.json'];
  if (!manifestBytes) throw new Error('File ZIP thiếu manifest.json.');
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  if (manifest.format !== 'app-nhac-gio-full-backup' || ![1, 2].includes(manifest.version)) {
    throw new Error('Định dạng sao lưu không đúng của APP NHẮC GIỖ.');
  }
  if (manifest.project_id !== projectId) throw new Error('File sao lưu thuộc dự án Supabase khác.');
  if (!Array.isArray(manifest.storage_files)) throw new Error('Danh sách ảnh/tư liệu trong file không hợp lệ.');
  let people = 0;
  if (manifest.version === 2) {
    const jsonName = Object.keys(archive).find((name) => /^sao-luu-[^/]+-\d{4}-\d{2}-\d{2}\.json$/.test(name));
    if (!jsonName) throw new Error('Không tìm thấy dữ liệu tổng trong file ZIP.');
    const payload = JSON.parse(strFromU8(archive[jsonName])) as FullBackupPayload;
    if (payload.format !== 'app-nhac-gio-full-backup' || payload.version !== 2 || payload.project_id !== projectId ||
        !Array.isArray(payload.tables?.members)) throw new Error('Dữ liệu thành viên trong file ZIP không hợp lệ.');
    people = payload.tables.members.length;
  } else {
    const memberBytes = archive['data/members.json'];
    if (!memberBytes) throw new Error('File sao lưu cũ thiếu data/members.json.');
    const rows = JSON.parse(strFromU8(memberBytes));
    if (!Array.isArray(rows)) throw new Error('Danh sách thành viên trong file sao lưu không hợp lệ.');
    people = rows.length;
  }
  return { people, images: manifest.storage_files.length, version: manifest.version };
}

export async function restoreFullAppBackup(client: SupabaseClient, projectId: string, file: File) {
  if (!file.name.toLowerCase().endsWith('.zip')) throw new Error('Vui lòng chọn file sao lưu .zip.');
  const archive = unzipSync(new Uint8Array(await file.arrayBuffer()));
  const manifestBytes = archive['manifest.json'];
  const checksumBytes = archive['sha256.txt'];
  if (!manifestBytes || !checksumBytes) throw new Error('File thiếu manifest.json hoặc sha256.txt; đã dừng trước khi khôi phục.');
  const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
  if (manifest.format !== 'app-nhac-gio-full-backup' || ![1, 2].includes(manifest.version)) {
    throw new Error('Định dạng sao lưu không đúng của APP NHẮC GIỖ.');
  }
  if (manifest.project_id !== projectId) throw new Error('Bản sao lưu thuộc dự án Supabase khác. Đã dừng để tránh ghi nhầm dữ liệu.');
  if (manifest.includes_auth_credentials !== false) throw new Error('Gói sao lưu không hợp lệ: không chấp nhận thông tin đăng nhập.');

  const expectedHashes = new Map<string, string>();
  for (const line of strFromU8(checksumBytes).split(/\r?\n/).filter(Boolean)) {
    const match = line.match(/^([a-f0-9]{64})  (.+)$/i);
    if (!match || !isSafeArchivePath(match[2]) || expectedHashes.has(match[2])) {
      throw new Error('Danh sách SHA-256 không hợp lệ; đã dừng trước khi khôi phục.');
    }
    expectedHashes.set(match[2], match[1].toLowerCase());
  }
  const archivePaths = Object.keys(archive).filter((name) => name !== 'sha256.txt');
  if (archivePaths.some((name) => !isSafeArchivePath(name)) ||
      expectedHashes.size !== archivePaths.length ||
      archivePaths.some((name) => !expectedHashes.has(name))) {
    throw new Error('Danh sách SHA-256 không khớp các tệp trong ZIP; đã dừng trước khi khôi phục.');
  }
  for (const name of archivePaths) {
    if (await sha256Hex(archive[name]) !== expectedHashes.get(name)) {
      throw new Error(`Tệp ${name} sai mã SHA-256; chưa khôi phục dữ liệu nào.`);
    }
  }

  const tablesAllowed = [...APP_BACKUP_TABLES];
  if (!Array.isArray(manifest.tables) || manifest.tables.length !== tablesAllowed.length ||
      new Set(manifest.tables).size !== tablesAllowed.length ||
      tablesAllowed.some((table) => !manifest.tables.includes(table)) ||
      manifest.storage_bucket !== BUCKET || !Array.isArray(manifest.storage_files) ||
      new Set(manifest.storage_files).size !== manifest.storage_files.length) {
    throw new Error('Danh mục bảng hoặc kho ảnh trong manifest không hợp lệ; chưa khôi phục gì.');
  }

  let decoded: Record<string, Record<string, unknown>[]>;
  const v2JsonName = Object.keys(archive).find((name) => /^sao-luu-[^/]+-\d{4}-\d{2}-\d{2}\.json$/.test(name));
  let verify: any = null;
  if (v2JsonName) {
    const payload = JSON.parse(strFromU8(archive[v2JsonName])) as FullBackupPayload;
    if (payload.format !== 'app-nhac-gio-full-backup' || payload.version !== 2 ||
        payload.project_id !== projectId || !payload.tables || typeof payload.tables !== 'object') {
      throw new Error('File JSON tổng không hợp lệ hoặc thuộc dự án khác; chưa khôi phục gì.');
    }
    decoded = payload.tables;
    const verifyName = Object.keys(archive).find((name) => /^kiem-[^/]+-\d{4}-\d{2}-\d{2}\.json$/.test(name));
    if (!verifyName) throw new Error('Bản sao lưu thiếu file kiểm tra kiem-*.json.');
    verify = JSON.parse(strFromU8(archive[verifyName]));
    if (verify.format !== 'app-nhac-gio-backup-verification' ||
        verify.backup_json_sha256 !== await sha256Hex(archive[v2JsonName])) {
      throw new Error('File kiểm tra không khớp với JSON dữ liệu; chưa khôi phục gì.');
    }
    for (const table of tablesAllowed) {
      const rows = decoded[table];
      if (!Array.isArray(rows) || verify.tables?.[table]?.rows !== rows.length ||
          verify.tables?.[table]?.sha256 !== await sha256Hex(strToU8(JSON.stringify(rows)))) {
        throw new Error(`Dữ liệu bảng ${table} không khớp file kiểm tra; chưa khôi phục gì.`);
      }
    }
    if (!Object.keys(decoded).every((table) => tablesAllowed.includes(table as typeof APP_BACKUP_TABLES[number]))) {
      throw new Error('JSON chứa bảng ngoài danh mục APP NHẮC GIỖ; chưa khôi phục gì.');
    }
    if (!archive['DOC-TRUOC.txt'] || !Object.keys(archive).some((name) => /^gia-pha-.*\.csv$/.test(name))) {
      throw new Error('Bản sao lưu thiếu hướng dẫn hoặc CSV; chưa khôi phục gì.');
    }
    const expected = new Set(['manifest.json', 'DOC-TRUOC.txt', v2JsonName, verifyName,
      ...Object.keys(archive).filter((name) => /^gia-pha-.*\.csv$/.test(name)),
      ...manifest.storage_files.map((path) => `anh/${path}`)]);
    if (archivePaths.some((name) => !expected.has(name)) || [...expected].some((name) => !archive[name])) {
      throw new Error('Cấu trúc ZIP không khớp manifest; chưa khôi phục gì.');
    }
    for (const path of manifest.storage_files) {
      if (!isSafeArchivePath(path) || !archive[`anh/${path}`] ||
          verify.images?.[path] !== await sha256Hex(archive[`anh/${path}`])) {
        throw new Error(`Ảnh ${path} không khớp file kiểm tra; chưa khôi phục gì.`);
      }
    }
  } else {
    const expected = new Set(['manifest.json', 'data/thanh-vien.csv',
      ...tablesAllowed.map((table) => `data/${table}.json`),
      ...manifest.storage_files.map((path) => `storage/${BUCKET}/${path}`)]);
    if (archivePaths.some((name) => !expected.has(name)) || [...expected].some((name) => !archive[name])) {
      throw new Error('Cấu trúc ZIP cũ không khớp manifest; chưa khôi phục gì.');
    }
    decoded = {};
    for (const table of tablesAllowed) {
      try { decoded[table] = JSON.parse(strFromU8(archive[`data/${table}.json`])) as Record<string, unknown>[]; }
      catch { throw new Error(`Dữ liệu bảng ${table} không hợp lệ; chưa khôi phục gì.`); }
    }
    for (const path of manifest.storage_files) {
      if (!isSafeArchivePath(path) || !archive[`storage/${BUCKET}/${path}`]) {
        throw new Error(`Ảnh ${path} không hợp lệ; chưa khôi phục gì.`);
      }
    }
  }

  for (const table of tablesAllowed) {
    const rows = decoded[table];
    if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`Dữ liệu bảng ${table} không hợp lệ; chưa khôi phục gì.`);
    }
  }

  // Upload snapshot objects first. If an upload fails, the database is untouched
  // and retrying the same ZIP safely overwrites the same object paths.
  for (const path of manifest.storage_files) {
    const archivePath = v2JsonName ? `anh/${path}` : `storage/${BUCKET}/${path}`;
    const { error } = await client.storage.from(BUCKET).upload(path, archive[archivePath], {
      upsert: true, contentType: manifest.storage_mime_types?.[path] || 'application/octet-stream',
    });
    if (error) throw new Error(`Tải ảnh ${path} lên bị dừng trước khi thay dữ liệu: ${error.message}. Có thể chọn lại cùng file để thử lại.`);
  }

  // One database RPC replaces all 20 tables in a single PostgreSQL transaction.
  // The server checks the signed-in Admin role again before deleting any row.
  const { data, error } = await client.rpc('restore_app_nhac_gio_full_backup', { p_tables: decoded });
  if (error) throw new Error(`Chưa thay được dữ liệu: ${error.message}. Giao dịch cơ sở dữ liệu đã bị hủy; dữ liệu bảng cũ vẫn được giữ.`);

  // Storage is outside PostgreSQL transactions: remove files absent from the
  // selected snapshot only after the database transaction has committed.
  const keep = new Set(manifest.storage_files);
  const currentFiles = await listAllFiles(client);
  const staleFiles = currentFiles.filter((path) => !keep.has(path));
  for (let i = 0; i < staleFiles.length; i += 100) {
    const { error: removeError } = await client.storage.from(BUCKET).remove(staleFiles.slice(i, i + 100));
    if (removeError) {
      throw new Error(`Dữ liệu 20 bảng đã được thay đúng snapshot, nhưng chưa xóa hết ảnh cũ: ${removeError.message}. Hãy chạy lại cùng file sao lưu để hoàn tất dọn ảnh.`);
    }
  }

  return {
    tables: Number(data?.tables ?? tablesAllowed.length),
    rows: Number(data?.rows ?? Object.values(decoded).reduce((sum, rows) => sum + rows.length, 0)),
    files: manifest.storage_files.length,
  };
}
