import { describe, expect, it } from 'vitest';
import { addDays, habitStreak, indexCheckIns, perHabit, recapYear, reindex, strengthOf, validateHabit, yearRecap } from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-23';
const run = (id: string, from: string, n: number, value = 1) => Array.from({ length: n }, (_, i) => ci(id, addDays(from, i), value));

describe('kekuatan kebiasaan', () => {
  const h = habit({ id: 'a', startDate: addDays(T, -60) });
  it('naik mendekati 1, dan satu hari terlewat hanya mengurangi sedikit', () => {
    const all = run('a', addDays(T, -60), 60);
    const full = strengthOf(h, indexCheckIns(all), T).score;
    expect(full).toBeGreaterThan(0.94);
    const missed = strengthOf({ ...h }, indexCheckIns(all.slice(0, -1)), T).score;
    expect(full - missed).toBeLessThan(0.06);
    expect(missed).toBeLessThan(full);
  });
  it('separuh jalan setelah 13 hari', () => {
    const x = habit({ id: 'b', startDate: addDays(T, -13) });
    expect(strengthOf(x, indexCheckIns(run('b', addDays(T, -13), 13)), T).score).toBeCloseTo(0.5, 5);
  });
  it('hari yang dilewati dan hari ini yang belum selesai tidak dihitung', () => {
    const base = run('a', addDays(T, -60), 58);
    const skipped = [...base, ci('a', addDays(T, -2), -1), ci('a', addDays(T, -1), -1)];
    const s = strengthOf({ ...h }, indexCheckIns(skipped), T);
    expect(s.history.at(-1)!.date).toBe(addDays(T, -3));
  });
  it('target berhitung mendapat nilai sebagian', () => {
    const w = habit({ id: 'w', target: 8, startDate: addDays(T, -10) });
    const half = strengthOf(w, indexCheckIns(run('w', addDays(T, -10), 10, 4)), T).score;
    expect(half).toBeGreaterThan(0);
    expect(half).toBeCloseTo(strengthOf({ ...w }, indexCheckIns(run('w', addDays(T, -10), 10, 8)), T).score / 2, 5);
  });
  it('kuota mingguan dinilai per minggu; minggu berjalan tidak menghukum', () => {
    const p = habit({ id: 'p', frequency: { kind: 'perWeek', times: 2 }, startDate: '2026-12-07' });
    const cs = ['2026-12-07', '2026-12-09', '2026-12-14', '2026-12-16'].map((d) => ci('p', d));
    expect(strengthOf(p, indexCheckIns(cs), T).history.map((x) => x.date)).toEqual(['2026-12-13', '2026-12-20']);
  });
});

describe('rekap tahun', () => {
  it('tahun yang ditawarkan berganti 15 Desember', () => {
    expect([recapYear('2026-12-14'), recapYear('2026-12-15'), recapYear('2027-01-05')]).toEqual([2025, 2026, 2026]);
  });
  it('hanya menghitung tahun itu, dan yang diarsipkan tidak menurunkan persentase', () => {
    const a = habit({ id: 'a', startDate: '2025-12-01' });
    const old = habit({ id: 'o', startDate: '2026-01-01', archived: true });
    const idx = indexCheckIns([...run('a', '2025-12-01', 40), ...run('o', '2026-02-01', 3)]);
    const r = yearRecap([a, old], idx, 2026, '2026-01-20');
    expect(r.completed).toBe(9); // 1–9 Januari
    expect(r.longest).toMatchObject({ best: 9, unit: 'days' });
    expect(r.activeDays).toBe(9);
    expect(r.rate).toBeCloseTo(9 / 19, 5); // tanggal 20 masih berjalan
    expect(r.months.slice(1).every((m) => m === null)).toBe(true);
    const y = yearRecap([a, old], idx, 2026, T);
    expect(y.top.map((t) => [t.habit.id, t.times])).toEqual([['a', 9], ['o', 3]]);
    expect(y.bestMonth).toBe(0);
  });
  it('tahun tanpa data tidak gagal', () => {
    expect(yearRecap([], new Map(), 2024, T)).toMatchObject({ completed: 0, rate: null, bestMonth: null, longest: null });
  });
});

describe('index cepat', () => {
  it('hasil perbaruan dengan id sama dengan memindai semua, dan kebiasaan lain dipakai ulang', () => {
    const src = Object.fromEntries([...run('a', '2026-12-01', 5), ...run('b', '2026-12-01', 5)].map((c) => [c.id, c]));
    const idx = indexCheckIns(Object.values(src));
    const next = { ...src, 'a:2026-12-09': ci('a', '2026-12-09'), 'a:2026-12-01': ci('a', '2026-12-01', 0, { deleted: true }), 'c:2026-12-01': ci('c', '2026-12-01') };
    const fast = reindex({ src, idx }, next, ['a:2026-12-09', 'a:2026-12-01', 'c:2026-12-01']);
    const slow = reindex({ src, idx }, next);
    const plain = (i: typeof fast) => Object.fromEntries([...i].map(([k, m]) => [k, Object.fromEntries(m)]));
    expect(plain(fast)).toEqual(plain(slow));
    expect(fast.get('b')).toBe(idx.get('b'));
    expect(idx.get('a')!.size).toBe(5); // index lama tidak ikut berubah
    const gone = { ...next, 'c:2026-12-01': ci('c', '2026-12-01', 0, { deleted: true }) };
    expect(reindex({ src: next, idx: fast }, gone, ['c:2026-12-01']).has('c')).toBe(false);
  });
  it('menghitung untuk tanggal lain tidak membuang hasil hari ini', () => {
    let n = 0;
    const f = perHabit((_h, _i, t) => (n++, t));
    const h = habit({ id: 'x' });
    const idx = indexCheckIns([ci('x', T)]);
    f(h, idx, T); f(h, idx, '2026-12-20'); f(h, idx, T); f(h, idx, '2026-12-20');
    expect(n).toBe(2);
    expect(habitStreak(h, idx, T).current).toBe(1);
  });
});

it('pemicu divalidasi', () => {
  expect(validateHabit(habit({ cue: 'menyeduh kopi' }))).toBeNull();
  expect(validateHabit(habit({ cue: 'x'.repeat(61) }))).toBe('cue');
});
