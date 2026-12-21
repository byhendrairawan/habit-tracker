import { describe, expect, it } from 'vitest';
import { SKIP_VALUE, activeDayStreak, addDays, bestActiveDayStreak, completionRate, dayItems, dayScore, habitStreak, indexCheckIns } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-19'; // Sabtu
const days = (id: string, from: string, n: number) => Array.from({ length: n }, (_, i) => ci(id, addDays(from, i)));

describe('lewati (skip)', () => {
  it('hari yang dilewati tidak memutus streak dan tidak dihitung', () => {
    const h = habit({ id: 'a' });
    const idx = indexCheckIns([...days('a', '2026-12-14', 2), ci('a', '2026-12-16', SKIP_VALUE), ...days('a', '2026-12-17', 2)]);
    expect(habitStreak(h, idx, T).current).toBe(4);
    expect(dayScore([h], idx, '2026-12-16')).toEqual({ date: '2026-12-16', due: 0, done: 0 });
    expect(completionRate([h], idx, '2026-12-14', '2026-12-18')).toBe(1);
  });
  it('dayItems menampilkan yang dilewati tanpa menghitungnya', () => {
    const a = habit({ id: 'a' });
    const b = habit({ id: 'b' });
    const idx = indexCheckIns([ci('a', T, SKIP_VALUE), ci('b', T)]);
    const d = dayItems([a, b], idx, T);
    expect(d.items).toHaveLength(2);
    expect(d.items.find((i) => i.habit.id === 'a')).toMatchObject({ skipped: true, value: 0, done: false });
    expect(d.total).toBe(1);
    expect(d.done).toBe(1);
  });
});

describe('streak hari aktif', () => {
  it('cukup 75% kebiasaan selesai per hari', () => {
    const hs = ['a', 'b', 'c', 'd', 'e'].map((id) => habit({ id }));
    // 4 dari 5 selesai tiap hari selama 5 hari (a..d), e tidak pernah
    const idx = indexCheckIns(['a', 'b', 'c', 'd'].flatMap((id) => days(id, '2026-12-14', 5)));
    expect(activeDayStreak(hs, idx, T)).toBe(5);
    expect(activeDayStreak(hs, idx, T, 1)).toBe(0);
    expect(bestActiveDayStreak(hs, idx, T)).toBe(5);
  });
  it('hari di bawah ambang memutus streak', () => {
    const hs = ['a', 'b'].map((id) => habit({ id }));
    const idx = indexCheckIns([...days('a', '2026-12-14', 5), ...days('b', '2026-12-14', 2), ...days('b', '2026-12-17', 2)]);
    expect(activeDayStreak(hs, idx, T)).toBe(2);
    expect(bestActiveDayStreak(hs, idx, T)).toBe(2);
  });
});
