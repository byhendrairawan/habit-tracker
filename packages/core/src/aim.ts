import { addDays, diffDays } from './dates';
import { type CheckInIndex, isAvoid, perHabit } from './schedule';
import type { DateKey, Habit } from './types';

const PACE_DAYS = 28;

export interface AimProgress {
  total: number;
  /** Jumlah yang sudah terkumpul sejak sasaran dipasang. */
  sum: number;
  left: number;
  /** 0..1 */
  ratio: number;
  reached: boolean;
  /** Tenggatnya sudah lewat dan belum tercapai. */
  over: boolean;
  /** Rata-rata per hari dalam empat minggu terakhir (atau sejak dipasang bila lebih baru). */
  pace: number;
  /** Yang dibutuhkan per hari sampai tenggat, termasuk hari ini. Null bila tanpa tenggat, tercapai, atau lewat. */
  need: number | null;
  /** Perkiraan tanggal tercapai dengan laju sekarang. Null bila belum ada laju atau lebih dari sepuluh tahun lagi. */
  eta: DateKey | null;
}

/** Kemajuan menuju sasaran total sebuah kebiasaan; null bila tidak punya sasaran. */
export const aimOf = perHabit((h: Habit, idx: CheckInIndex, todayKey: DateKey): AimProgress | null => {
  const a = h.aim;
  if (!a || isAvoid(h)) return null;
  const since = [a.from, addDays(todayKey, -(PACE_DAYS - 1))].sort().pop()!;
  let sum = 0;
  let recent = 0;
  for (const c of idx.get(h.id)?.values() ?? []) {
    if (c.value <= 0 || c.date < a.from || c.date > (a.by ?? todayKey) || c.date > todayKey) continue;
    sum += c.value;
    if (c.date >= since) recent += c.value;
  }
  sum = Math.round(sum * 1000) / 1000;
  const left = Math.max(0, Math.round((a.total - sum) * 1000) / 1000);
  const reached = left === 0;
  const over = !reached && !!a.by && a.by < todayKey;
  const pace = todayKey < a.from ? 0 : recent / (diffDays(todayKey, since) + 1);
  const start = todayKey > a.from ? todayKey : a.from;
  const days = pace > 0 ? Math.ceil(left / pace) : Infinity;
  return {
    total: a.total, sum, left, reached, over, pace,
    ratio: Math.min(1, sum / a.total),
    need: a.by && !reached && !over ? left / (diffDays(a.by, start) + 1) : null,
    eta: !reached && !over && days <= 3650 ? addDays(todayKey, days) : null,
  };
});
