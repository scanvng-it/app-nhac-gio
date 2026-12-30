import { useState } from 'react';
import { Check, Route } from 'lucide-react';
import type { Member } from '../../types/genealogy';
import { calculateVietnameseKinship } from '../../utils/genealogyRules';

const STORAGE_KEY = 'gia_pha_toi_la_ai';

/** Khối "Tôi là ai" đối chiếu nguyên giao diện Họ Lê; danh tính chỉ lưu trên thiết bị. */
export function ToiLaAiTrongChiTiet({
  member,
  allMembers,
  onXemDuongNoi,
}: {
  member: Member;
  allMembers: Member[];
  onXemDuongNoi: (aId: string, bId: string) => void;
}) {
  const [toiLaAiId, setToiLaAiId] = useState<string | null>(() => {
    try { return localStorage.getItem(STORAGE_KEY); } catch { return null; }
  });
  const toi = toiLaAiId ? allMembers.find((m) => m.id === toiLaAiId) ?? null : null;
  const setToi = (id: string | null) => {
    try {
      if (id) localStorage.setItem(STORAGE_KEY, id);
      else localStorage.removeItem(STORAGE_KEY);
    } catch { /* thiết bị chặn bộ nhớ: vẫn dùng trong phiên này */ }
    setToiLaAiId(id);
  };
  if (!toi) {
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
        <div className="text-sky-900">
          Đây có phải là bạn? Chọn <b>Đây là tôi</b> để app chỉ bạn gọi mọi người trong họ là gì. Chỉ lưu trên máy này.
        </div>
        <button type="button" onClick={() => setToi(member.id)} className="mt-2 px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold inline-flex items-center gap-1 cursor-pointer">
          <Check className="w-3.5 h-3.5" /> Đây là tôi
        </button>
      </div>
    );
  }
  const doiToi = (
    <button type="button" onClick={() => setToi(null)} className="px-3 py-1.5 rounded-xl bg-white border border-sky-300 text-sky-900 text-sm font-bold cursor-pointer">
      Đổi tôi là ai
    </button>
  );
  if (toi.id === member.id) {
    return (
      <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 flex flex-wrap items-center gap-2">
        <span className="text-sky-900 flex-1 min-w-[160px]">Đây là bạn (đã chọn trên máy này).</span>
        {doiToi}
      </div>
    );
  }
  const xh = calculateVietnameseKinship(toi, member, allMembers);
  return (
    <div className="rounded-xl border border-sky-200 bg-sky-50 p-3">
      {xh ? (
        <div className="text-sky-950 text-base">
          Bạn gọi người này là: <b className="text-red-800">{xh.aCallsB}</b>
          <span className="text-sky-700"> · </span>
          Người này gọi bạn là: <b className="text-sky-800">{xh.bCallsA}</b>
        </div>
      ) : (
        <div className="text-sky-900">Chưa tính được xưng hô với bạn (thiếu bố mẹ hoặc chồng trên cây).</div>
      )}
      <div className="text-xs text-sky-800 mt-1">Bạn là: {toi.ho_ten} (Đời {toi.doi})</div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" onClick={() => onXemDuongNoi(toi.id, member.id)} className="px-3 py-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-sm font-bold inline-flex items-center gap-1 cursor-pointer">
          <Route className="w-3.5 h-3.5" /> Xem đường nối với tôi
        </button>
        {doiToi}
      </div>
    </div>
  );
}
