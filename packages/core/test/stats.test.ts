import { describe, expect, it } from 'vitest';
import { addDays, completionRate, habitStreak, indexCheckIns, insights, perfectDayStreak, totalCheckIns } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-19'; // Sabtu

function days(id: string, from: string, n: number) {
  return Array.from({ length: n }, (_, i) => ci(id, addDays(from, i)));
}

describe('streak harian', () => {
  it('hari ini belum selesai tidak memutus streak', () => {
    const h = habit({ id: 'a' });
    const idx = indexCheckIns(days('a', '2026-12-14', 5)); // Sen..Jum
    expect(habitStreak(h, idx, T)).toEqual({ current: 5, best: 5, unit: 'days' });
  });
  it('bolong memutus streak, best tetap', () => {
    const h = habit({ id: 'a' });
    const idx = indexCheckIns([...days('a', '2026-12-01', 7), ...days('a', '2026-12-17', 3)]);
    const s = habitStreak(h, idx, T);
    expect(s.current).toBe(3);
    expect(s.best).toBe(7);
  });
  it('weekdays melewati hari tidak terjadwal', () => {
    const h = habit({ id: 'w', frequency: { kind: 'weekdays', days: [1, 3, 5] } });
    const idx = indexCheckIns([ci('w', '2026-12-07'), ci('w', '2026-12-09'), ci('w', '2026-12-11'), ci('w', '2026-12-14'), ci('w', '2026-12-16'), ci('w', '2026-12-18')]);
    expect(habitStreak(h, idx, T).current).toBe(6);
  });
  it('nilai di bawah target tidak dihitung', () => {
    const h = habit({ id: 't', target: 10 });
    const idx = indexCheckIns([ci('t', '2026-12-18', 9)]);
    expect(habitStreak(h, idx, T).current).toBe(0);
  });
});

describe('streak mingguan', () => {
  it('menghitung minggu yang memenuhi kuota; minggu berjalan tidak memutus', () => {
    const h = habit({ id: 'p', frequency: { kind: 'perWeek', times: 2 }, startDate: '2026-11-30' });
    const idx = indexCheckIns([
      ci('p', '2026-11-30'), ci('p', '2026-12-02'), // minggu 1 ok
      ci('p', '2026-12-08'), ci('p', '2026-12-10'), // minggu 2 ok
      ci('p', '2026-12-15'), // minggu 3 berjalan (1/2)
    ]);
    expect(habitStreak(h, idx, T)).toEqual({ current: 2, best: 2, unit: 'weeks' });
  });
});

describe('tingkat penyelesaian', () => {
  it('harian', () => {
    const h = habit({ id: 'a' });
    const idx = indexCheckIns(days('a', '2026-12-13', 3));
    expect(completionRate([h], idx, '2026-12-13', T)).toBeCloseTo(3 / 7);
  });
  it('perWeek dihitung proporsional per minggu', () => {
    const h = habit({ id: 'p', frequency: { kind: 'perWeek', times: 3 } });
    const idx = indexCheckIns([ci('p', '2026-12-14'), ci('p', '2026-12-15'), ci('p', '2026-12-16')]);
    expect(completionRate([h], idx, '2026-12-14', '2026-12-20')).toBe(1);
  });
  it('null bila tidak ada jadwal', () => {
    expect(completionRate([], new Map(), '2026-12-01', T)).toBeNull();
  });
});

describe('agregat', () => {
  it('perfectDayStreak & totalCheckIns', () => {
    const a = habit({ id: 'a' });
    const b = habit({ id: 'b' });
    const idx = indexCheckIns([...days('a', '2026-12-15', 5), ...days('b', '2026-12-17', 3)]);
    expect(perfectDayStreak([a, b], idx, T)).toBe(3);
    expect(totalCheckIns([a, b], idx)).toBe(8);
  });
  it('insights memuat trend & topStreak', () => {
    const a = habit({ id: 'a', name: 'Meditasi', startDate: '2026-10-01' });
    const idx = indexCheckIns(days('a', '2026-12-10', 10));
    const ins = insights([a], idx, T);
    expect(ins.map((i) => i.kind)).toContain('trend');
    const top = ins.find((i) => i.kind === 'topStreak');
    expect(top && top.kind === 'topStreak' && top.streak.current).toBe(10);
    expect(ins.map((i) => i.kind)).toContain('needsAttention'); // 10/30 hari < 50%
  });
});
