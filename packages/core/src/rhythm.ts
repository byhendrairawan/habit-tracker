import { addDays, dayOf, getDayStart } from './dates';
import { type CheckInIndex, isActive, isAvoid, isDoneOn, perHabit, remindersOf } from './schedule';
import type { DateKey, Habit } from './types';

const WINDOW_DAYS = 28;
const MIN_DAYS = 8;
/** Sebagian besar hari harus jatuh di sekitar jam yang sama, supaya jam acak tidak dibaca sebagai pola. */
const NEAR = 45;
const MIN_SHARE = 0.6;
const DAY = 1440;

export interface TimeSuggestion {
  from: string;
  to: string;
  /** Hari yang dicentang di sekitar jam itu, dari hari yang dinilai. */
  near: number;
  days: number;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Jam yang lebih cocok untuk pengingat, dari jam kebiasaan ini biasanya dicentang dalam empat minggu terakhir.
 * Hanya hari yang dicentang pada hari itu juga; mengisi hari kemarin tidak memberi tahu apa-apa soal jamnya.
 */
export const suggestTime = perHabit((h: Habit, idx: CheckInIndex, todayKey: DateKey): TimeSuggestion | null => {
  const times = remindersOf(h);
  if (!isActive(h) || isAvoid(h) || h.health || h.salat || times.length !== 1) return null;
  const since = addDays(todayKey, -WINDOW_DAYS);
  if (h.timeAskedAt && h.timeAskedAt > since) return null;
  // Menit dihitung sejak pergantian hari, sehingga 23.50 dan 00.10 berdekatan bila harinya berganti jam 3.
  const start = getDayStart() * 60;
  const rel = (m: number) => (m - start + DAY) % DAY;
  const mins: number[] = [];
  for (const c of idx.get(h.id)?.values() ?? []) {
    if (c.date < since || c.date > todayKey || c.value <= 0 || !isDoneOn(h, idx, c.date)) continue;
    const d = new Date(c.updatedAt);
    if (dayOf(d) === c.date) mins.push(rel(d.getHours() * 60 + d.getMinutes()));
  }
  if (mins.length < MIN_DAYS) return null;
  mins.sort((a, b) => a - b);
  const mid = mins[Math.floor(mins.length / 2)]!;
  const near = mins.filter((m) => Math.abs(m - mid) <= NEAR).length;
  if (near < mins.length * MIN_SHARE || Math.abs(mid - rel(minutes(times[0]!))) < NEAR) return null;
  const to = hhmm(((Math.round(mid / 15) * 15 + start) % DAY + DAY) % DAY);
  return { from: times[0]!, to, near, days: mins.length };
});
