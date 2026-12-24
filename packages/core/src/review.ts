import { addDays, monthEnd, monthStart } from './dates';
import type { CheckInIndex } from './schedule';
import { completionRate } from './stats';
import type { DateKey, Habit, ScoreItem } from './types';

/** Tinjauan ditawarkan tiga hari terakhir bulan ini (untuk bulan ini) dan tujuh hari pertama (untuk bulan lalu). */
export function reviewMonth(todayKey: DateKey): string | null {
  if (Number(todayKey.slice(8)) <= 7) return prevMonth(todayKey.slice(0, 7));
  return addDays(todayKey, 3) > monthEnd(todayKey) ? todayKey.slice(0, 7) : null;
}

export const prevMonth = (month: string) => addDays(`${month}-01`, -1).slice(0, 7);

export interface MonthFacts {
  /** 0..1, atau null bila tidak ada jadwal bulan itu. */
  rate: number | null;
  /** Paling sering selesai (≥ 60%), paling banyak tiga. */
  best: { habit: Habit; rate: number }[];
  /** Paling sering terlewat (< 60%), paling banyak tiga. */
  hardest: { habit: Habit; rate: number }[];
}

/** Angka satu bulan sebagai bahan menjawab tinjauan. */
export function monthFacts(habits: Habit[], idx: CheckInIndex, month: string, todayKey: DateKey): MonthFacts {
  const from = monthStart(`${month}-01`);
  const end = monthEnd(from);
  // Hari ini belum selesai, jadi baru dihitung besok (kecuali bulannya sudah lewat).
  const to = end < todayKey ? end : addDays(todayKey, -1);
  const live = habits.filter((h) => !h.deleted && !h.archived);
  const rows = live
    .map((habit) => ({ habit, rate: to < from ? null : completionRate([habit], idx, from, to) }))
    .filter((r): r is { habit: Habit; rate: number } => r.rate !== null)
    .sort((a, b) => b.rate - a.rate);
  return {
    rate: to < from ? null : completionRate(live, idx, from, to),
    best: rows.filter((r) => r.rate >= 0.6).slice(0, 3),
    hardest: rows.filter((r) => r.rate < 0.6).reverse().slice(0, 3),
  };
}

/** Isi kartu skor yang masih ada, menurut urutan ditulis. */
export const liveScores = (scores: Record<string, ScoreItem>) =>
  Object.values(scores).filter((s) => !s.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.id.localeCompare(b.id));
