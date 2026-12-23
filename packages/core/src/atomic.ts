import { addDays, weekStart } from './dates';
import { type CheckInIndex, countsOn, isAvoid, isDoneOn, perHabit, periodOf } from './schedule';
import type { DateKey, Habit } from './types';

const MAX_LOOKBACK_DAYS = 3650;

/** Jadwal terakhir sebelum `date` yang dihitung (hari dilewati dan tidak terjadwal dilompati). */
function lastDueBefore(h: Habit, idx: CheckInIndex, date: DateKey): DateKey | null {
  const stop = addDays(date, -MAX_LOOKBACK_DAYS);
  for (let k = addDays(date, -1); k >= h.startDate && k >= stop; k = addDays(k, -1)) if (countsOn(h, idx, k)) return k;
  return null;
}

/**
 * Baru terlewat satu kali: jadwal terakhir tidak selesai, padahal jadwal sebelumnya selesai, dan hari ini terjadwal lagi.
 * Status hari ini sengaja tidak dilihat, supaya barisnya tidak berpindah tempat begitu dicentang.
 * Kebiasaan yang sudah lama ditinggalkan tidak ikut: ajakan setiap hari untuk itu hanya mengganggu.
 */
export const missedOnce = perHabit((h, idx, todayKey): boolean => {
  if (h.archived || isAvoid(h) || periodOf(h) || !countsOn(h, idx, todayKey)) return false;
  const last = lastDueBefore(h, idx, todayKey);
  if (!last || isDoneOn(h, idx, last)) return false;
  const prev = lastDueBefore(h, idx, last);
  return !!prev && isDoneOn(h, idx, prev);
});

export interface Votes {
  total: number;
  /** Sejak Senin. */
  week: number;
}

/** Suara untuk identitas: setiap hari selesai, atau hari bersih untuk kebiasaan yang dihindari (hari ini belum dihitung). */
export const votesOf = perHabit((h, idx, todayKey): Votes => {
  const monday = weekStart(todayKey);
  const v: Votes = { total: 0, week: 0 };
  const add = (date: DateKey) => {
    v.total++;
    if (date >= monday) v.week++;
  };
  if (isAvoid(h)) {
    const oldest = addDays(todayKey, -MAX_LOOKBACK_DAYS);
    for (let k = h.startDate > oldest ? h.startDate : oldest; k < todayKey; k = addDays(k, 1)) if (countsOn(h, idx, k) && isDoneOn(h, idx, k)) add(k);
    return v;
  }
  for (const c of idx.get(h.id)?.values() ?? []) if (c.date <= todayKey && isDoneOn(h, idx, c.date)) add(c.date);
  return v;
});

export interface Identity extends Votes {
  /** Tanpa kata "Saya" di depan, mis. "orang yang rajin membaca". */
  text: string;
  habits: Habit[];
}

const identityKey = (s: string) => s.trim().toLowerCase();

/** Identitas yang ditulis pengguna beserta suaranya. Beberapa kebiasaan boleh mendukung identitas yang sama. */
export function identities(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): Identity[] {
  const by = new Map<string, Identity>();
  for (const h of habits) {
    if (h.deleted || !h.identity) continue;
    const key = identityKey(h.identity);
    const cur = by.get(key) ?? { text: h.identity.trim(), habits: [], total: 0, week: 0 };
    const v = votesOf(h, idx, todayKey);
    by.set(key, { ...cur, habits: [...cur.habits, h], total: cur.total + v.total, week: cur.week + v.week });
  }
  return [...by.values()].sort((a, b) => b.total - a.total || a.text.localeCompare(b.text));
}

/** Suara untuk identitas kebiasaan ini, termasuk dari kebiasaan lain yang beridentitas sama. */
export function identityOf(h: Habit, habits: Habit[], idx: CheckInIndex, todayKey: DateKey): Identity | null {
  if (!h.identity) return null;
  const key = identityKey(h.identity);
  return identities(habits.filter((x) => x.identity && identityKey(x.identity) === key), idx, todayKey)[0] ?? null;
}
