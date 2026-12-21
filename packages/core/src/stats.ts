import { addDays, diffDays, rangeKeys, weekStart, weekday } from './dates';
import { type CheckInIndex, countsOn, doneInWeekUntil, isDoneOn, isDueOn, isSkippedOn } from './schedule';
import type { DateKey, Habit } from './types';

const MAX_LOOKBACK_DAYS = 3650;

export interface Streak {
  current: number;
  best: number;
  unit: 'days' | 'weeks';
}

function weekCount(h: Habit, idx: CheckInIndex, ws: DateKey): number {
  return doneInWeekUntil(h, idx, addDays(ws, 6));
}

/** Streak per habit. Hari ini yang belum selesai tidak memutus streak. */
export function habitStreak(h: Habit, idx: CheckInIndex, todayKey: DateKey): Streak {
  if (h.frequency.kind === 'perWeek') {
    const times = h.frequency.times;
    const firstWeek = weekStart(h.startDate);
    const thisWeek = weekStart(todayKey);
    // best: maju dari minggu pertama
    let best = 0;
    let run = 0;
    for (let w = firstWeek; w <= thisWeek; w = addDays(w, 7)) {
      const ok = weekCount(h, idx, w) >= times;
      if (ok) best = Math.max(best, ++run);
      else if (w !== thisWeek) run = 0;
    }
    // current: mundur dari minggu ini
    let current = 0;
    let w = thisWeek;
    if (weekCount(h, idx, w) < times) w = addDays(w, -7);
    for (; w >= firstWeek; w = addDays(w, -7)) {
      if (weekCount(h, idx, w) >= times) current++;
      else break;
    }
    return { current, best: Math.max(best, current), unit: 'weeks' };
  }

  const from = h.startDate > addDays(todayKey, -MAX_LOOKBACK_DAYS) ? h.startDate : addDays(todayKey, -MAX_LOOKBACK_DAYS);
  let best = 0;
  let run = 0;
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    if (isDoneOn(h, idx, k)) best = Math.max(best, ++run);
    else if (k !== todayKey) run = 0;
  }
  let current = 0;
  let k = todayKey;
  if (countsOn(h, idx, k) && !isDoneOn(h, idx, k)) k = addDays(k, -1);
  for (; k >= from; k = addDays(k, -1)) {
    if (!countsOn(h, idx, k)) continue;
    if (isDoneOn(h, idx, k)) current++;
    else break;
  }
  return { current, best: Math.max(best, current), unit: 'days' };
}

export interface DayScore {
  date: DateKey;
  due: number;
  done: number;
}

/**
 * Skor harian untuk grafik. Habit perWeek hanya dihitung pada hari ia diselesaikan
 * (tidak menghukum hari kosong; target mingguan diukur di completionRate).
 */
export function dayScore(habits: Habit[], idx: CheckInIndex, date: DateKey): DayScore {
  let due = 0;
  let done = 0;
  for (const h of habits) {
    if (h.deleted || h.archived || !countsOn(h, idx, date)) continue;
    const ok = isDoneOn(h, idx, date);
    if (h.frequency.kind === 'perWeek') {
      if (ok) {
        due++;
        done++;
      }
      continue;
    }
    due++;
    if (ok) done++;
  }
  return { date, due, done };
}

/** Daftar habit untuk layar Hari Ini beserta status selesai. Yang dilewati tetap tampil, tapi tidak dihitung. */
export function dayItems(habits: Habit[], idx: CheckInIndex, date: DateKey) {
  const items = habits
    .filter((h) => !h.deleted && isDueOn(h, idx, date))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
    .map((h) => {
      const skipped = isSkippedOn(idx, h.id, date);
      return { habit: h, value: skipped ? 0 : (idx.get(h.id)?.get(date)?.value ?? 0), done: isDoneOn(h, idx, date), skipped };
    });
  const counted = items.filter((i) => !i.skipped);
  return { items, done: counted.filter((i) => i.done).length, total: counted.length };
}

/** Persentase penyelesaian (0..1) pada rentang tanggal inklusif; null bila tidak ada jadwal. */
export function completionRate(habits: Habit[], idx: CheckInIndex, from: DateKey, to: DateKey): number | null {
  let due = 0;
  let done = 0;
  for (const h of habits) {
    if (h.deleted || h.archived) continue;
    const start = h.startDate > from ? h.startDate : from;
    if (start > to) continue;
    if (h.frequency.kind === 'perWeek') {
      const times = h.frequency.times;
      for (let ws = weekStart(start); ws <= to; ws = addDays(ws, 7)) {
        const a = ws < start ? start : ws;
        const we = addDays(ws, 6);
        const b = we > to ? to : we;
        const span = diffDays(b, a) + 1;
        const weekDue = (times * span) / 7;
        let n = 0;
        for (let k = a; k <= b; k = addDays(k, 1)) if (isDoneOn(h, idx, k)) n++;
        due += weekDue;
        done += Math.min(n, weekDue);
      }
      continue;
    }
    for (let k = start; k <= to; k = addDays(k, 1)) {
      if (!countsOn(h, idx, k)) continue;
      due++;
      if (isDoneOn(h, idx, k)) done++;
    }
  }
  return due === 0 ? null : done / due;
}

/** Hari berturut-turut di mana semua habit terjadwal selesai. */
export function perfectDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): number {
  let k = todayKey;
  const t = dayScore(habits, idx, k);
  if (t.done < t.due) k = addDays(k, -1);
  let n = 0;
  for (let i = 0; i < MAX_LOOKBACK_DAYS; i++, k = addDays(k, -1)) {
    const s = dayScore(habits, idx, k);
    if (s.due === 0) {
      if (habits.every((h) => h.startDate > k)) break;
      continue;
    }
    if (s.done < s.due) break;
    n++;
  }
  return n;
}

/**
 * Hari aktif berturut-turut: hari dengan penyelesaian minimal `threshold` (default 75%).
 * Lebih ramah daripada hari sempurna; hari ini yang belum mencapai ambang tidak memutus streak.
 */
export function activeDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey, threshold = 0.75): number {
  const ok = (s: DayScore) => s.done / s.due >= threshold - 1e-9;
  let k = todayKey;
  const t = dayScore(habits, idx, k);
  if (t.due > 0 && !ok(t)) k = addDays(k, -1);
  let n = 0;
  for (let i = 0; i < MAX_LOOKBACK_DAYS; i++, k = addDays(k, -1)) {
    const s = dayScore(habits, idx, k);
    if (s.due === 0) {
      if (habits.every((h) => h.startDate > k)) break;
      continue;
    }
    if (!ok(s)) break;
    n++;
  }
  return n;
}

/** Streak hari aktif terpanjang sepanjang riwayat. */
export function bestActiveDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey, threshold = 0.75): number {
  const live = habits.filter((h) => !h.deleted && !h.archived);
  if (!live.length) return 0;
  let from = live.reduce((m, h) => (h.startDate < m ? h.startDate : m), todayKey);
  if (from < addDays(todayKey, -MAX_LOOKBACK_DAYS)) from = addDays(todayKey, -MAX_LOOKBACK_DAYS);
  let best = 0;
  let run = 0;
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    const s = dayScore(habits, idx, k);
    if (s.due === 0) continue;
    if (s.done / s.due >= threshold - 1e-9) best = Math.max(best, ++run);
    else if (k !== todayKey) run = 0;
  }
  return best;
}

export function series(habits: Habit[], idx: CheckInIndex, from: DateKey, to: DateKey): DayScore[] {
  return rangeKeys(from, to).map((d) => dayScore(habits, idx, d));
}

export function totalCheckIns(habits: Habit[], idx: CheckInIndex): number {
  let n = 0;
  for (const h of habits) {
    if (h.deleted) continue;
    for (const c of idx.get(h.id)?.values() ?? []) if (c.value >= h.target) n++;
  }
  return n;
}

export type Insight =
  | { kind: 'trend'; thisWeek: number; lastWeek: number }
  | { kind: 'bestWeekday'; weekday: number; rate: number }
  | { kind: 'topStreak'; habitId: string; name: string; streak: Streak }
  | { kind: 'needsAttention'; habitId: string; name: string; rate: number };

export function insights(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): Insight[] {
  const active = habits.filter((h) => !h.deleted && !h.archived);
  if (active.length === 0) return [];
  const out: Insight[] = [];

  const thisWeek = completionRate(active, idx, addDays(todayKey, -6), todayKey);
  const lastWeek = completionRate(active, idx, addDays(todayKey, -13), addDays(todayKey, -7));
  // Hanya tampilkan tren bila bergerak minimal 3 poin; tren datar tidak memberi info baru.
  if (thisWeek !== null && lastWeek !== null && Math.abs(thisWeek - lastWeek) >= 0.03) out.push({ kind: 'trend', thisWeek, lastWeek });

  const byDow = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
  for (const s of series(active, idx, addDays(todayKey, -55), addDays(todayKey, -1))) {
    const b = byDow[weekday(s.date)]!;
    b.due += s.due;
    b.done += s.done;
  }
  let bestDow = -1;
  let bestRate = 0;
  byDow.forEach((b, i) => {
    if (b.due >= 3 && b.done / b.due > bestRate) {
      bestRate = b.done / b.due;
      bestDow = i;
    }
  });
  if (bestDow >= 0 && bestRate > 0) out.push({ kind: 'bestWeekday', weekday: bestDow, rate: bestRate });

  let top: Insight | null = null;
  for (const h of active) {
    const s = habitStreak(h, idx, todayKey);
    if (s.current > 0 && (!top || (top.kind === 'topStreak' && s.current > top.streak.current)))
      top = { kind: 'topStreak', habitId: h.id, name: h.name, streak: s };
  }
  if (top) out.push(top);

  let worst: Insight | null = null;
  for (const h of active) {
    if (diffDays(todayKey, h.startDate) < 7) continue;
    const r = completionRate([h], idx, addDays(todayKey, -29), todayKey);
    if (r !== null && r < 0.5 && (!worst || (worst.kind === 'needsAttention' && r < worst.rate)))
      worst = { kind: 'needsAttention', habitId: h.id, name: h.name, rate: r };
  }
  if (worst) out.push(worst);
  return out;
}
