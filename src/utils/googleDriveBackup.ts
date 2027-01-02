const GOOGLE_CLIENT_ID = '566616479075-ah3tjicio9hct48fomvmvkm8r0dfrq4p.apps.googleusercontent.com';
const GOOGLE_SCRIPT = 'https://accounts.google.com/gsi/client';
const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const BACKUP_PREFIX = 'app-nhac-gio-sao-luu-';

type GoogleTokenResponse = { access_token?: string; error?: string; error_description?: string };
type GoogleIdentity = {
  accounts: { oauth2: { initTokenClient: (config: {
    client_id: string; scope: string; callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => { requestAccessToken: (options?: { prompt?: string }) => void } } };
};
type DriveBackup = { id: string; name: string; createdTime: string; size?: string };

let scriptPromise: Promise<void> | null = null;
let cachedToken = '';
let tokenExpiresAt = 0;

async function loadGoogleIdentity(): Promise<GoogleIdentity> {
  const w = window as unknown as { google?: GoogleIdentity };
  if (w.google?.accounts?.oauth2) return w.google;
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_SCRIPT}"]`);
      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true });
        existing.addEventListener('error', () => reject(new Error('Không tải được dịch vụ đăng nhập Google.')), { once: true });
        if ((window as unknown as { google?: GoogleIdentity }).google?.accounts?.oauth2) resolve();
        return;
      }
      const script = document.createElement('script');
      script.src = GOOGLE_SCRIPT;
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('Không tải được dịch vụ đăng nhập Google.'));
      document.head.appendChild(script);
    });
  }
  await scriptPromise;
  const google = (window as unknown as { google?: GoogleIdentity }).google;
  if (!google?.accounts?.oauth2) throw new Error('Google chưa sẵn sàng. Vui lòng tải lại trang và thử lại.');
  return google;
}

export async function getDriveToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiresAt - 60_000) return cachedToken;
  const readyGoogle = (window as unknown as { google?: GoogleIdentity }).google;
  if (!readyGoogle?.accounts?.oauth2) {
    await loadGoogleIdentity();
    throw new Error('Google vừa được tải xong. Ông bấm nút thêm một lần nữa để xác nhận quyền Drive.');
  }
  const google = readyGoogle;
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.file',
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || 'Google không cấp quyền truy cập Drive.'));
          return;
        }
        cachedToken = response.access_token;
        tokenExpiresAt = Date.now() + 55 * 60_000;
        resolve(cachedToken);
      },
      error_callback: (error) => reject(new Error(error.message || 'Không mở được cửa sổ xác nhận Google.')),
    });
    client.requestAccessToken({ prompt: '' });
  });
}

async function driveRequest(path: string, init: RequestInit = {}) {
  const token = await getDriveToken();
  const response = await fetch(`${DRIVE_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, ...(init.headers || {}) },
  });
  if (!response.ok) {
    let message = `Google Drive báo lỗi ${response.status}.`;
    try {
      const body = await response.json();
      message = body.error?.message || message;
    } catch { /* giữ thông báo mặc định */ }
    throw new Error(message);
  }
  return response;
}

export async function uploadBackupToGoogleDrive(blob: Blob, fileName: string): Promise<DriveBackup> {
  // Tải nội dung ZIP trước, sau đó đặt tên/metadata bằng PATCH.
  // Cách hai bước này tránh lỗi Google phân tích nhầm multipart boundary thành JSON.
  const token = await getDriveToken();
  const mediaResponse = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=media&fields=id', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/zip' },
    body: blob,
  });
  if (!mediaResponse.ok) {
    let message = `Google Drive báo lỗi tải tệp ${mediaResponse.status}.`;
    try { const body = await mediaResponse.json(); message = body.error?.message || message; } catch { /* giữ thông báo mặc định */ }
    throw new Error(message);
  }
  const uploaded = await mediaResponse.json() as { id?: string };
  if (!uploaded.id) throw new Error('Google Drive chưa trả về mã tệp sau khi tải ZIP lên.');
  const metadata = {
    name: fileName,
    mimeType: 'application/zip',
    appProperties: { appName: 'APP_NHAC_GIO_BACKUP', backupFormat: 'full_zip_v2' },
  };
  const updateResponse = await driveRequest(`/files/${encodeURIComponent(uploaded.id)}?fields=id,name,createdTime,size`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
    body: JSON.stringify(metadata),
  });
  return await updateResponse.json() as DriveBackup;
}

export async function listGoogleDriveBackups(): Promise<DriveBackup[]> {
  const q = encodeURIComponent(`name contains '${BACKUP_PREFIX}' and mimeType = 'application/zip' and trashed = false`);
  const fields = encodeURIComponent('files(id,name,createdTime,size)');
  const response = await driveRequest(`/files?q=${q}&orderBy=createdTime%20desc&pageSize=30&fields=${fields}`);
  const data = await response.json() as { files?: DriveBackup[] };
  return data.files || [];
}

export async function deleteGoogleDriveBackup(id: string): Promise<void> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Mã file Google Drive không hợp lệ.');
  await driveRequest(`/files/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function downloadGoogleDriveBackup(id: string, name: string): Promise<File> {
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error('Mã file Google Drive không hợp lệ.');
  const response = await driveRequest(`/files/${encodeURIComponent(id)}?alt=media`);
  const blob = await response.blob();
  return new File([blob], name.endsWith('.zip') ? name : `${name}.zip`, { type: 'application/zip' });
}

// Tải sẵn thư viện trước khi người dùng bấm nút, để cửa sổ cấp quyền không bị trình duyệt chặn.
if (typeof window !== 'undefined') void loadGoogleIdentity().catch(() => undefined);
