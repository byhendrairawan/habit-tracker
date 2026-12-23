import { type CheckIn, checkInId } from '@habit/core';

/**
 * Bentuk ringkas check-in di localStorage. Satu catatan biasa memakan ±190 karakter karena id kebiasaan
 * ditulis dua kali dan nama kolom diulang; di sini ±35 karakter, sehingga kuota browser (±5 juta karakter)
 * cukup untuk puluhan tahun dan menyimpan tidak lagi membuat layar tersendat.
 *
 * { [habitId]: [[tanggal, nilai, updatedAt, dihapus?, catatan?, mood?, versi kecil?], …] }
 */
type Row = [string, number, number, (0 | 1)?, (string | 0)?, number?, 1?];
export type Packed = Record<string, Row[]>;

const isPackable = (c: CheckIn) => c.id === checkInId(c.habitId, c.date);
const cache = new WeakMap<CheckIn, string>();

function row(c: CheckIn): string {
  let s = cache.get(c);
  if (s === undefined) {
    const r: Row = [c.date, c.value, c.updatedAt];
    if (c.deleted || c.note || c.mood || c.mini) r.push(c.deleted ? 1 : 0);
    if (c.note || c.mood || c.mini) r.push(c.note ?? 0);
    if (c.mood || c.mini) r.push(c.mood ?? 0);
    if (c.mini) r.push(1);
    s = JSON.stringify(r);
    cache.set(c, s);
  }
  return s;
}

/** JSON ringkas semua check-in; baris yang tidak berubah sejak penyimpanan terakhir dipakai ulang. */
export function packCheckIns(all: Record<string, CheckIn>): { packed: string; rest: Record<string, CheckIn> } {
  const by = new Map<string, string[]>();
  const rest: Record<string, CheckIn> = {};
  for (const id in all) {
    const c = all[id]!;
    if (!isPackable(c)) {
      rest[id] = c;
      continue;
    }
    const list = by.get(c.habitId);
    if (list) list.push(row(c));
    else by.set(c.habitId, [row(c)]);
  }
  return { packed: `{${[...by].map(([h, rows]) => `${JSON.stringify(h)}:[${rows.join(',')}]`).join(',')}}`, rest };
}

export function unpackCheckIns(p: Packed): Record<string, CheckIn> {
  const out: Record<string, CheckIn> = {};
  for (const [habitId, rows] of Object.entries(p)) {
    for (const [date, value, updatedAt, deleted, note, mood, mini] of rows) {
      const id = checkInId(habitId, date);
      out[id] = { id, habitId, date, value, updatedAt, deleted: deleted === 1, ...(note && { note }), ...(mood && { mood }), ...(mini && { mini: true }) };
    }
  }
  return out;
}
