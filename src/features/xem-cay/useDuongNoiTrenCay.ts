// Tự mở các nhánh tổ tiên để nhìn thấy trọn đường nối giữa hai thành viên.
import { useEffect } from 'react';
import type { Member } from '../../types/genealogy';
import { expandAncestorsOf } from '../../utils/treeLayout';

export function useMoNhanhChoDuongNoi(
  pathPair: { a: string; b: string } | null | undefined,
  members: Member[],
  setCollapsedIds: (fn: (prev: Set<string>) => Set<string>) => void,
  setSingleDoi: (v: null) => void,
): void {
  useEffect(() => {
    if (!pathPair) return;
    setSingleDoi(null);
    setCollapsedIds((prev) => expandAncestorsOf(pathPair.b, members, expandAncestorsOf(pathPair.a, members, prev)));
    // Giống luồng tham chiếu Họ Lê: chỉ mở nhánh khi có cặp cần tra cứu.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathPair, members]);
}
