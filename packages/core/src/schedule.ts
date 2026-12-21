import { addDays, diffDays, monthEnd, monthStart, weekStart, weekday } from './dates';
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

export const isAvoid = (h: Habit) => h.kind === 'avoid';

/** Semua jam pengingat sebuah habit (format baru `reminders`, atau `reminder` lama). */
export function remindersOf(h: Habit): string[] {
  if (h.reminders && h.reminders.length) return h.reminders;
  return h.reminder ? [h.reminder] : [];
}

/** Nilai mentah hari itu; nilai "dilewati" (-1) dibaca sebagai 0. */
export function valueOn(idx: CheckInIndex, habitId: string, date: DateKey): number {
  const v = idx.get(habitId)?.get(date)?.value ?? 0;
  return v < 0 ? 0 : v;
}

/**
 * Nilai khusus check-in untuk menandai kebiasaan "dilewati" pada suatu hari
 * (sakit, bepergian). Hari yang dilewati tidak dihitung terjadwal dan tidak memutus streak.
 */
export const SKIP_VALUE = -1;

export function isSkippedOn(idx: CheckInIndex, habitId: string, date: DateKey): boolean {
  return idx.get(habitId)?.get(date)?.value === SKIP_VALUE;
}

/**
 * Periode kuota untuk habit fleksibel: perWeek/weeklyTotal = minggu (Senin), perMonth = bulan.
 * Habit harian, hari tertentu, dan setiap-N-hari tidak punya periode (null).
 */
export interface Period {
  unit: 'weeks' | 'months';
  start: (d: DateKey) => DateKey;
  end: (d: DateKey) => DateKey;
  /** Berapa "hari selesai" (atau jumlah nilai, untuk weeklyTotal) yang dibutuhkan per periode. */
  quota: number;
  /** true bila kuota dihitung dari jumlah nilai (weeklyTotal), bukan jumlah hari selesai. */
  sum: boolean;
}

export function periodOf(h: Habit): Period | null {
  const f = h.frequency;
  if (f.kind === 'perWeek') return { unit: 'weeks', start: weekStart, end: (d) => addDays(weekStart(d), 6), quota: f.times, sum: false };
  if (f.kind === 'weeklyTotal') return { unit: 'weeks', start: weekStart, end: (d) => addDays(weekStart(d), 6), quota: h.target, sum: true };
  if (f.kind === 'perMonth') return { unit: 'months', start: monthStart, end: monthEnd, quota: f.times, sum: false };
  return null;
}

/** Hari ini dihitung sebagai jadwal: terjadwal dan tidak dilewati. */
export function countsOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  return isScheduled(h, date) && !isSkippedOn(idx, h.id, date);
}

/** Selesai pada hari itu (per hari). Untuk weeklyTotal: ada aktivitas hari itu. Untuk avoid: tidak ada kejadian. */
export function isDoneOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  const v = valueOn(idx, h.id, date);
  if (isAvoid(h)) return v === 0 && !isSkippedOn(idx, h.id, date);
  if (h.frequency.kind === 'weeklyTotal') return v > 0;
  return v >= h.target;
}

/** Progres periode sampai tanggal ini (inklusif): jumlah hari selesai, atau jumlah nilai untuk weeklyTotal. */
export function periodProgressUntil(h: Habit, idx: CheckInIndex, date: DateKey): number {
  const p = periodOf(h);
  if (!p) return isDoneOn(h, idx, date) ? 1 : 0;
  let n = 0;
  const from = p.start(date) < h.startDate ? h.startDate : p.start(date);
  for (let k = from; k <= date; k = addDays(k, 1)) n += p.sum ? valueOn(idx, h.id, k) : isDoneOn(h, idx, k) ? 1 : 0;
  return n;
}

/** Jumlah hari selesai dalam minggu (Senin..date) untuk habit perWeek. */
export function doneInWeekUntil(h: Habit, idx: CheckInIndex, date: DateKey): number {
  let n = 0;
  for (let k = weekStart(date); k <= date; k = addDays(k, 1)) if (isDoneOn(h, idx, k)) n++;
  return n;
}

/** Apakah kuota periode (yang memuat `date`) sudah tercapai sampai tanggal itu. */
export function periodMet(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  const p = periodOf(h);
  return !!p && periodProgressUntil(h, idx, date) >= p.quota - 1e-9;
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
    case 'everyN':
      return diffDays(date, h.startDate) % Math.max(1, f.every) === 0;
    case 'perWeek':
    case 'perMonth':
    case 'weeklyTotal':
      return true;
    default:
      return false;
  }
}

/**
 * Apakah habit tampil di daftar hari ini. Habit berperiode disembunyikan bila kuota
 * periode itu sudah tercapai sebelum hari ini.
 */
export function isDueOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  if (h.archived || !isScheduled(h, date)) return false;
  const p = periodOf(h);
  if (p) {
    if (valueOn(idx, h.id, date) > 0) return true;
    const before = date === p.start(date) || date <= h.startDate ? 0 : periodProgressUntil(h, idx, addDays(date, -1));
    return before < p.quota - 1e-9;
  }
  return true;
}

/** Tantangan berbatas waktu: progres hari selesai dari startDate selama goalDays hari. */
export interface Challenge {
  goal: number;
  done: number;
  /** Hari ke berapa sekarang (1..goal), atau goal bila sudah lewat. */
  day: number;
  end: DateKey;
  status: 'active' | 'won' | 'over';
}

/** Tantangan hanya untuk habit berjadwal harian (bukan kuota mingguan/bulanan). */
export function supportsChallenge(h: Pick<Habit, 'frequency'>): boolean {
  return !['perWeek', 'perMonth', 'weeklyTotal'].includes(h.frequency.kind);
}

export function challengeOf(h: Habit, idx: CheckInIndex, todayKey: DateKey): Challenge | null {
  if (!h.goalDays || h.goalDays < 1 || !supportsChallenge(h)) return null;
  const end = addDays(h.startDate, h.goalDays - 1);
  const last = todayKey < end ? todayKey : end;
  let done = 0;
  let due = 0;
  for (let k = h.startDate; k <= end; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    due++;
    if (k <= last && isDoneOn(h, idx, k)) done++;
  }
  const goal = Math.max(1, due);
  const day = Math.min(h.goalDays, Math.max(1, diffDays(todayKey, h.startDate) + 1));
  const status = done >= goal ? 'won' : todayKey > end ? 'over' : 'active';
  return { goal, done: Math.min(done, goal), day, end, status };
}
