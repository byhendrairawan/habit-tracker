import { addDays } from './dates';
import { type CheckInIndex, isAvoid } from './schedule';
import { type DayScore, completionRate, habitStreak, rateToDate, series, totalCheckIns } from './stats';
import type { DateKey, Habit } from './types';

export interface YearRecap {
  year: number;
  from: DateKey;
  to: DateKey;
  /** Berapa kali kebiasaan diselesaikan sepanjang tahun. */
  completed: number;
  /** Hari dengan minimal satu kebiasaan selesai, dan hari yang punya jadwal. */
  activeDays: number;
  scheduledDays: number;
  perfectDays: number;
  rate: number | null;
  /** Penyelesaian per bulan (0 = Januari); null bila bulan itu tidak punya jadwal. */
  months: (number | null)[];
  bestMonth: number | null;
  /** Kebiasaan yang paling sering diselesaikan. */
  top: { habit: Habit; times: number }[];
  longest: { habit: Habit; best: number; unit: 'days' | 'weeks' | 'months' } | null;
}

/** Tahun yang direkap: mulai 15 Desember tahun berjalan, sebelum itu tahun lalu. */
export function recapYear(todayKey: DateKey): number {
  const y = Number(todayKey.slice(0, 4));
  return todayKey.slice(5) >= '12-15' ? y : y - 1;
}

const UNIT_DAYS = { days: 1, weeks: 7, months: 30 } as const;

/** Ringkasan satu tahun kalender (sampai `todayKey` bila tahunnya masih berjalan). */
export function yearRecap(habits: Habit[], idx: CheckInIndex, year: number, todayKey: DateKey): YearRecap {
  const from = `${year}-01-01`;
  const end = `${year}-12-31`;
  const to = end < todayKey ? end : todayKey;
  const live = habits.filter((h) => !h.deleted && h.startDate <= to);
  // Tanggal pengarsipan tidak tercatat: yang diarsipkan ikut di jumlah, tetapi tidak menurunkan persentase.
  const active = live.filter((h) => !h.archived);
  // Hanya catatan di dalam tahun ini, agar jumlah dan streak tidak membawa tahun lain.
  const own: CheckInIndex = new Map();
  for (const h of live) {
    const days = [...(idx.get(h.id) ?? [])].filter(([d]) => d >= from && d <= to);
    if (days.length) own.set(h.id, new Map(days));
  }
  // Hari ini baru dihitung bila hasilnya sudah pasti, supaya angkanya tidak turun tiap pagi.
  const rate = (a: DateKey, b: DateKey) => (b >= todayKey ? rateToDate(active, own, a, todayKey) : completionRate(active, own, a, b));
  const days: DayScore[] = from <= to ? series(active, own, from, to) : [];
  const due = days.filter((d) => d.due > 0);
  const months = Array.from({ length: 12 }, (_, m) => {
    const a = `${year}-${String(m + 1).padStart(2, '0')}-01`;
    if (a > to) return null;
    const next = m === 11 ? `${year + 1}-01-01` : `${year}-${String(m + 2).padStart(2, '0')}-01`;
    const b = addDays(next, -1);
    return rate(a, b);
  });
  let bestMonth: number | null = null;
  months.forEach((r, i) => {
    if (r !== null && r > 0 && (bestMonth === null || r > months[bestMonth]!)) bestMonth = i;
  });
  const build = live.filter((h) => !isAvoid(h));
  const top = build.map((habit) => ({ habit, times: totalCheckIns([habit], own) })).filter((x) => x.times > 0).sort((a, b) => b.times - a.times || a.habit.sortOrder - b.habit.sortOrder);
  let longest: YearRecap['longest'] = null;
  for (const habit of build) {
    const s = habitStreak(habit, own, to);
    if (s.best > 0 && (!longest || s.best * UNIT_DAYS[s.unit] > longest.best * UNIT_DAYS[longest.unit])) longest = { habit, best: s.best, unit: s.unit };
  }
  return {
    year, from, to, months, bestMonth, top, longest,
    completed: top.reduce((a, x) => a + x.times, 0),
    activeDays: days.filter((d) => d.done > 0).length,
    scheduledDays: due.length,
    perfectDays: due.filter((d) => d.done >= d.due).length,
    rate: from <= to ? rate(from, to) : null,
  };
}
