import { addDays, weekStart, weekday } from './dates';
import type { CheckIn, DateKey, Habit } from './types';

export const checkInId = (habitId: string, date: DateKey) => `${habitId}:${date}`;

/** Index check-in: habitId -> date -> CheckIn (hanya yang tidak terhapus). */
export type CheckInIndex = Map<string, Map<DateKey, CheckIn>>;

export function indexCheckIns(checkins: Iterable<CheckIn>): CheckInIndex {
  const idx: CheckInIndex = new Map();
  for (const c of checkins) {
    if (c.deleted) continue;
    let m = idx.get(c.habitId);
    if (!m) idx.set(c.habitId, (m = new Map()));
    m.set(c.date, c);
  }
  return idx;
}

export function isActive(h: Habit): boolean {
  return !h.deleted && !h.archived;
}

export function valueOn(idx: CheckInIndex, habitId: string, date: DateKey): number {
  return idx.get(habitId)?.get(date)?.value ?? 0;
}

/**
 * Nilai khusus check-in untuk menandai kebiasaan "dilewati" pada suatu hari
 * (sakit, bepergian). Hari yang dilewati tidak dihitung terjadwal dan tidak memutus streak.
 */
export const SKIP_VALUE = -1;

export function isSkippedOn(idx: CheckInIndex, habitId: string, date: DateKey): boolean {
  return idx.get(habitId)?.get(date)?.value === SKIP_VALUE;
}

/** Hari ini dihitung sebagai jadwal: terjadwal dan tidak dilewati. */
export function countsOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  return isScheduled(h, date) && !isSkippedOn(idx, h.id, date);
}

export function isDoneOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  return valueOn(idx, h.id, date) >= h.target;
}

/** Jumlah hari selesai dalam minggu (Senin..date) untuk habit perWeek. */
export function doneInWeekUntil(h: Habit, idx: CheckInIndex, date: DateKey): number {
  let n = 0;
  for (let k = weekStart(date); k <= date; k = addDays(k, 1)) if (isDoneOn(h, idx, k)) n++;
  return n;
}

/** Apakah habit dijadwalkan pada tanggal ini (tanpa melihat progres). */
export function isScheduled(h: Habit, date: DateKey): boolean {
  if (h.deleted || date < h.startDate) return false;
  const f = h.frequency;
  switch (f.kind) {
    case 'daily':
      return true;
    case 'weekdays':
      return f.days.includes(weekday(date));
    case 'perWeek':
      return true;
  }
}

/**
 * Apakah habit tampil di daftar hari ini. Habit perWeek disembunyikan bila kuota
 * minggu itu sudah tercapai sebelum hari ini.
 */
export function isDueOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  if (h.archived || !isScheduled(h, date)) return false;
  if (h.frequency.kind === 'perWeek') {
    if (isDoneOn(h, idx, date)) return true;
    const before = date === weekStart(date) ? 0 : doneInWeekUntil(h, idx, addDays(date, -1));
    return before < h.frequency.times;
  }
  return true;
}
