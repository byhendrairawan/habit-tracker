import { describe, expect, it } from 'vitest';
import { type CheckIn, type Habit, addDays, completionRate, indexCheckIns, rateToDate } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-24'; // Kamis
const MON = '2026-12-21';
const past = (h: Habit, from = 1) => Array.from({ length: 3 }, (_, i) => ci(h.id, addDays(T, -from - i)));
const rate = (h: Habit[], c: CheckIn[], from = MON) => rateToDate(h, indexCheckIns(c), from, T);

describe('rateToDate', () => {
  it('hari ini yang belum dicentang tidak menurunkan angka, yang selesai ikut dihitung', () => {
    const a = habit();
    const b = habit();
    const done = [...past(a), ...past(b)];
    expect(completionRate([a, b], indexCheckIns(done), MON, T)).toBe(0.75);
    expect(rate([a, b], done)).toBe(1);
    const half = done.slice(1); // satu hari terlewat
    expect(rate([a, b], half)).toBeCloseTo(5 / 6);
    expect(rate([a, b], [...half, ci(a.id, T)])).toBeCloseTo(6 / 7);
  });
  it('hari pertama: kosong sampai ada yang selesai', () => {
    const h = habit({ startDate: T });
    expect(rate([h], [])).toBeNull();
    expect(rate([h], [ci(h.id, T)])).toBe(1);
  });
  it('yang dihindari baru dihitung hari ini bila terlanjur terjadi', () => {
    const h = habit({ kind: 'avoid' });
    expect(rate([h], [])).toBe(1);
    expect(rate([h], [ci(h.id, T)])).toBe(0.75);
    expect(rate([{ ...h, startDate: T }], [])).toBeNull();
  });
  it('mengisi sebagian target mingguan tidak menurunkan angka', () => {
    const h = habit({ frequency: { kind: 'weeklyTotal' }, target: 70 });
    const before = [ci(h.id, MON, 30)];
    expect(rate([h], before)).toBeCloseTo(1);
    expect(rate([h], [...before, ci(h.id, T, 1)])).toBeCloseTo(1);
  });
  it('dilewati hari ini tidak dihitung, dan yang diarsipkan diabaikan', () => {
    const h = habit();
    expect(rate([h], [...past(h), ci(h.id, T, -1)])).toBe(1);
    expect(rate([{ ...h, archived: true }], past(h))).toBeNull();
  });
});
