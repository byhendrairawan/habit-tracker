import { addDays, weekday } from './dates';
import { type CheckInIndex, countsOn, isAvoid, isDoneOn, isScheduled, isSkippedOn, perHabit, periodOf, periodProgressUntil, periodQuota, valueOn } from './schedule';
import { type DayScore, completionRate, habitStreak, series } from './stats';
import type { DateKey, Habit } from './types';

const MAX_LOOKBACK_DAYS = 3650;

/** Tahap tumbuh tanaman di Kebun. `min` = poin minimal untuk mencapai tahap itu. */
export const PLANT_STAGES = [
  { min: 0, name: 'Biji' },
  { min: 1, name: 'Tunas' },
  { min: 4, name: 'Bibit' },
  { min: 10, name: 'Semak' },
  { min: 25, name: 'Pohon' },
  { min: 60, name: 'Pohon berbunga' },
] as const;

export interface Plant {
  /** 0..5, indeks PLANT_STAGES. */
  level: number;
  name: string;
  /** Poin pertumbuhan: +1 per hari selesai, berkurang saat terlewat (tidak pernah di bawah 0). */
  points: number;
  /** Poin yang masih dibutuhkan untuk tahap berikutnya; null bila sudah tahap terakhir. */
  toNext: number | null;
  /** Layu: jadwal terakhir yang sudah lewat terlewat. Pulih begitu diselesaikan lagi. */
  wilted: boolean;
}

export function stageOf(points: number): number {
  let level = 0;
  for (let i = 0; i < PLANT_STAGES.length; i++) if (points >= PLANT_STAGES[i]!.min) level = i;
  return level;
}

/**
 * Tanaman untuk satu kebiasaan. Tumbuh mengikuti konsistensi, tapi memaafkan:
 * satu hari terlewat hanya mengurangi 2 poin dan membuatnya layu, tidak pernah mati.
 * Kebiasaan berperiode (mingguan/bulanan) dinilai per periode (setara 7 atau 30 hari).
 */
export const plantOf = perHabit(growPlant);

function growPlant(h: Habit, idx: CheckInIndex, todayKey: DateKey): Plant {
  let points = 0;
  let lastMissed = false;
  let everDone = false;
  const from = h.startDate > addDays(todayKey, -MAX_LOOKBACK_DAYS) ? h.startDate : addDays(todayKey, -MAX_LOOKBACK_DAYS);
  const p = periodOf(h);
  if (p) {
    const gain = p.unit === 'weeks' ? 7 : 30;
    const cur = p.start(todayKey);
    for (let ps = p.start(from); ps <= cur; ps = addDays(p.end(ps), 1)) {
      const need = periodQuota(h, idx, ps);
      const n = periodProgressUntil(h, idx, p.end(ps));
      if (need <= 0 && n <= 0) continue; // seluruh periode dilewati: tidak tumbuh, tidak layu
      const met = n >= need - 1e-9;
      if (met) {
        points += gain;
        everDone = true;
        lastMissed = false;
      } else if (ps !== cur) {
        points = Math.max(0, points - gain);
        lastMissed = true;
      }
    }
  } else {
    const avoid = isAvoid(h);
    for (let k = from; k <= todayKey; k = addDays(k, 1)) {
      if (!countsOn(h, idx, k)) continue;
      const ok = isDoneOn(h, idx, k);
      // Hari ini belum berakhir: belum selesai bukan berarti terlewat (untuk "hindari", hari bersih baru dihitung besok).
      if (k === todayKey && (avoid ? ok : !ok)) continue;
      if (ok) {
        points++;
        everDone = true;
        lastMissed = false;
      } else {
        points = Math.max(0, points - 2);
        lastMissed = true;
      }
    }
  }
  const level = stageOf(points);
  const next = PLANT_STAGES[level + 1];
  return { level, name: PLANT_STAGES[level]!.name, points, toNext: next ? next.min - points : null, wilted: lastMissed && everDone };
}

export type DotState = 'done' | 'partial' | 'missed' | 'skip' | 'off' | 'pending' | 'future';

/** Status per hari untuk deretan titik (mis. 7 hari terakhir) di daftar kebiasaan. */
export function dayDots(h: Habit, idx: CheckInIndex, from: DateKey, to: DateKey, todayKey: DateKey): { date: DateKey; state: DotState }[] {
  const out: { date: DateKey; state: DotState }[] = [];
  const periodic = !!periodOf(h);
  const avoid = isAvoid(h);
  for (let k = from; k <= to; k = addDays(k, 1)) {
    let state: DotState;
    const v = valueOn(idx, h.id, k);
    if (k > todayKey) state = 'future';
    else if (!isScheduled(h, k)) state = 'off';
    else if (isSkippedOn(idx, h.id, k)) state = 'skip';
    else if (avoid) state = v > 0 ? 'missed' : k === todayKey ? 'pending' : 'done';
    else if (isDoneOn(h, idx, k)) state = 'done';
    else if (v > 0) state = 'partial';
    else if (periodic) state = 'off';
    else state = k === todayKey ? 'pending' : 'missed';
    out.push({ date: k, state });
  }
  return out;
}

export interface WeeklyRecap {
  from: DateKey;
  to: DateKey;
  rate: number | null;
  prevRate: number | null;
  days: DayScore[];
  bestDay: DayScore | null;
  perfectDays: number;
  /** Jumlah kebiasaan (bukan "hindari") yang selesai sepanjang minggu. */
  completed: number;
  star: { habit: Habit; rate: number } | null;
  needs: { habit: Habit; rate: number } | null;
  topStreak: { habit: Habit; current: number; unit: 'days' | 'weeks' | 'months' } | null;
  /** Tanaman yang naik tahap selama minggu ini. */
  grew: { habit: Habit; name: string }[];
}

/** Rekap satu minggu (Senin `from` sampai Minggu) untuk kartu cerita mingguan. */
export function weeklyRecap(habits: Habit[], idx: CheckInIndex, from: DateKey): WeeklyRecap {
  const to = addDays(from, 6);
  const active = habits.filter((h) => !h.deleted && !h.archived && h.startDate <= to);
  const days = series(active, idx, from, to);
  let bestDay: DayScore | null = null;
  let perfectDays = 0;
  for (const d of days) {
    if (!d.due) continue;
    if (d.done >= d.due) perfectDays++;
    const r = d.done / d.due;
    if (!bestDay || r > bestDay.done / bestDay.due || (r === bestDay.done / bestDay.due && d.done > bestDay.done)) bestDay = d;
  }
  let completed = 0;
  const build = active.filter((h) => !isAvoid(h));
  for (const h of build) for (let k = from; k <= to; k = addDays(k, 1)) if (countsOn(h, idx, k) && isDoneOn(h, idx, k)) completed++;
  const rates = build
    .map((h) => ({ habit: h, rate: completionRate([h], idx, from, to) }))
    .filter((r): r is { habit: Habit; rate: number } => r.rate !== null);
  const sorted = [...rates].sort((a, b) => b.rate - a.rate || a.habit.sortOrder - b.habit.sortOrder);
  const star = sorted[0] && sorted[0].rate > 0 ? sorted[0] : null;
  const low = sorted[sorted.length - 1];
  const needs = low && low.rate < 0.5 && low.habit.id !== star?.habit.id ? low : null;
  let topStreak: WeeklyRecap['topStreak'] = null;
  for (const h of build) {
    const s = habitStreak(h, idx, to);
    const days = s.current * (s.unit === 'days' ? 1 : s.unit === 'weeks' ? 7 : 30);
    const best = topStreak ? topStreak.current * (topStreak.unit === 'days' ? 1 : topStreak.unit === 'weeks' ? 7 : 30) : 0;
    if (s.current > 0 && days > best) topStreak = { habit: h, current: s.current, unit: s.unit };
  }
  const grew: WeeklyRecap['grew'] = [];
  for (const h of active) {
    const before = h.startDate < from ? plantOf(h, idx, addDays(from, -1)).level : 0;
    const after = plantOf(h, idx, to);
    if (after.level > before) grew.push({ habit: h, name: after.name });
  }
  return {
    from, to, days, bestDay, perfectDays, completed, star, needs, topStreak, grew,
    rate: completionRate(active, idx, from, to),
    prevRate: completionRate(active, idx, addDays(from, -7), addDays(from, -1)),
  };
}

/** Senin minggu lalu: rekap ditawarkan untuk minggu yang sudah selesai. */
export function lastWeekStart(todayKey: DateKey): DateKey {
  const back = (weekday(todayKey) + 6) % 7; // hari sejak Senin
  return addDays(todayKey, -back - 7);
}
