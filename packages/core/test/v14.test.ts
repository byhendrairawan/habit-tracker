import { describe, expect, it } from 'vitest';
import { dayDots, indexCheckIns, lastWeekStart, plantOf, stageOf, weeklyRecap, SKIP_VALUE } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-21'; // Senin

const run = (id: string, from: string, n: number) => Array.from({ length: n }, (_, i) => {
  const d = new Date(`${from}T00:00:00`);
  d.setDate(d.getDate() + i);
  return ci(id, `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
});

describe('kebun: tanaman', () => {
  it('tahap mengikuti poin', () => {
    expect([0, 1, 3, 4, 9, 10, 24, 25, 59, 60, 500].map(stageOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
  });
  it('tumbuh satu poin per hari selesai, hari ini yang belum selesai tidak dihitung', () => {
    const h = habit({ id: 'p', startDate: '2026-12-11' });
    const p = plantOf(h, indexCheckIns(run('p', '2026-12-11', 10)), T);
    expect(p).toMatchObject({ points: 10, level: 3, name: 'Semak', wilted: false, toNext: 15 });
  });
  it('hari terlewat mengurangi 2 poin dan membuat layu, tidak di bawah nol', () => {
    const h = habit({ id: 'w', startDate: '2026-12-11' });
    const p = plantOf(h, indexCheckIns(run('w', '2026-12-11', 8)), T); // 11..18, lalu 19 & 20 terlewat
    expect(p.points).toBe(4);
    expect(p.wilted).toBe(true);
    const q = plantOf(h, indexCheckIns([...run('w', '2026-12-11', 8), ci('w', T)]), T);
    expect(q).toMatchObject({ points: 5, wilted: false });
    const empty = plantOf(h, indexCheckIns([]), T);
    expect(empty).toMatchObject({ points: 0, wilted: false, level: 0 });
  });
  it('hari dilewati tidak dihitung', () => {
    const h = habit({ id: 's', startDate: '2026-12-18' });
    const p = plantOf(h, indexCheckIns([ci('s', '2026-12-18'), ci('s', '2026-12-19', SKIP_VALUE), ci('s', '2026-12-20')]), T);
    expect(p).toMatchObject({ points: 2, wilted: false });
  });
  it('kebiasaan mingguan dinilai per minggu', () => {
    const h = habit({ id: 'm', frequency: { kind: 'perWeek', times: 2 }, startDate: '2026-11-30' });
    const idx = indexCheckIns([ci('m', '2026-11-30'), ci('m', '2026-12-02'), ci('m', '2026-12-08'), ci('m', '2026-12-09')]);
    // Minggu 30/11 dan 7/12 tercapai (+14), 14/12 terlewat (-7); minggu berjalan belum dinilai.
    expect(plantOf(h, idx, T)).toMatchObject({ points: 7, wilted: true });
  });
  it('kebiasaan dihindari tumbuh per hari bersih', () => {
    const h = habit({ id: 'a', kind: 'avoid', startDate: '2026-12-15' });
    expect(plantOf(h, indexCheckIns([]), T).points).toBe(6);
    expect(plantOf(h, indexCheckIns([ci('a', T, 1)]), T)).toMatchObject({ points: 4, wilted: true });
  });
});

describe('titik 7 hari', () => {
  it('status per hari', () => {
    const h = habit({ id: 'd', frequency: { kind: 'weekdays', days: [1, 3, 5] }, target: 2, startDate: '2026-12-01' });
    const idx = indexCheckIns([ci('d', '2026-12-16', 2), ci('d', '2026-12-18', 1)]);
    const dots = dayDots(h, idx, '2026-12-15', '2026-12-22', T).map((d) => d.state);
    // Sel, Rab(selesai), Kam, Jum(sebagian), Sab, Min, Sen(hari ini), Sel(besok)
    expect(dots).toEqual(['off', 'done', 'off', 'partial', 'off', 'off', 'pending', 'future']);
    const daily = habit({ id: 'x', startDate: '2026-12-01' });
    expect(dayDots(daily, indexCheckIns([]), '2026-12-20', T, T).map((d) => d.state)).toEqual(['missed', 'pending']);
  });
});

describe('rekap mingguan', () => {
  it('menghitung minggu lalu', () => {
    expect(lastWeekStart(T)).toBe('2026-12-14');
    expect(lastWeekStart('2026-12-20')).toBe('2026-12-07');
    const a = habit({ id: 'ra', name: 'Air', startDate: '2026-12-01' });
    const b = habit({ id: 'rb', name: 'Baca', startDate: '2026-12-01' });
    const idx = indexCheckIns([...run('ra', '2026-12-08', 13), ci('rb', '2026-12-14'), ci('rb', '2026-12-15')]);
    const r = weeklyRecap([a, b], idx, '2026-12-14');
    expect(r.to).toBe('2026-12-20');
    expect(r.days).toHaveLength(7);
    expect(r.completed).toBe(9);
    expect(r.perfectDays).toBe(2);
    expect(r.rate).toBeCloseTo(9 / 14);
    expect(r.star?.habit.id).toBe('ra');
    expect(r.needs?.habit.id).toBe('rb');
    expect(r.topStreak).toMatchObject({ current: 13 });
    expect(r.bestDay?.date).toBe('2026-12-14');
    expect(r.grew.map((g) => g.habit.id)).toContain('ra');
  });
});
