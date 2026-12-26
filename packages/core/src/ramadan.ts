import { addDays, diffDays, fromKey, isValidKey } from './dates';
import { type CheckInIndex, isDoneOn } from './schedule';
import type { DateKey, Habit } from './types';

/** Halaman satu mushaf standar. */
export const MUSHAF_PAGES = 604;

export interface Ramadan {
  start: DateKey;
  /** Hari puasa terakhir. */
  end: DateKey;
}

const hijri = (() => {
  let f: Intl.DateTimeFormat | null | undefined;
  return (k: DateKey): { month: number; day: number } | null => {
    if (f === undefined) {
      try {
        f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { month: 'numeric', day: 'numeric' });
        if (!f.resolvedOptions().calendar.startsWith('islamic')) f = null;
      } catch {
        f = null;
      }
    }
    if (!f) return null;
    const parts = f.formatToParts(fromKey(k));
    const num = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    return { month: num('month'), day: num('day') };
  };
})();

/**
 * Ramadan yang sedang atau akan berjalan menurut kalender hisab. Hanya perkiraan: penetapan resmi bisa berbeda sehari,
 * jadi tanggalnya selalu bisa diganti. null bila perangkat tidak punya kalender Hijriah.
 */
export function nextRamadan(todayKey: DateKey): Ramadan | null {
  let k = addDays(todayKey, -30);
  for (let i = 0; i < 420; i++, k = addDays(k, 1)) {
    const h = hijri(k);
    if (!h) return null;
    if (h.month !== 9 || h.day !== 1) continue;
    const end = hijri(addDays(k, 29))!.month === 9 ? addDays(k, 29) : addDays(k, 28);
    if (end >= todayKey) return { start: k, end };
  }
  return null;
}

/** Setelan disimpan sebagai 'awal/akhir'. */
export function parseRamadan(s: string): Ramadan | null {
  const [start = '', end = ''] = s.split('/');
  return isValidKey(start) && isValidKey(end) && end >= start && diffDays(end, start) <= 30 ? { start, end } : null;
}

/** Hari keberapa Ramadan (mulai 1), atau null di luar rentang. */
export function ramadanDay(r: Ramadan, date: DateKey): number | null {
  return date >= r.start && date <= r.end ? diffDays(date, r.start) + 1 : null;
}

/** Halaman per hari supaya khatam `times` kali. */
export const khatamPages = (r: Ramadan, times: number) => Math.ceil((MUSHAF_PAGES * times) / (diffDays(r.end, r.start) + 1));

export interface FastDebt {
  owed: number;
  paid: number;
  left: number;
}

/** Utang puasa: hari Ramadan yang lewat tanpa puasa ditambah utang lama, dikurangi yang sudah dibayar. */
export function fastDebt(habits: Habit[], idx: CheckInIndex, todayKey: DateKey, before = 0): FastDebt {
  let owed = Math.max(0, Math.round(before));
  let paid = 0;
  for (const h of habits) {
    if (h.deleted) continue;
    if (h.role === 'puasa' && h.endDate) for (let k = h.startDate; k <= h.endDate && k < todayKey; k = addDays(k, 1)) if (!isDoneOn(h, idx, k)) owed++;
    if (h.role === 'qadha') for (const c of idx.get(h.id)?.values() ?? []) if (c.date <= todayKey && c.value > 0) paid += Math.floor(c.value);
  }
  return { owed, paid, left: Math.max(0, owed - paid) };
}
