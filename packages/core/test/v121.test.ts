import { describe, expect, it } from 'vitest';
import { addDays, badges, challengeOf, indexCheckIns, yearRecap } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-19';
const won = (h: ReturnType<typeof habit>, t: string) => badges([h], indexCheckIns([]), t).find((b) => b.id === 'challenge')!.earned;

describe('tantangan pada kebiasaan yang dihindari', () => {
  it('hari terakhir baru dihitung setelah lewat', () => {
    const h = habit({ kind: 'avoid', goalDays: 5, startDate: addDays(T, -4) });
    const idx = indexCheckIns([]);
    expect(challengeOf(h, idx, T)).toMatchObject({ done: 4, goal: 5, status: 'active' });
    expect(won(h, T)).toBe(false);
    expect(challengeOf(h, idx, addDays(T, 1))).toMatchObject({ done: 5, status: 'won' });
    expect(won(h, addDays(T, 1))).toBe(true);
  });
  it('tantangan satu hari tidak langsung menang', () => {
    expect(challengeOf(habit({ kind: 'avoid', goalDays: 1, startDate: T }), indexCheckIns([]), T)?.status).toBe('active');
  });
});

describe('rekap tahun berjalan', () => {
  it('persentasenya tidak turun hanya karena hari baru dimulai', () => {
    const h = habit({ id: 'a', startDate: addDays(T, -9) });
    const done = Array.from({ length: 9 }, (_, i) => ci('a', addDays(T, i - 9)));
    const pagi = yearRecap([h], indexCheckIns(done), 2026, T);
    expect(pagi.rate).toBe(1);
    expect(pagi.months[11]).toBe(1);
    expect(yearRecap([h], indexCheckIns([...done, ci('a', T)]), 2026, T).rate).toBe(1);
    // Begitu harinya lewat tanpa dicentang, barulah turun.
    expect(yearRecap([h], indexCheckIns(done), 2026, addDays(T, 1)).rate).toBeCloseTo(0.9, 5);
  });
});
