import { supabase } from '../lib/supabase';
import { downloadFullAppBackup, inspectFullAppBackup, restoreFullAppBackup } from '../utils/fullAppBackup';
import { downloadGoogleDriveBackup, getDriveToken, listGoogleDriveBackups, uploadBackupToGoogleDrive } from '../utils/googleDriveBackup';
import { EXCEL_TEMPLATE_URL, formatIssue, parseGiaPhaRows, readImportFileRows, type ExcelIssue } from '../utils/excelImport';
import { HelpButton } from './HuongDan';
import React, { useMemo, useRef, useState } from 'react';
import {
  CloudUpload,
  Download,
  FileSpreadsheet,
  KeyRound,
  Fingerprint,
  LogOut,
  Smartphone,
  Upload,
  X,
} from 'lucide-react';
import { Member, MemberChange, PendingRequest, UserRole } from '../types/genealogy';
import { CompareChangesModal } from './CompareChangesModal';
import { FinalExportSection, type FinalExportReason } from './FinalExportSection';
import { buildMemberDiff, SelectedWritePlan } from '../utils/diffCompare';
import { branchExportLosses, collectAllMembers, collectBranchFromGeneration, collectBranchFromPerson, downloadBranchExcel } from '../utils/excelBranchExport';
import { PasswordInput } from './PasswordInput';
import { serializeMemberChangesCsv } from '../utils/changeLog';
import {
  ExportRecord,
  MemberChangesResult,
  VersionConflictError,
} from '../hooks/useGenealogyStore';
import {
  parseBackupJson,
  parseCSVToMembers,
  serializeMembersCsv,
  triggerFileDownload,
} from '../utils/csv';

interface LoginModalProps {
  open: boolean;
  currentRole: UserRole;
  onLogin: (password: string, asAdmin?: boolean) => Promise<UserRole | null>;
  onPasskeyLogin?: (conditional?: boolean) => Promise<UserRole | null>;
  onPasskeyRegister?: () => Promise<void>;
  onLogout: () => void;
  onClose: () => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  open,
  currentRole,
  onLogin,
  onPasskeyLogin,
  onPasskeyRegister,
  onLogout,
  onClose,
}) => {
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyErr, setPasskeyErr] = useState('');
  const showPasskey = typeof window !== 'undefined' && window.location.hostname === 'app-nhac-gio.vercel.app';

  if (!open) return null;
  // Lệnh 037: một ô mật khẩu, một nút ĐĂNG NHẬP. App tự thử tài khoản
  // Thành viên rồi Admin; mật khẩu nào khớp vào đúng quyền đó, sai báo chung.
  const doLogin = async () => {
    if (busy) return;
    setBusy(true);
    const matched = await onLogin(password);
    setBusy(false);
    if (!matched) {
      setErr('Mật khẩu không đúng. Vui lòng kiểm tra lại.');
      return;
    }
    setPassword('');
    setErr('');
    onClose();
  };
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void doLogin();
  };

  const runPasskeyLogin = async (conditional = false) => {
    if (!onPasskeyLogin || passkeyBusy) return;
    setPasskeyBusy(true);
    setPasskeyErr('');
    try {
      const role = await onPasskeyLogin(conditional);
      if (role) onClose();
    } catch (e) {
      setPasskeyErr(e instanceof Error ? e.message : 'Không đăng nhập được bằng Passkey.');
    } finally {
      setPasskeyBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div className="bg-[#fdfaf3] w-full max-w-md rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden">
        <div className="px-5 py-4 bg-gradient-to-r from-red-900 to-stone-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="w-5 h-5 text-amber-300" />
            <h2 className="font-bold text-base">Đăng Nhập Phân Quyền Gia Phả</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-white border border-stone-200 space-y-1.5">
            <div className="text-stone-500">Quyền hiện tại của bạn:</div>
            <div className="font-extrabold text-sm text-red-900 flex items-center justify-between">
              <span>
                {currentRole === 'admin'
                  ? '🛡️ Quản trị viên (Admin)'
                  : currentRole === 'member'
                  ? '👤 Thành viên dòng họ'
                  : '👁️ Khách xem (Mặc định)'}
              </span>
              {currentRole !== 'guest' && (
                <button
                  type="button"
                  onClick={() => {
                    onLogout();
                    onClose();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-stone-200 hover:bg-stone-300 text-stone-800 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" /> Đăng xuất
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="block font-bold text-stone-700 mb-1">
              Nhập mật khẩu Thành viên hoặc Admin:
            </label>
            <PasswordInput
              value={password}
              onChange={setPassword}
              placeholder="Nhập mật khẩu để nâng quyền..."
              autoFocus
            />
            {err && <p className="text-red-700 font-semibold mt-1.5">{err}</p>}
          </div>

          {/* 16/12/2026 anh Hán chốt: dưới ô mật khẩu chỉ 1 nút ĐĂNG NHẬP.
              Mật khẩu của vai trò nào thì vào đúng tư cách đó
              (loginWithPassword tự thử cả hai, quyền lấy từ app_metadata). */}
          <button
            type="submit"
            disabled={busy}
            data-nut-dang-nhap
            className="w-full px-4 py-2.5 rounded-xl bg-red-800 hover:bg-red-900 text-white font-bold cursor-pointer disabled:opacity-50"
          >
            {busy ? 'ĐANG ĐĂNG NHẬP…' : 'ĐĂNG NHẬP'}
          </button>
          {showPasskey && currentRole === 'guest' && onPasskeyLogin && (
            <div className="space-y-2 border-t border-stone-200 pt-3">
              <button
                type="button"
                disabled={passkeyBusy}
                onClick={() => void runPasskeyLogin(false)}
                className="w-full px-4 py-2.5 rounded-xl border border-amber-800 text-red-900 font-bold hover:bg-amber-50 disabled:opacity-50 inline-flex items-center justify-center gap-2"
              >
                <Fingerprint className="w-4 h-4" /> {passkeyBusy ? 'ĐANG XÁC THỰC…' : 'ĐĂNG NHẬP VÂN TAY / KHUÔN MẶT'}
              </button>
              <p className="text-[11px] text-stone-500 text-center">Chỉ dùng được sau khi tài khoản đã đăng ký Passkey trên thiết bị.</p>
              {passkeyErr && <p className="text-red-700 font-semibold">{passkeyErr}</p>}
            </div>
          )}
          {showPasskey && currentRole !== 'guest' && onPasskeyRegister && (
            <div className="border-t border-stone-200 pt-3 space-y-2">
              <button type="button" disabled={passkeyBusy} onClick={async () => {
                setPasskeyBusy(true); setPasskeyErr('');
                try { await onPasskeyRegister(); }
                catch (e) { setPasskeyErr(e instanceof Error ? e.message : 'Không đăng ký được Passkey.'); }
                finally { setPasskeyBusy(false); }
              }} className="w-full px-4 py-2.5 rounded-xl border border-amber-800 text-red-900 font-bold hover:bg-amber-50 disabled:opacity-50 inline-flex items-center justify-center gap-2">
                <Fingerprint className="w-4 h-4" /> {passkeyBusy ? 'ĐANG ĐĂNG KÝ…' : 'ĐĂNG KÝ VÂN TAY / KHUÔN MẶT CHO TÀI KHOẢN NÀY'}
              </button>
              <p className="text-[11px] text-stone-500">Chỉ đăng ký sau khi đã vào bằng đúng mật khẩu Admin hoặc Thành viên.</p>
              {passkeyErr && <p className="text-red-700 font-semibold">{passkeyErr}</p>}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};

interface AdminBackupModalProps {
  open: boolean;
  members: Member[];
  requests: PendingRequest[];
  supabaseNeedsSeed: boolean;
  isSupabaseConfigured: boolean;
  editorName: string;
  onEditorNameChange: (name: string) => void;
  onSeedBundledToSupabase: () => Promise<void>;
  /** Ghi theo kế hoạch đã xác nhận ở màn hình So sánh (mục 2). */
  onCommitImport: (
    plan: SelectedWritePlan,
    label: string,
    ctx: { confirmedBy: string; changedBy: string },
  ) => Promise<void>;
  /** Đọc toàn bộ nhật ký sửa để xuất kèm; chưa kích hoạt thì available=false. */
  fetchAllMemberChanges?: () => Promise<MemberChangesResult>;
  fetchChangesForMembers?: (ids: string[]) => Promise<MemberChangesResult>;
  fetchChangesSince?: (sinceIso: string | null) => Promise<MemberChangesResult>;
  fetchFreshMembers?: () => Promise<Member[]>;
  getLastExportAt?: () => Promise<string | null>;
  recordExport?: (record: ExportRecord) => Promise<void>;
  prepareProposed?: (proposed: Member[], replaceAll: boolean) => Member[];
  /** Kiểm tra mật khẩu Admin (thay toàn bộ phải nhập lại). */
  /** Lệnh 024: kiểm thật mật khẩu Admin cho bước Thay toàn bộ. */
  onCheckAdminPassword?: (password?: string) => Promise<boolean>;
  /** Mục 4: ghi lý do xuất bản cuối vào nhật ký (trước khi tải file). */
  onLogFinalExportReasons?: (reasons: FinalExportReason[]) => Promise<void>;
  onClose: () => void;
}

export const AdminBackupModal: React.FC<AdminBackupModalProps> = ({
  open,
  members,
  requests,
  supabaseNeedsSeed,
  isSupabaseConfigured,
  editorName,
  onEditorNameChange,
  onSeedBundledToSupabase,
  onCommitImport,
  fetchAllMemberChanges,
  fetchChangesForMembers,
  fetchChangesSince,
  fetchFreshMembers,
  getLastExportAt,
  recordExport,
  prepareProposed,
  onCheckAdminPassword,
  onLogFinalExportReasons,
  onClose,
}) => {
  const csvInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceAllMode, setReplaceAllMode] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [busy, setBusy] = useState(false);
  // Màn hình So sánh trước khi nhập (mục 2): hủy = không ghi gì.
  const [compareState, setCompareState] = useState<{
    current: Member[];
    proposed: Member[];
    label: string;
    fileName: string;
    history: MemberChange[];
    historyAvailable: boolean;
    notice?: string;
    /** Lệnh 013: id người mới nhập Excel chưa có bố (R2 điền sẵn lý do). */
    unlinkedNewIds?: string[];
    nonce: number;
  } | null>(null);
  // Lệnh 013 (Excel): hook phải đứng trước câu return bên dưới, kẻo mở hộp là trang trắng.
  const excelInputRef = useRef<HTMLInputElement>(null);
  const fullZipInputRef = useRef<HTMLInputElement>(null);
  const [restorePreview, setRestorePreview] = useState<{ file: File; people: number; images: number; version: number; phrase: string } | null>(null);
  const [checkingRestoreFile, setCheckingRestoreFile] = useState(false);
  const [restoreStatusMsg, setRestoreStatusMsg] = useState('');
  const [driveBackups, setDriveBackups] = useState<{ id: string; name: string; createdTime: string; size?: string }[]>([]);
  const [confirmDriveBackup, setConfirmDriveBackup] = useState(false);
  const [deleteDriveBackup, setDeleteDriveBackup] = useState<{ id: string; name: string } | null>(null);
  const [excelIssues, setExcelIssues] = useState<{ errors: ExcelIssue[]; warnings: ExcelIssue[] } | null>(null);
  const [branchMode, setBranchMode] = useState<'total' | 'generation' | 'branch'>('total');
  const [branchRootId, setBranchRootId] = useState('');
  const [branchSearch, setBranchSearch] = useState('');
  const [branchDoi, setBranchDoi] = useState<number>(1);
  const doiOptions = useMemo(() => [...new Set(members.map(m => m.doi))].sort((a,b) => a-b), [members]);
  const branchRoots = useMemo(() => members.filter(m => m.vai_tro !== 'vo_dau').sort((a,b) => a.doi-b.doi || a.ho_ten.localeCompare(b.ho_ten,'vi')), [members]);
  const branchSel = useMemo(() => branchMode === 'branch'
    ? collectBranchFromPerson(members, branchRootId)
    : branchMode === 'total' ? collectAllMembers(members) : collectBranchFromGeneration(members, branchDoi),
    [members, branchMode, branchDoi, branchRootId]);

  const getBackupProjectId = () => {
    const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
    if (!url) throw new Error('Thiếu cấu hình Supabase URL; không thể sao lưu/khôi phục.');
    const hostname = new URL(url).hostname;
    const projectId = hostname.split('.')[0];
    if (!projectId || !hostname.endsWith('.supabase.co')) {
      throw new Error('Không xác định được mã dự án Supabase; đã dừng để tránh ghi nhầm dữ liệu.');
    }
    return projectId;
  };

  const handleFullZipExport = async () => {
    if (busy) return;
    if (!supabase || !isSupabaseConfigured) {
      setStatusMsg('Chưa kết nối Supabase nên chưa thể sao lưu đầy đủ.');
      return;
    }
    setBusy(true);
    setStatusMsg('');
    try {
      const result = await downloadFullAppBackup(supabase, getBackupProjectId(), serializeMembersCsv(members));
      setStatusMsg(`Đã tạo bản sao lưu đầy đủ: ${result.people} người, ${result.tables} bảng, ${result.files} tệp ảnh.`);
    } catch (err) {
      setStatusMsg(`Chưa sao lưu được: ${err instanceof Error ? err.message : 'lỗi không xác định'}`);
    } finally {
      setBusy(false);
    }
  };


  const handleGoogleDriveBackup = async () => {
    if (busy || !supabase || !isSupabaseConfigured) return;
    setBusy(true);
    setStatusMsg('Đang kết nối Google Drive…');
    try {
      // Xin quyền ngay trong thao tác bấm nút để trình duyệt cho phép cửa sổ Google.
      await getDriveToken();
      setStatusMsg('Đã kết nối. Đang tạo file ZIP đầy đủ từ dữ liệu APP…');
      const archive = await downloadFullAppBackup(supabase, getBackupProjectId(), serializeMembersCsv(members), { download: false });
      const saved = await uploadBackupToGoogleDrive(archive.blob, archive.fileName);
      setStatusMsg(`Đã sao lưu lên Google Drive thành công: ${saved.name} — ${archive.people} người, ${archive.tables} bảng, ${archive.files} tệp ảnh.`);
      setDriveBackups(await listGoogleDriveBackups());
    } catch (err) {
      setStatusMsg(`Chưa sao lưu được lên Google Drive: ${err instanceof Error ? err.message : 'lỗi không xác định'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleLoadGoogleDriveBackups = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg('Đang mở danh sách bản sao lưu Google Drive…');
    try {
      await getDriveToken();
      const files = await listGoogleDriveBackups();
      setDriveBackups(files);
      setStatusMsg(files.length ? `Tìm thấy ${files.length} bản sao lưu trên Google Drive.` : 'Chưa tìm thấy file sao lưu APP NHẮC GIỖ trên Google Drive.');
    } catch (err) {
      setStatusMsg(`Chưa đọc được Google Drive: ${err instanceof Error ? err.message : 'lỗi không xác định'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleChooseGoogleDriveBackup = async (backup: { id: string; name: string }) => {
    if (busy || !supabase || !isSupabaseConfigured) return;
    setBusy(true);
    setStatusMsg(`Đang tải bản sao lưu ${backup.name} từ Google Drive…`);
    try {
      await getDriveToken();
      const file = await downloadGoogleDriveBackup(backup.id, backup.name);
      const info = await inspectFullAppBackup(file, getBackupProjectId());
      setRestorePreview({ file, ...info, phrase: '' });
      setStatusMsg(`Đã tải và kiểm tra file ${backup.name}. Xem kỹ thông tin rồi mới xác nhận khôi phục.`);
    } catch (err) {
      setStatusMsg(`Không dùng được bản sao lưu Google Drive: ${err instanceof Error ? err.message : 'lỗi không xác định'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFullZipRestore = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || busy || checkingRestoreFile) return;
    if (!supabase || !isSupabaseConfigured) {
      setStatusMsg('Chưa kết nối Supabase nên chưa thể khôi phục.');
      return;
    }
    setCheckingRestoreFile(true);
    setStatusMsg('');
    setRestoreStatusMsg('');
    try {
      const info = await inspectFullAppBackup(file, getBackupProjectId());
      setRestorePreview({ file, ...info, phrase: '' });
    } catch (err) {
      const message = `Không đọc được file sao lưu: ${err instanceof Error ? err.message : 'lỗi không xác định'}`;
      setStatusMsg(message);
      setRestoreStatusMsg(message);
    } finally {
      setCheckingRestoreFile(false);
    }
  };

  const confirmFullZipRestore = async () => {
    if (!restorePreview || busy || restorePreview.phrase.trim().toLocaleUpperCase('vi') !== `GHI DE ${members.length}`) return;
    if (!supabase || !isSupabaseConfigured) {
      setStatusMsg('Chưa kết nối Supabase nên chưa thể khôi phục.');
      return;
    }
    const file = restorePreview.file;
    setBusy(true);
    setStatusMsg('Bước 1/3: Đang tạo bản sao lưu an toàn của dữ liệu APP hiện tại…');
    setRestoreStatusMsg('Bước 1/3: Đang tạo bản sao lưu an toàn của dữ liệu APP hiện tại…');
    try {
      await downloadFullAppBackup(supabase, getBackupProjectId(), serializeMembersCsv(members));
      setStatusMsg('Bước 2/3: Đã tạo bản sao lưu an toàn. Đang kiểm tra ZIP, SHA-256 và thay toàn bộ 20 bảng theo snapshot…');
      setRestoreStatusMsg('Bước 2/3: Đã tạo bản sao lưu an toàn. Đang kiểm tra ZIP, SHA-256 và thay toàn bộ 20 bảng theo snapshot…');
      const result = await restoreFullAppBackup(supabase, getBackupProjectId(), file);
      const successMessage = `KHÔI PHỤC THÀNH CÔNG! Đã thay toàn bộ snapshot: ${result.rows} bản ghi ở ${result.tables} bảng và ${result.files} tệp ảnh. Dữ liệu hiện tại đã được thay bằng đúng nội dung trong file sao lưu.`;
      setStatusMsg(successMessage);
      setRestoreStatusMsg(successMessage);
      setRestorePreview(null);
    } catch (err) {
      const message = `Khôi phục chưa hoàn tất: ${err instanceof Error ? err.message : 'lỗi không xác định'}. File vẫn được giữ trong hộp xác nhận để ông có thể thử lại.`;
      setStatusMsg(message);
      setRestoreStatusMsg(message);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  const dateStamp = new Date().toISOString().slice(0, 10);

  const handleExportCsv = async (finalReasons?: FinalExportReason[]) => {
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
    const fileName = finalReasons
      ? `gia-pha-mau-ban-cuoi-${stamp}.csv`
      : `gia-pha-mau-${stamp}.csv`;
    // Bản cuối: ghi lý do từng người chưa xác nhận vào nhật ký trước.
    if (finalReasons && onLogFinalExportReasons) {
      await onLogFinalExportReasons(finalReasons);
    }
    triggerFileDownload(serializeMembersCsv(members), fileName, 'text/csv;charset=utf-8;');

    // Kèm thay đổi kể từ lần xuất trước (member_changes) + toàn bộ nhật ký.
    let changesCount = 0;
    const extras: string[] = [];
    try {
      const lastExportAt = getLastExportAt ? await getLastExportAt() : null;
      if (fetchChangesSince) {
        const since = await fetchChangesSince(lastExportAt);
        if (since.available) {
          changesCount = since.rows.length;
          triggerFileDownload(
            serializeMemberChangesCsv(since.rows),
            'thay-doi-tu-ban-truoc.csv',
            'text/csv;charset=utf-8;',
          );
          extras.push(
            `Kèm thay-doi-tu-ban-truoc.csv (${changesCount} thay đổi kể từ lần xuất trước).`,
          );
        }
      }
      if (fetchAllMemberChanges) {
        const res = await fetchAllMemberChanges();
        if (res.available) {
          triggerFileDownload(
            serializeMemberChangesCsv(res.rows),
            'nhat-ky-sua.csv',
            'text/csv;charset=utf-8;',
          );
          extras.push(`Kèm nhat-ky-sua.csv (${res.rows.length} dòng nhật ký sửa).`);
        }
      }
    } catch {
      // Nhật ký chưa đọc được: CSV thành viên đã xuất xong, không chặn.
    }
    if (recordExport) {
      await recordExport({
        fileName,
        peopleCount: members.length,
        changesCount,
        exportedBy: editorName.trim(),
        note: finalReasons
          ? finalReasons.length === 0
            ? 'Xuất bản cuối: toàn họ đã xác nhận đủ.'
            : `Xuất bản cuối, người chưa xác nhận kèm lý do: ${finalReasons
                .map((r) => `${r.hoTen}: ${r.reason}`)
                .join(' | ')}`
          : undefined,
      });
    }
    setStatusMsg(
      `✅ Đã xuất ${finalReasons ? 'bản cuối ' : ''}${members.length} thành viên ra ${fileName} (26 cột, UTF-8 BOM). ${extras.join(' ')}`.trim(),
    );
  };

  const handleExportBranch = async () => {
    if (!branchSel.members.length || busy) return;
    setBusy(true);
    try {
      const root = branchRoots.find(m => m.id === branchRootId);
      const title = branchMode === 'total' ? 'Tổng gia phả'
        : branchMode === 'branch' ? `Nhánh ${root?.ho_ten ?? ''} (đời ${root?.doi ?? ''})`
        : `Từ đời ${branchDoi}`;
      const fileName = await downloadBranchExcel(members, branchSel, { title, exportedAt: new Date() });
      setStatusMsg(`Đã xuất ${branchSel.members.length} người ra ${fileName}.`);
    } catch (err) {
      setStatusMsg(`Chưa xuất được: ${err instanceof Error ? err.message : 'lỗi không rõ'}`);
    } finally { setBusy(false); }
  };


  // Lệnh 013: nhập gia phả từ file Excel mẫu (cột STT). Chỉ thêm người mới.
  const handleExcelFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setStatusMsg('');
    setExcelIssues(null);
    // Nhập Excel luôn là "chỉ thêm": tắt ô "Thay toàn bộ" nếu đang bật.
    setReplaceAllMode(false);
    try {
      const rows = await readImportFileRows(file);
      const res = parseGiaPhaRows(rows, members);
      setExcelIssues({ errors: res.errors, warnings: res.warnings });
      if (res.errors.length > 0) {
        setStatusMsg(`Chưa nhập được: file có ${res.errors.length} lỗi (chữ đỏ bên dưới). Sửa trong Excel rồi tải lại.`);
        return;
      }
      const base = [...members, ...res.added];
      const proposed = prepareProposed ? prepareProposed(base, false) : base;
      setCompareState({
        current: members,
        proposed,
        label: `Nhập Excel "${file.name}" (thêm ${res.added.length} người${res.unlinkedCount ? `, ${res.unlinkedCount} chưa nối` : ''})`,
        fileName: file.name,
        history: [],
        historyAvailable: false,
        notice: res.warnings.length
          ? `${res.warnings.length} cảnh báo vàng (vẫn lưu được): ${res.warnings.slice(0, 3).map(formatIssue).join(' | ')}${res.warnings.length > 3 ? ' …' : ''}`
          : undefined,
        unlinkedNewIds: res.added.filter((m) => m.vai_tro !== 'vo_dau' && !m.id_bo && m.doi > 1).map((m) => m.id),
        nonce: Date.now(),
      });
    } catch (err: any) {
      setStatusMsg(`Chưa nhập được: ${err?.message || 'file không đọc được'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>,
    format: 'csv' | 'json'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setBusy(true);
    setStatusMsg('');
    try {
      const text = await file.text();
      // File cũ chưa có cột id_me: giữ nguyên gán mẹ hiện tại theo ID,
      // tránh nhập file 22 cột làm mất thông tin mẹ đã gán.
      const preserveMothers = (imported: Member[], keepCurrentMothers = true): Member[] => {
        const currentById = new Map(members.map((m) => [m.id, m]));
        return imported.map((m) => {
          const cur = currentById.get(m.id);
          return {
            ...m,
            // File có cột id_me thì tôn trọng file; file cũ mới giữ mẹ hiện tại.
            id_me: keepCurrentMothers ? (cur?.id_me ?? m.id_me ?? '') : (m.id_me ?? ''),
            // Mục 4: file CSV/JSON cũ không mang trạng thái xác nhận cả họ
            // — giữ nguyên trạng thái hiện tại, nhập file không xóa xác nhận.
            xac_nhan: cur?.xac_nhan ?? m.xac_nhan ?? 'chua',
            xac_nhan_boi: cur?.xac_nhan_boi ?? m.xac_nhan_boi ?? '',
            xac_nhan_luc: cur?.xac_nhan_luc ?? m.xac_nhan_luc ?? null,
          };
        });
      };
      let parsed: Member[];
      let label: string;
      if (format === 'csv') {
        const { members: parsedRaw, errors, hasIdMeColumn, present013Columns = [], presentOptionalColumns = [] } = parseCSVToMembers(text);
        if (parsedRaw.length === 0) {
          throw new Error(errors[0] || 'File CSV không có dòng dữ liệu hợp lệ.');
        }
        parsed = preserveMothers(parsedRaw, !hasIdMeColumn);
        // Lệnh 013: file cũ 23 cột không có biệt danh / nơi an táng / link bản đồ
        // → giữ nguyên giá trị đang có, không xoá trắng.
        const missing013 = (['biet_danh', 'noi_an_tang', 'link_ban_do'] as const).filter((c) => !present013Columns.includes(c));
        if (missing013.length > 0) {
          const curById = new Map(members.map((m) => [m.id, m]));
          parsed = parsed.map((m) => {
            const cur = curById.get(m.id);
            if (!cur) return m;
            const keep: Partial<Member> = {};
            for (const c of missing013) keep[c] = cur[c] ?? '';
            return { ...m, ...keep };
          });
        }
        // CSV cũ chưa có ngày sinh đầy đủ: giữ nguyên trường mới đã lưu, không ghi trắng.
        if (!presentOptionalColumns.includes('ngay_sinh_day_du')) {
          const curById = new Map(members.map((m) => [m.id, m]));
          parsed = parsed.map((m) => {
            const cur = curById.get(m.id);
            return cur ? { ...m, ngay_sinh_day_du: cur.ngay_sinh_day_du ?? '' } : m;
          });
        }
        label = `Nhập file CSV "${file.name}" (${parsed.length} thành viên)${hasIdMeColumn ? '' : ' — file cũ 22 cột, giữ nguyên thông tin mẹ'}`;
      } else {
        const { members: parsedRaw } = parseBackupJson(text);
        const hasIdMe = parsedRaw.some((m) => Object.prototype.hasOwnProperty.call(m, 'id_me'));
        // Luôn giữ trạng thái xác nhận hiện tại (file sao lưu cũ chưa có).
        parsed = preserveMothers(parsedRaw, !hasIdMe);
        // Lệnh 013: bản sao lưu cũ chưa có 3 trường mới → giữ giá trị đang có.
        {
          const curById = new Map(members.map((m) => [m.id, m]));
          parsed = parsed.map((m) => {
            const cur = curById.get(m.id);
            const fill: Partial<Member> = {};
            for (const c of ['biet_danh', 'noi_an_tang', 'link_ban_do', 'ngay_sinh_day_du'] as const) {
              if (m[c] === undefined || m[c] === null) fill[c] = cur?.[c] ?? '';
            }
            return Object.keys(fill).length ? { ...m, ...fill } : m;
          });
        }
        label = `Khôi phục JSON "${file.name}" (${parsed.length} thành viên)`;
      }

      // Mục 2: so sánh trước khi ghi. Mặc định chỉ áp dụng các ô khác;
      // thay toàn bộ mới tính người bị xóa (+ nhập lại mật khẩu Admin).
      const proposed = prepareProposed ? prepareProposed(parsed, replaceAllMode) : parsed;
      const mode = replaceAllMode ? 'replaceAll' : 'partial';
      const diff = buildMemberDiff(members, proposed, { mode });
      const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
      let history: MemberChange[] = [];
      let historyAvailable = false;
      if (fetchChangesForMembers && involvedIds.length > 0) {
        const res = await fetchChangesForMembers(involvedIds);
        history = res.rows;
        historyAvailable = res.available;
      }
      setCompareState({
        current: members,
        proposed,
        label,
        fileName: file.name,
        history,
        historyAvailable,
        nonce: Date.now(),
      });
    } catch (err: any) {
      setStatusMsg(`❌ Lỗi nhập dữ liệu: ${err?.message || 'Định dạng không hợp lệ'}`);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmImport = async (plan: SelectedWritePlan) => {
    if (!compareState) return;
    try {
      await onCommitImport(plan, compareState.label, {
        // Nhật ký: nguồn import_csv, người xác nhận = tên file nhập.
        confirmedBy: compareState.fileName,
        changedBy: editorName.trim(),
      });
      setCompareState(null);
      setStatusMsg(`✅ Đã nhập theo các thay đổi đã giữ từ file "${compareState.fileName}".`);
    } catch (err: any) {
      if (err instanceof VersionConflictError && fetchFreshMembers) {
        // Dữ liệu đã đổi trên máy khác: mở lại So sánh với bản mới nhất.
        const fresh = await fetchFreshMembers();
        const diff = buildMemberDiff(fresh, compareState.proposed, {
          mode: replaceAllMode ? 'replaceAll' : 'partial',
        });
        const involvedIds = [...new Set(diff.cells.map((c) => c.memberId))];
        let history = compareState.history;
        let historyAvailable = compareState.historyAvailable;
        if (fetchChangesForMembers && involvedIds.length > 0) {
          const res = await fetchChangesForMembers(involvedIds);
          history = res.rows;
          historyAvailable = res.available;
        }
        setCompareState({
          ...compareState,
          current: fresh,
          history,
          historyAvailable,
          notice: err.message,
          nonce: Date.now(),
        });
        return;
      }
      throw err;
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center overflow-y-auto overscroll-contain bg-black/50 px-3 py-[calc(env(safe-area-inset-top)+12px)] pb-[calc(env(safe-area-inset-bottom)+12px)] backdrop-blur-[1px]">
      <div
        className="bg-[#fdfaf3] w-full max-w-lg rounded-2xl shadow-2xl border border-amber-900/20 overflow-hidden flex flex-col"
        style={{ maxHeight: 'calc(100dvh - env(safe-area-inset-top) - env(safe-area-inset-bottom) - 24px)' }}
      >
        <div className="px-5 py-4 bg-gradient-to-r from-stone-900 to-red-900 text-white flex items-center justify-between">
          <div>
            <h2 className="font-bold text-base">Xuất nhập file dữ liệu</h2>
            
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs min-h-0 overflow-y-auto overscroll-contain">
          {isSupabaseConfigured && supabaseNeedsSeed && (
            <div className="p-3.5 rounded-xl bg-amber-100 border border-amber-400 text-amber-950 space-y-2">
              <div className="font-bold">
                ☁️ Bảng `members` trên Supabase hiện đang trống (0 bản ghi)!
              </div>
              <p>
                Bạn có thể bấm nút bên dưới để nạp ngay toàn bộ thành viên mẫu từ CSV lên
                Supabase (tương đương chạy lệnh <code>npm run seed</code>).
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await onSeedBundledToSupabase();
                    setStatusMsg('✅ Đã đồng bộ thành viên mẫu lên Supabase thành công!');
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-3.5 py-2 rounded-lg bg-red-800 hover:bg-red-900 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CloudUpload className="w-4 h-4" /> Nạp thành viên mẫu lên Supabase ngay
              </button>
            </div>
          )}

          <div className="bg-white rounded-xl border-2 border-emerald-300 p-4 space-y-3">
            <div className="font-bold text-stone-900 uppercase tracking-wider text-[11px]">
              Sao lưu đầy đủ (dữ liệu + ảnh)
            </div>
            <p className="text-stone-600">
              Một file .zip có toàn bộ người, nhật ký sửa, xác nhận, đề xuất, ảnh, cài đặt và một file CSV mở bằng Excel. Không chứa mật khẩu. Nên sao lưu mỗi tuần và trước mỗi lần cập nhật app.
            </p>
            <button type="button" disabled={busy || !isSupabaseConfigured}
              onClick={() => void handleFullZipExport()}
              className="w-full min-h-[48px] p-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2">
              <Download className="w-4 h-4" /> {busy ? 'ĐANG XỬ LÝ…' : 'Tải file sao lưu về máy'}
            </button>
            <button type="button" disabled={busy || !isSupabaseConfigured}
              onClick={() => setConfirmDriveBackup(true)}
              className="w-full min-h-[48px] p-3 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2">
              <CloudUpload className="w-4 h-4" /> {busy ? 'ĐANG XỬ LÝ…' : 'Sao lưu đầy đủ lên Google Drive'}
            </button>
            <button type="button" disabled={busy || !isSupabaseConfigured}
              onClick={() => void handleLoadGoogleDriveBackups()}
              className="w-full min-h-[48px] p-3 rounded-xl border border-sky-300 bg-white hover:bg-sky-50 disabled:opacity-50 text-sky-900 font-bold flex items-center justify-center gap-2">
              <Upload className="w-4 h-4" /> Xem bản sao lưu trên Google Drive
            </button>
            {driveBackups.length > 0 && <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 space-y-2">
              <div className="font-bold text-sky-950">Bản sao lưu trên Google Drive</div>
              {driveBackups.map((backup) => <div key={backup.id} className="rounded-lg bg-white border border-sky-100 p-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-stone-800 break-all">{backup.name}</div>
                  <div className="text-[11px] text-stone-500">{new Date(backup.createdTime).toLocaleString('vi-VN')} {backup.size ? `• ${(Number(backup.size) / 1024 / 1024).toFixed(1)} MB` : ''}</div>
                </div>
                <div className="shrink-0 flex items-center gap-1.5">
                  <button type="button" disabled={busy} onClick={() => void handleChooseGoogleDriveBackup(backup)} className="rounded-lg bg-sky-700 px-3 py-2 text-white font-bold disabled:opacity-50">Chọn</button>
                  <button type="button" disabled={busy} onClick={() => setDeleteDriveBackup({ id: backup.id, name: backup.name })} className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-800 font-bold disabled:opacity-50">Xóa</button>
                </div>
              </div>)}
            </div>}
            <input ref={fullZipInputRef} type="file" accept=".zip,application/zip" className="hidden" onChange={handleFullZipRestore} />
            {confirmDriveBackup && <div className="rounded-xl border-2 border-sky-400 bg-sky-50 p-3 space-y-3" role="dialog" aria-label="Xác nhận sao lưu Google Drive">
              <div className="font-extrabold text-sky-950">XÁC NHẬN SAO LƯU LÊN GOOGLE DRIVE</div>
              <p className="text-sm text-sky-950">APP sẽ tạo một file ZIP mới gồm toàn bộ dữ liệu hiện tại và tải lên Google Drive. Bản sao lưu cũ không bị ghi đè.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirmDriveBackup(false)} className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 font-bold text-stone-700">Hủy</button>
                <button type="button" disabled={busy} onClick={() => { setConfirmDriveBackup(false); void handleGoogleDriveBackup(); }} className="min-h-11 rounded-lg bg-sky-700 px-3 font-bold text-white disabled:opacity-50">Đồng ý sao lưu</button>
              </div>
            </div>}
            {deleteDriveBackup && <div className="rounded-xl border-2 border-rose-400 bg-rose-50 p-3 space-y-3" role="dialog" aria-label="Xác nhận xóa bản sao lưu">
              <div className="font-extrabold text-rose-950">XÁC NHẬN XÓA BẢN SAO LƯU</div>
              <p className="break-all text-sm text-rose-950">Ông có chắc muốn xóa file <strong>{deleteDriveBackup.name}</strong> khỏi Google Drive không? File này sẽ được chuyển vào Thùng rác Google Drive.</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => setDeleteDriveBackup(null)} className="min-h-11 rounded-lg border border-stone-300 bg-white px-3 font-bold text-stone-700">Không xóa</button>
                <button type="button" disabled={busy} onClick={async () => {
                  const target = deleteDriveBackup;
                  if (!target) return;
                  setBusy(true); setStatusMsg('Đang xóa bản sao lưu trên Google Drive…');
                  try {
                    await getDriveToken();
                    const { deleteGoogleDriveBackup } = await import('../utils/googleDriveBackup');
                    await deleteGoogleDriveBackup(target.id);
                    setDriveBackups(current => current.filter(file => file.id !== target.id));
                    setStatusMsg(`Đã chuyển bản sao lưu “${target.name}” vào Thùng rác Google Drive.`);
                    setDeleteDriveBackup(null);
                  } catch (err) {
                    setStatusMsg(`Chưa xóa được bản sao lưu: ${err instanceof Error ? err.message : 'lỗi không xác định'}`);
                  } finally { setBusy(false); }
                }} className="min-h-11 rounded-lg bg-rose-700 px-3 font-bold text-white disabled:opacity-50">Xác nhận xóa</button>
              </div>
            </div>}

            <button type="button" disabled={busy || !isSupabaseConfigured || checkingRestoreFile}
              onClick={() => fullZipInputRef.current?.click()}
              className="w-full min-h-[48px] p-3 rounded-xl border border-stone-300 bg-white hover:bg-stone-50 disabled:opacity-50 text-stone-900 font-bold flex items-center justify-center gap-2">
              <Upload className="w-4 h-4" /> {checkingRestoreFile ? 'ĐANG KIỂM TRA FILE…' : 'Khôi phục từ bản sao lưu'}
            </button>
            {restoreStatusMsg && <div role="status" aria-live="polite" className={`rounded-xl border p-3 text-sm font-semibold leading-relaxed ${restoreStatusMsg.startsWith('KHÔI PHỤC THÀNH CÔNG!') ? 'border-emerald-400 bg-emerald-50 text-emerald-950' : 'border-rose-300 bg-rose-50 text-rose-900'}`}>
              <div>{restoreStatusMsg}</div>
              {restoreStatusMsg.startsWith('KHÔI PHỤC THÀNH CÔNG!') && <button type="button" onClick={() => window.location.reload()} className="mt-3 min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white hover:bg-emerald-800">Đã hiểu – tải lại APP</button>}
            </div>}
            <p className="text-[11px] text-amber-800">
              App kiểm tra SHA-256 và toàn bộ cấu trúc ZIP trước khi ghi dữ liệu. Khôi phục sẽ THAY TOÀN BỘ 20 bảng theo đúng snapshot trong file; dữ liệu phát sinh sau ngày sao lưu sẽ bị thay thế. Trước khi khôi phục, APP tự tải bản sao lưu an toàn của dữ liệu hiện tại.
            </p>
            <details className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
              <summary className="cursor-pointer font-bold">Vận hành và sao lưu – cần biết</summary>
              <div className="mt-2 space-y-2 leading-relaxed">
                <p><strong>Sao lưu:</strong> Admin bấm “Tải file sao lưu về máy” mỗi tuần và trước khi cập nhật APP. Giữ file ZIP ở ít nhất hai nơi an toàn, ví dụ điện thoại và máy tính/USB.</p>
                <p><strong>Khôi phục:</strong> Chọn đúng file ZIP của APP NHẮC GIỖ, kiểm tra ngày và số người trong màn hình xem trước. Khôi phục là thay toàn bộ snapshot, không phải cộng thêm; người hoặc thay đổi phát sinh sau ngày sao lưu sẽ không còn. APP tự tải bản sao lưu an toàn trước khi thay.</p>
                <p><strong>Keep-alive:</strong> Vercel được đặt lịch gọi `/api/keep-alive` mỗi ngày lúc 07:00 giờ Việt Nam để truy cập một dòng nhỏ trong Supabase, giúp hạn chế dự án Free bị tạm dừng do không hoạt động. Việc này chỉ giữ kết nối hoạt động, <strong>không phải sao lưu</strong> và không thay thế file ZIP.</p>
                <p><strong>Sao lưu Google Drive:</strong> Đăng nhập bằng tài khoản Google đã được thêm vào danh sách Test users. APP chỉ xin quyền drive.file để tạo và quản lý file sao lưu do APP tạo; không đọc toàn bộ Drive. ZIP tải về máy vẫn được giữ làm bản sao lưu độc lập.</p>
              </div>
            </details>
          </div>

          <div className="bg-white rounded-xl border border-stone-200 p-4">
            <a href={EXCEL_TEMPLATE_URL} download="mau-nhap-gia-pha.xlsx" className="w-full min-h-[44px] p-2.5 rounded-xl border border-sky-400 bg-white hover:bg-sky-50 text-sky-950 font-bold flex items-center justify-center gap-2"><Download className="w-4 h-4" /> Tải file mẫu</a>
          </div>
          <div className="bg-white rounded-xl border border-amber-300 p-4 space-y-2.5">
            <div className="font-bold text-stone-900 text-sm">Xuất file</div>
            <div className="grid grid-cols-3 gap-2">
              <button type="button" onClick={() => setBranchMode('total')} className={`min-h-[44px] p-2 rounded-xl font-bold cursor-pointer border ${branchMode === 'total' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-stone-800 border-stone-300 hover:bg-amber-50'}`}>Tổng gia phả</button>
              <button type="button" onClick={() => setBranchMode('generation')} className={`min-h-[44px] p-2 rounded-xl font-bold cursor-pointer border ${branchMode === 'generation' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-stone-800 border-stone-300 hover:bg-amber-50'}`}>Theo đời</button>
              <button type="button" onClick={() => setBranchMode('branch')} className={`min-h-[44px] p-2 rounded-xl font-bold cursor-pointer border ${branchMode === 'branch' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-stone-800 border-stone-300 hover:bg-amber-50'}`}>Theo chi</button>
            </div>
            {branchMode === 'generation' && <select value={branchDoi} onChange={e => setBranchDoi(Number(e.target.value))} className="w-full min-h-[44px] px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white text-sm" aria-label="Chọn đời bắt đầu">{doiOptions.map(d => <option key={d} value={d}>Từ đời {d}</option>)}</select>}
            {branchMode === 'branch' && <div className="space-y-2">
              <input value={branchSearch} onChange={e => setBranchSearch(e.target.value)} placeholder="Tìm người đầu chi theo tên (không cần dấu)" className="w-full min-h-[44px] px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white text-sm" aria-label="Tìm người đầu chi"/>
              <select value={branchRootId} onChange={e => setBranchRootId(e.target.value)} className="w-full min-h-[44px] px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white text-sm" aria-label="Chọn người đầu chi">
                <option value="">— Chọn người đầu chi —</option>
                {branchRoots.filter(m => !branchSearch.trim() || m.ho_ten.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'').includes(branchSearch.trim().toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,''))).slice(0,200).map(m => <option key={m.id} value={m.id}>{m.ho_ten} — đời {m.doi}{m.nam_sinh ? `, sinh ${m.nam_sinh}` : ''}</option>)}
              </select>
              {branchRootId && <p className="text-stone-600">Chi này có <strong>{branchSel.members.length} người</strong> (đầu chi, vợ và con cháu).</p>}
            </div>}
            {branchExportLosses(branchSel).map((loss,i) => <p key={i} className="text-amber-800">⚠️ {loss}</p>)}
            <button type="button" disabled={busy || branchSel.members.length === 0 || (branchMode === 'branch' && !branchRootId)} onClick={() => void handleExportBranch()} className="w-full min-h-[48px] p-3 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-2 cursor-pointer">
              <FileSpreadsheet className="w-4 h-4"/> Xuất file{branchSel.members.length ? ` (${branchSel.members.length} người)` : ''}
            </button>
          </div>
          {/* Import Section */}
          <div className="bg-white rounded-xl border border-stone-200 p-4 space-y-3">
            <div className="font-bold text-stone-900 text-sm flex items-center gap-2">
              Nhập file <HelpButton topic="nhap_excel" />
            </div>

            <div>
              <input
                type="text"
                value={editorName}
                onChange={(e) => onEditorNameChange(e.target.value)}
                placeholder="Họ tên người nhập file (lưu lại cho lần sau)"
                className="w-full px-2.5 py-1.5 border border-stone-300 rounded-lg bg-white"
              />
            </div>

            <div className="p-3 rounded-xl border border-sky-300 bg-sky-50 space-y-2">
              <div className="font-bold text-sm text-sky-950 flex items-center gap-1">
                Nhập gia phả từ Excel (file mẫu có cột STT)
                <HelpButton topic="nhap_excel" />
              </div>
              <p className="text-xs text-sky-950/80">File Excel trên 5MB: lưu dạng file bảng tính nhẹ (CSV) rồi nhập.</p>
              <input
                ref={excelInputRef}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={handleExcelFile}
                className="hidden"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <a
                  href={EXCEL_TEMPLATE_URL}
                  download="mau-nhap-gia-pha.xlsx"
                  className="min-h-[44px] p-2.5 rounded-xl border border-sky-400 bg-white hover:bg-sky-100 text-sky-950 font-bold flex items-center justify-center gap-1.5 text-sm"
                >
                  <Download className="w-4 h-4" /> Tải mẫu
                </a>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => excelInputRef.current?.click()}
                  className="min-h-[44px] p-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white font-bold flex items-center justify-center gap-1.5 text-sm cursor-pointer"
                >
                  <Upload className="w-4 h-4" /> Nhập file Excel đã điền
                </button>
              </div>
              {excelIssues && (excelIssues.errors.length > 0 || excelIssues.warnings.length > 0) ? (
                <div className="max-h-48 overflow-y-auto rounded-lg bg-white border border-stone-200 p-2 space-y-1 text-sm">
                  {excelIssues.errors.slice(0, 50).map((x, i) => (
                    <div key={`e${i}`} className="text-rose-700 font-semibold">• {formatIssue(x)}</div>
                  ))}
                  {excelIssues.errors.length > 50 ? <div className="text-rose-700">… và {excelIssues.errors.length - 50} lỗi nữa.</div> : null}
                  {excelIssues.warnings.slice(0, 50).map((x, i) => (
                    <div key={`w${i}`} className="text-amber-800">• {formatIssue(x)}</div>
                  ))}
                </div>
              ) : null}
            </div>

          </div>

          {statusMsg && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 font-semibold text-stone-800">
              {statusMsg}
            </div>
          )}
        </div>
      </div>


      {restorePreview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/65 p-3 sm:p-5 backdrop-blur-sm">
          <div className="w-full max-w-md overflow-hidden rounded-2xl border border-amber-900/20 bg-[#fdfaf3] shadow-2xl">
            <div className="bg-gradient-to-r from-stone-900 to-red-900 px-5 py-4 text-white">
              <div className="text-base font-extrabold">XÁC NHẬN KHÔI PHỤC SAO LƯU</div>
              <p className="mt-1 text-xs text-amber-100">Kiểm tra thông tin trước khi tiếp tục</p>
            </div>
            <div className="space-y-3 p-4 sm:p-5 text-sm text-stone-800">
              <div className="rounded-xl border border-stone-200 bg-white p-3">
                <div className="text-[11px] font-bold uppercase tracking-wide text-stone-500">File đã chọn</div>
                <div className="mt-1 break-all font-semibold">{restorePreview.file.name}</div>
                <div className="mt-1 text-xs text-stone-500">Định dạng sao lưu phiên bản {restorePreview.version}</div>
              </div>
              <div className="overflow-hidden rounded-xl border border-amber-300 bg-white">
                <div className="grid grid-cols-[1fr_auto] border-b border-stone-200 px-3 py-2.5"><span>Người trong file sao lưu</span><strong className="tabular-nums">{restorePreview.people}</strong></div>
                <div className="grid grid-cols-[1fr_auto] border-b border-stone-200 px-3 py-2.5"><span>Người hiện có trong APP</span><strong className="tabular-nums">{members.length}</strong></div>
                <div className="grid grid-cols-[1fr_auto] border-b border-stone-200 px-3 py-2.5"><span>Ảnh / tư liệu trong file</span><strong className="tabular-nums">{restorePreview.images}</strong></div>
                <div className="grid grid-cols-[1fr_auto] px-3 py-2.5"><span>Số bảng dữ liệu APP quản lý</span><strong>20</strong></div>
              </div>
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs leading-relaxed text-red-950"><strong>Khôi phục đúng snapshot — THAY TOÀN BỘ:</strong> sau khi khôi phục, APP sẽ có đúng số người và dữ liệu trong file. Ví dụ: file có 24 người, APP hiện có 25 người thì người được thêm sau ngày sao lưu sẽ không còn. 20 bảng được thay trong một giao dịch cơ sở dữ liệu; tài khoản đăng nhập không bị xóa.</div>
              <div className="rounded-xl border border-amber-400 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">Trước khi thay, APP tự tải bản sao lưu an toàn hiện tại. Hệ thống kiểm tra SHA-256 và cấu trúc ZIP trước khi ghi. Ảnh/tư liệu được đồng bộ sau giao dịch dữ liệu; nếu phần ảnh gặp lỗi, có thể chọn lại cùng file để hoàn tất mà không cộng trùng dữ liệu.</div>
              <label className="block space-y-1.5">
                <span className="font-bold text-stone-900">Để xác nhận, nhập đúng: <span className="text-red-800">GHI DE {members.length}</span></span>
                <input autoFocus value={restorePreview.phrase} onChange={(e) => setRestorePreview((current) => current ? { ...current, phrase: e.target.value } : current)} placeholder={`Gõ GHI DE ${members.length}`} className="w-full rounded-xl border border-stone-300 bg-white px-3 py-3 text-base font-semibold outline-none focus:border-red-700 focus:ring-2 focus:ring-red-200" />
              </label>
              {statusMsg && <div role="status" aria-live="polite" className="rounded-xl border border-sky-300 bg-sky-50 p-3 text-xs font-semibold leading-relaxed text-sky-950">{statusMsg}</div>}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button type="button" disabled={busy} onClick={() => setRestorePreview(null)} className="min-h-11 rounded-xl border border-stone-300 bg-white px-3 font-bold text-stone-700 hover:bg-stone-100 disabled:opacity-40">Hủy</button>
                <button type="button" disabled={busy || restorePreview.phrase.trim().toLocaleUpperCase('vi') !== `GHI DE ${members.length}`} onClick={() => void confirmFullZipRestore()} className="min-h-11 rounded-xl bg-red-800 px-3 font-bold text-white hover:bg-red-900 disabled:cursor-not-allowed disabled:opacity-40">{busy ? 'ĐANG KHÔI PHỤC…' : 'Xác nhận khôi phục'}</button>
              </div>
            </div>
          </div>
        </div>
      )}
      {compareState && (
        <CompareChangesModal
          key={compareState.nonce}
          open
          title={compareState.label}
          current={compareState.current}
          proposed={compareState.proposed}
          mode={replaceAllMode ? 'replaceAll' : 'partial'}
          history={compareState.history}
          historyAvailable={compareState.historyAvailable}
          notice={compareState.notice}
          defaultBypassReason={
            compareState.unlinkedNewIds?.length
              ? (issue) =>
                  issue.rule === 'R2' && compareState.unlinkedNewIds!.includes(issue.memberId) && /chưa nối bố/.test(issue.message)
                    ? 'Nhập Excel: chưa biết bố, để ở hàng Chưa nối'
                    : ''
              : undefined
          }
          requireAdminPassword={replaceAllMode}
          onCheckAdminPassword={onCheckAdminPassword}
          onCancel={() => {
            setCompareState(null);
            setStatusMsg('Đã hủy nhập file — không ghi thay đổi nào.');
          }}
          onConfirm={handleConfirmImport}
        />
      )}
    </div>
  );
};

interface PwaInstallModalProps {
  open: boolean;
  canNativeInstall: boolean;
  onTriggerNativeInstall: () => void;
  onClose: () => void;
}

export const PwaInstallModal: React.FC<PwaInstallModalProps> = ({
  open,
  canNativeInstall,
  onTriggerNativeInstall,
  onClose,
}) => {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-stretch justify-stretch bg-black/70 backdrop-blur-sm">
      <div className="bg-[#fdfaf3] w-full h-[100dvh] max-w-none shadow-2xl overflow-hidden flex flex-col">
        <div className="shrink-0 px-5 py-4 bg-gradient-to-r from-red-950 to-amber-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Smartphone className="w-7 h-7 text-amber-300" />
            <div>
              <h2 className="font-extrabold text-xl sm:text-2xl">CÀI ĐẶT APP NHẮC GIỖ</h2>
              <p className="text-sm text-amber-100">Cài một lần, mở nhanh từ màn hình chính</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hướng dẫn cài đặt"
            className="p-2 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-4 sm:p-7 space-y-5 text-base text-stone-800">
          <div className="rounded-2xl border-4 border-red-700 bg-amber-50 p-5 sm:p-7 text-center space-y-4 shadow-md">
            <div className="text-xl sm:text-2xl font-extrabold text-red-950">
              📲 CÀI APP NHẮC GIỖ LÊN ĐIỆN THOẠI
            </div>
            <p className="text-base sm:text-lg font-semibold">
              Chỉ cần bấm nút lớn. Nếu trình duyệt hỗ trợ cài nhanh, cửa sổ cài đặt sẽ hiện ra; nếu không, app chỉ cách cài trên trình duyệt đó.
            </p>
            <button
              type="button"
              onClick={() => {
                if (canNativeInstall) {
                  onTriggerNativeInstall();
                  onClose();
                } else {
                  document.getElementById('pwa-install-steps')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              className="w-full min-h-16 py-4 px-4 rounded-2xl bg-red-800 hover:bg-red-950 active:scale-[0.99] text-white font-black text-lg sm:text-2xl cursor-pointer shadow-xl border-b-[6px] border-red-950"
            >
              ⬇️ {canNativeInstall ? 'BẤM VÀO ĐÂY ĐỂ CÀI APP NGAY' : 'BẤM VÀO ĐÂY ĐỂ CÀI / XEM CÁCH CÀI'}
            </button>
            <p className="text-sm text-stone-700">
              {canNativeInstall
                ? 'Trình duyệt sẽ mở hộp thoại chính thức. Ông chỉ cần xác nhận Cài đặt.'
                : 'Trình duyệt hiện tại không cung cấp hộp thoại cài tự động. Bấm nút để xem cách thêm app vào màn hình chính.'}
            </p>
          </div>

          <div id="pwa-install-steps" className="grid grid-cols-1 lg:grid-cols-2 gap-4 scroll-mt-4">
            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">🤖 Android — Chrome / Edge</div>
              <p>
                Mở menu <strong>⋮</strong> ở góc trình duyệt → chọn <strong>Cài đặt ứng dụng</strong> hoặc <strong>Thêm vào màn hình chính</strong> → xác nhận.
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">📱 Samsung Internet</div>
              <p>
                Mở menu <strong>☰</strong> → chọn <strong>Thêm trang vào</strong> → <strong>Màn hình chờ</strong> (tên mục có thể khác tùy phiên bản).
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">🍎 iPhone / iPad — Safari</div>
              <p>
                Bấm <strong>Chia sẻ (Share ↑)</strong> → chọn <strong>Thêm vào màn hình chính (Add to Home Screen)</strong> → bấm <strong>Thêm</strong>.
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">🍎 iPhone / iPad — Chrome hoặc trình duyệt khác</div>
              <p>
                Trên iPhone, hãy mở trang bằng <strong>Safari</strong>, bấm <strong>Chia sẻ</strong> → <strong>Thêm vào màn hình chính</strong>. iOS không cho website tự bật hộp thoại cài đặt như Android.
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">🦊 Firefox / Brave và trình duyệt khác</div>
              <p>
                Mở menu trình duyệt và tìm mục <strong>Cài đặt ứng dụng</strong>, <strong>Install</strong> hoặc <strong>Thêm vào màn hình chính</strong>. Nếu không có, mở cùng đường dẫn bằng Chrome (Android) hoặc Safari (iPhone).
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3">
              <div className="font-extrabold text-lg text-stone-950">💬 Mở từ Zalo / Facebook</div>
              <p>
                Bấm menu <strong>⋯</strong> trong trang → chọn <strong>Mở bằng trình duyệt</strong> hoặc <strong>Mở bằng Chrome / Safari</strong>, rồi thực hiện hướng dẫn tương ứng ở trên.
              </p>
            </div>

            <div className="bg-white rounded-2xl border-2 border-stone-200 p-5 space-y-3 lg:col-span-2">
              <div className="font-extrabold text-lg text-stone-950">💻 Máy tính — Chrome / Edge</div>
              <p>
                Bấm biểu tượng <strong>Cài đặt</strong> ở bên phải thanh địa chỉ, hoặc mở menu trình duyệt và chọn <strong>Cài đặt trang / Cài đặt ứng dụng</strong>.
              </p>
            </div>
          </div>
          <p className="text-sm text-stone-600 text-center">
            Lưu ý: trình duyệt và hệ điều hành vẫn yêu cầu người dùng xác nhận; website không thể tự cài âm thầm.
          </p>
        </div>
      </div>
    </div>
  );
};