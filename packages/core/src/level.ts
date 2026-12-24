import { addDays, weekStart } from './dates';
import { type CheckInIndex, countsOn, isActive, isAvoid, isDoneOn, perHabit, periodOf, periodProgressUntil, periodQuota, targetOn, valueOn } from './schedule';
import type { DateKey, Habit } from './types';

const WINDOW_DAYS = 28;
const MIN_DUE = 8;
const WEEKS = 4;

export interface LevelSuggestion {
  dir: 'up' | 'down';
  /** Yang diubah: target per hari/minggu, atau jumlah kali per minggu. */
  field: 'target' | 'times';
  from: number;
  to: number;
  /** Jadwal (hari atau minggu) yang tercapai dari yang dinilai. */
  done: number;
  due: number;
  unit: 'days' | 'weeks';
}

/** Kelipatan 1, 2, 5, 10, 20, … terkecil yang tidak kurang dari x, supaya hasilnya angka yang enak dibaca. */
function niceStep(x: number): number {
  const base = 10 ** Math.floor(Math.log10(x) + 1e-9);
  return base * [1, 2, 5, 10].find((m) => m * base >= x - 1e-9)!;
}

const tidy = (x: number) => Math.round(x * 1000) / 1000;

/** Satu langkah kecil: naik sekitar 10%, turun sekitar 20%. */
export function nudge(target: number, dir: 'up' | 'down'): number {
  const raw = niceStep(target * (dir === 'up' ? 0.1 : 0.2));
  const step = Number.isInteger(target) ? Math.max(1, raw) : raw;
  return tidy(dir === 'up' ? target + step : target - step);
}

/**
 * Saran naik atau turun target dari empat minggu terakhir. Naik bila target hampir selalu tercapai penuh;
 * turun bila paling banyak separuhnya. Setelah dijawab atau setelah target diganti, ditunda empat minggu.
 */
export const suggestLevel = perHabit((h, idx, todayKey): LevelSuggestion | null => {
  if (!isActive(h) || isAvoid(h) || h.goalDays || h.frequency.kind === 'perMonth') return null;
  if (h.pausedUntil && h.pausedUntil >= todayKey) return null;
  const from = addDays(todayKey, -WINDOW_DAYS);
  if ((h.tunedAt && h.tunedAt > from) || h.past?.some((p) => p.until >= from)) return null;
  return periodOf(h) ? byWeeks(h, idx, todayKey) : byDays(h, idx, from, todayKey);
});

function byDays(h: Habit, idx: CheckInIndex, from: DateKey, todayKey: DateKey): LevelSuggestion | null {
  if (h.target <= 1) return null;
  let due = 0;
  let full = 0;
  let any = 0;
  for (let k = from; k < todayKey; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    due++;
    if (valueOn(idx, h.id, k) >= targetOn(h, k)) full++;
    if (isDoneOn(h, idx, k)) any++;
  }
  if (due < MIN_DUE) return null;
  const make = (dir: 'up' | 'down', done: number) => suggestion(dir, 'target', h.target, nudge(h.target, dir), done, due, 'days');
  if (full >= due * 0.9) return make('up', full);
  // Tanpa satu pun hari selesai, masalahnya biasanya bukan besarnya target.
  if (any > 0 && any <= due * 0.5) return make('down', any);
  return null;
}

function byWeeks(h: Habit, idx: CheckInIndex, todayKey: DateKey): LevelSuggestion | null {
  let due = 0;
  let met = 0;
  let some = false;
  for (let i = 1; i <= WEEKS; i++) {
    const start = addDays(weekStart(todayKey), -7 * i);
    if (start < h.startDate) break;
    const need = periodQuota(h, idx, start);
    if (need <= 0) continue;
    due++;
    const got = periodProgressUntil(h, idx, addDays(start, 6));
    if (got > 0) some = true;
    if (got >= need - 1e-9) met++;
  }
  if (due < 3) return null;
  const dir = met === due ? 'up' : some && met <= due / 3 ? 'down' : null;
  if (!dir) return null;
  const f = h.frequency;
  if (f.kind === 'perWeek') {
    const to = f.times + (dir === 'up' ? 1 : -1);
    return to < 1 || to > 7 ? null : suggestion(dir, 'times', f.times, to, met, due, 'weeks');
  }
  return suggestion(dir, 'target', h.target, nudge(h.target, dir), met, due, 'weeks');
}

function suggestion(dir: 'up' | 'down', field: 'target' | 'times', from: number, to: number, done: number, due: number, unit: 'days' | 'weeks'): LevelSuggestion | null {
  return to > 0 && to <= 100000 ? { dir, field, from, to, done, due, unit } : null;
}

/** Perubahan pada kebiasaan bila saran diterima. */
export function applyLevel(h: Habit, s: LevelSuggestion): Partial<Habit> {
  return s.field === 'times' && h.frequency.kind === 'perWeek' ? { frequency: { ...h.frequency, times: s.to } } : { target: s.to };
}
