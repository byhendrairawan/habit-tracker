import { type CheckIn, type CheckInIndex, reindex } from '@habit/core';

let last: { src: Record<string, CheckIn>; idx: CheckInIndex } | null = null;

/** Index check-in bersama untuk seluruh aplikasi: dihitung sekali per perubahan, dan hanya untuk kebiasaan yang berubah. */
export function indexOf(src: Record<string, CheckIn>): CheckInIndex {
  if (last?.src === src) return last.idx;
  const idx = reindex(last, src);
  last = { src, idx };
  return idx;
}

/** Index berisi satu kebiasaan saja, untuk baris yang di-memo: cukup menerima check-in miliknya sendiri. */
export const soloIndex = (habitId: string, days: Map<string, CheckIn> | undefined): CheckInIndex => new Map(days ? [[habitId, days]] : []);
