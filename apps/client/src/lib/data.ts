import { type CheckIn, type CheckInIndex, reindex } from '@habit/core';

type Src = Record<string, CheckIn>;
let last: { src: Src; idx: CheckInIndex } | null = null;
/** Perubahan yang id-nya sudah diketahui sejak index terakhir, agar riwayat panjang tidak dipindai ulang. */
let known: { from: Src; to: Src; ids: string[] } | null = null;

/** Dipanggil store saat hanya `ids` yang berubah dari `from` ke `to`. */
export function noteChange(from: Src, to: Src, ids: string[]) {
  known = known?.to === from ? { from: known.from, to, ids: [...known.ids, ...ids] } : { from, to, ids };
}

/** Index check-in bersama untuk seluruh aplikasi: dihitung sekali per perubahan, dan hanya untuk kebiasaan yang berubah. */
export function indexOf(src: Src): CheckInIndex {
  if (last?.src === src) return last.idx;
  const idx = reindex(last, src, last && known?.from === last.src && known.to === src ? known.ids : undefined);
  last = { src, idx };
  known = null;
  return idx;
}

/** Index berisi satu kebiasaan saja, untuk baris yang di-memo: cukup menerima check-in miliknya sendiri. */
export const soloIndex = (habitId: string, days: Map<string, CheckIn> | undefined): CheckInIndex => new Map(days ? [[habitId, days]] : []);
