import { type CheckInIndex, countsOn, isAvoid, isDoneOn } from './schedule';
import type { DateKey, DayNote, Habit } from './types';

/** Suasana hati per tanggal: dari catatan hari bila ada, selain itu rata-rata catatan kebiasaan hari itu. */
export function moodByDay(habits: Habit[], idx: CheckInIndex, days: Record<string, DayNote>, from: DateKey, to: DateKey): Map<DateKey, number> {
  const by = new Map<DateKey, { sum: number; n: number }>();
  for (const h of habits) {
    if (h.deleted) continue;
    for (const c of idx.get(h.id)?.values() ?? []) {
      if (c.deleted || !c.mood || c.date < from || c.date > to) continue;
      const m = by.get(c.date) ?? { sum: 0, n: 0 };
      m.sum += c.mood;
      m.n++;
      by.set(c.date, m);
    }
  }
  const out = new Map([...by].map(([d, m]) => [d, m.sum / m.n]));
  for (const d of Object.values(days)) if (!d.deleted && d.mood && d.id >= from && d.id <= to) out.set(d.id, d.mood);
  return out;
}

export interface MoodLink {
  habit: Habit;
  /** Rata-rata suasana hati pada hari kebiasaan ini selesai, dan pada hari terjadwal yang tidak. */
  done: number;
  missed: number;
  doneDays: number;
  missedDays: number;
}

/** Hari minimal di tiap sisi, supaya satu hari buruk tidak dibaca sebagai pola. */
export const MOOD_MIN_DAYS = 5;
const MIN_GAP = 0.3;

/**
 * Kebiasaan yang harinya terasa berbeda antara dilakukan dan tidak, dari selisih terbesar.
 * Hari ini belum dihitung karena masih bisa berubah. Ini keterkaitan, bukan sebab-akibat.
 */
export function moodLinks(habits: Habit[], idx: CheckInIndex, moods: Map<DateKey, number>, todayKey: DateKey): MoodLink[] {
  const out: MoodLink[] = [];
  for (const habit of habits) {
    if (habit.deleted || habit.archived || isAvoid(habit)) continue;
    const yes = { sum: 0, n: 0 };
    const no = { sum: 0, n: 0 };
    for (const [date, mood] of moods) {
      if (date >= todayKey || !countsOn(habit, idx, date)) continue;
      const side = isDoneOn(habit, idx, date) ? yes : no;
      side.sum += mood;
      side.n++;
    }
    if (yes.n < MOOD_MIN_DAYS || no.n < MOOD_MIN_DAYS) continue;
    const link = { habit, done: yes.sum / yes.n, missed: no.sum / no.n, doneDays: yes.n, missedDays: no.n };
    if (Math.abs(link.done - link.missed) >= MIN_GAP) out.push(link);
  }
  return out.sort((a, b) => Math.abs(b.done - b.missed) - Math.abs(a.done - a.missed));
}
