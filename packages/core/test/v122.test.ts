import { describe, expect, it } from 'vitest';
import { dayItems, dayScore, indexCheckIns } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-16'; // Rabu
const habits = [
  habit({ id: 'a' }),
  habit({ id: 'b' }),
  habit({ id: 'lari', frequency: { kind: 'perWeek', times: 3 } }),
  habit({ id: 'total', frequency: { kind: 'weeklyTotal' }, target: 100, unit: 'menit' }),
  habit({ id: 'bulan', frequency: { kind: 'perMonth', times: 2 } }),
  habit({ id: 'rokok', kind: 'avoid' }),
];

describe('Hari Ini dan kalender memakai angka yang sama', () => {
  const same = (cis: ReturnType<typeof ci>[], date = T) => {
    const idx = indexCheckIns(cis);
    const d = dayItems(habits, idx, date, T);
    const s = dayScore(habits, idx, date, T);
    expect([d.done, d.total]).toEqual([s.done, s.due]);
    return d;
  };
  it('kebiasaan berkuota tidak wajib per hari, tetapi tetap tampil dan ditandai fleksibel', () => {
    const d = same([ci('a', T), ci('b', T)]);
    expect(d).toMatchObject({ done: 2, total: 2 });
    expect(d.items).toHaveLength(6);
    expect(d.items.filter((i) => i.flexible).map((i) => i.habit.id)).toEqual(['lari', 'total', 'bulan']);
  });
  it('setelah selesai ikut dihitung dan tidak lagi fleksibel', () => {
    const d = same([ci('a', T), ci('lari', T)]);
    expect(d).toMatchObject({ done: 2, total: 3 });
    expect(d.items.find((i) => i.habit.id === 'lari')!.flexible).toBe(false);
  });
  it('sama juga untuk hari yang sudah lewat', () => {
    expect(same([ci('a', '2026-12-15')], '2026-12-15')).toMatchObject({ done: 2, total: 3 }); // rokok: bersih
  });
});
