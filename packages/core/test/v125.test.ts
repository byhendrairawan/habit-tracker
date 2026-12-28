import { describe, expect, it } from 'vitest';
import { type CheckIn, type Frequency, type Habit, activeDayStreak, addDays, badges, bestActiveDayStreak, dayScore, indexCheckIns, insights, perfectDayStreak, reindex } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-28';

/** Angka acak yang bisa diulang. */
const random = (seed: number) => () => ((seed = (seed * 48271) % 2147483647) / 2147483647);

/** Cara hitung per tanggal, langsung dari dayScore: lambat, tetapi mudah diperiksa. */
function plain(habits: Habit[], idx: ReturnType<typeof indexCheckIns>, ok: (done: number, due: number) => boolean) {
  const days = Array.from({ length: 500 }, (_, i) => dayScore(habits, idx, addDays(T, -i), T));
  let current = 0;
  for (const [i, s] of days.entries()) {
    if (!s.due) continue;
    if (ok(s.done, s.due)) current++;
    else if (i) break;
  }
  let best = 0;
  let run = 0;
  for (const [i, s] of [...days.entries()].reverse()) {
    if (!s.due) continue;
    if (ok(s.done, s.due)) best = Math.max(best, ++run);
    else if (i) run = 0;
  }
  return { current, best, perfect: days.filter((s) => s.due && s.done >= s.due).length };
}

describe('hitungan hari aktif', () => {
  it('sama dengan menghitung tanggal satu per satu, juga setelah satu check-in berubah', () => {
    const freqs: Frequency[] = [{ kind: 'daily' }, { kind: 'weekdays', days: [1, 3, 5] }, { kind: 'everyN', every: 3 }, { kind: 'perWeek', times: 3 }, { kind: 'weeklyTotal' }, { kind: 'perMonth', times: 4 }];
    for (let seed = 1; seed <= 25; seed++) {
      const r = random(seed * 7919);
      const habits = Array.from({ length: 1 + Math.floor(r() * 7) }, (_, i) => habit({
        id: `s${seed}-${i}`, frequency: freqs[Math.floor(r() * freqs.length)]!, startDate: addDays(T, 5 - Math.floor(r() * 150)), target: r() < 0.3 ? 2 : 1,
        ...(r() < 0.15 && { kind: 'avoid' as const }), ...(r() < 0.15 && { archived: true }), ...(r() < 0.1 && { deleted: true }), ...(r() < 0.2 && { endDate: addDays(T, -Math.floor(r() * 40)) }),
      }));
      const src: Record<string, CheckIn> = {};
      for (const h of habits) for (let d = 0; d < 150; d++) if (r() < 0.9) { const c = ci(h.id, addDays(T, -d), r() < 0.05 ? -1 : r() < 0.9 ? 2 : 1); src[c.id] = c; }
      let idx = indexCheckIns(Object.values(src));
      const check = () => {
        const active = plain(habits, idx, (a, b) => a / b >= 0.75 - 1e-9);
        const perfect = plain(habits, idx, (a, b) => a >= b);
        expect(activeDayStreak(habits, idx, T)).toBe(active.current);
        expect(bestActiveDayStreak(habits, idx, T)).toBe(active.best);
        expect(perfectDayStreak(habits, idx, T)).toBe(perfect.current);
        expect(badges(habits, idx, T).find((b) => b.id === 'perfect10')!.progress).toBe(Math.min(1, perfect.perfect / 10));
      };
      check();
      const c = ci(habits[0]!.id, addDays(T, -2), 0);
      const next = { ...src, [c.id]: c };
      idx = reindex({ src, idx }, next, [c.id]);
      check();
    }
  });

  it('streak terpanjang membandingkan hari, bukan angka: 5 minggu lebih lama dari 10 hari', () => {
    const harian = habit({ id: 'harian', startDate: addDays(T, -60) });
    const mingguan = habit({ id: 'mingguan', frequency: { kind: 'perWeek', times: 1 }, startDate: addDays(T, -60) });
    const idx = indexCheckIns([
      ...Array.from({ length: 10 }, (_, i) => ci('harian', addDays(T, -i))),
      ...Array.from({ length: 5 }, (_, i) => ci('mingguan', addDays(T, -7 * i))),
    ]);
    expect(insights([harian, mingguan], idx, T).find((x) => x.kind === 'topStreak')).toMatchObject({ habitId: 'mingguan' });
  });
});
