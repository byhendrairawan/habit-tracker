import { type CheckIn, type Point, checkInId, pointId } from '@habit/core';

/**
 * Bentuk ringkas check-in di localStorage. Satu catatan biasa memakan ±190 karakter karena id kebiasaan
 * ditulis dua kali dan nama kolom diulang; di sini ±35 karakter, sehingga kuota browser (±5 juta karakter)
 * cukup untuk puluhan tahun dan menyimpan tidak lagi membuat layar tersendat.
 *
 * { [habitId]: [[tanggal, nilai, updatedAt, dihapus?, catatan?, mood?, versi kecil?, langkah + 1?, foto?], …] }
 */
type Row = [string, number, number, (0 | 1)?, (string | 0)?, number?, (0 | 1)?, number?, string?];
export type Packed = Record<string, Row[]>;

const isPackable = (c: CheckIn) => c.id === checkInId(c.habitId, c.date);
const cache = new WeakMap<CheckIn, string>();

/** Baris ringkas sebuah check-in; null bila id-nya tidak bisa disusun ulang dari kebiasaan dan tanggalnya. */
function row(c: CheckIn): string | null {
  let s = cache.get(c);
  if (s === undefined) {
    if (!isPackable(c)) return null;
    const r: Row = [c.date, c.value, c.updatedAt, c.deleted ? 1 : 0, c.note ?? 0, c.mood ?? 0, c.mini ? 1 : 0, c.ticks === undefined ? 0 : c.ticks + 1];
    if (c.photo) r.push(c.photo);
    // Kolom kosong di akhir tidak ditulis.
    else while (r.length > 3 && !r.at(-1)) r.pop();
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
    const r = row(c);
    if (r === null) {
      rest[id] = c;
      continue;
    }
    const list = by.get(c.habitId);
    if (list) list.push(r);
    else by.set(c.habitId, [r]);
  }
  return { packed: `{${[...by].map(([h, rows]) => `${JSON.stringify(h)}:[${rows.join(',')}]`).join(',')}}`, rest };
}

export function unpackCheckIns(p: Packed): Record<string, CheckIn> {
  const out: Record<string, CheckIn> = {};
  for (const [habitId, rows] of Object.entries(p)) {
    for (const [date, value, updatedAt, deleted, note, mood, mini, ticks, photo] of rows) {
      const id = checkInId(habitId, date);
      out[id] = { id, habitId, date, value, updatedAt, deleted: deleted === 1, ...(note && { note }), ...(mood && { mood }), ...(mini && { mini: true }), ...(ticks && { ticks: ticks - 1 }), ...(photo && { photo }) };
    }
  }
  return out;
}

/** { [metricId]: [[tanggal, angka, updatedAt, dihapus?], …] } */
export type PackedPoints = Record<string, [string, number, number, 1?][]>;

const pointCache = new WeakMap<Point, string>();

export function packPoints(all: Record<string, Point>): string {
  const by = new Map<string, string[]>();
  for (const id in all) {
    const p = all[id]!;
    let s = pointCache.get(p);
    if (s === undefined) pointCache.set(p, (s = JSON.stringify(p.deleted ? [p.date, p.value, p.updatedAt, 1] : [p.date, p.value, p.updatedAt])));
    const list = by.get(p.metricId);
    if (list) list.push(s);
    else by.set(p.metricId, [s]);
  }
  return `{${[...by].map(([m, rows]) => `${JSON.stringify(m)}:[${rows.join(',')}]`).join(',')}}`;
}

export function unpackPoints(p: PackedPoints): Record<string, Point> {
  const out: Record<string, Point> = {};
  for (const [metricId, rows] of Object.entries(p))
    for (const [date, value, updatedAt, deleted] of rows) out[pointId(metricId, date)] = { id: pointId(metricId, date), metricId, date, value, updatedAt, deleted: deleted === 1 };
  return out;
}
