import { describe, expect, it } from 'vitest';
import { SKIP_VALUE, completionRate, dayDots, dayItems, habitStreak, identities, identityOf, indexCheckIns, isDoneOn, isMiniOn, missedOnce, validateCheckIn, validateHabit, votesOf } from '../src';
import { ci, habit } from './helpers';

const T = '2026-03-12'; // Kamis

describe('versi kecil', () => {
  const h = habit({ id: 'a', target: 10, mini: 'baca 1 halaman', startDate: '2026-03-09' });
  const idx = indexCheckIns([ci('a', '2026-03-09', 10), ci('a', '2026-03-10', 0, { mini: true }), ci('a', '2026-03-11', 3, { mini: true }), ci('a', T, 3)]);
  it('dihitung selesai dan menjaga streak; sebagian tanpa tanda tidak', () => {
    expect([isDoneOn(h, idx, '2026-03-10'), isDoneOn(h, idx, '2026-03-11'), isDoneOn(h, idx, T)]).toEqual([true, true, false]);
    expect(habitStreak(h, idx, T).current).toBe(3);
    expect(completionRate([h], idx, '2026-03-09', '2026-03-11')).toBe(1);
    expect(dayDots(h, idx, '2026-03-10', T, T).map((d) => d.state)).toEqual(['done', 'done', 'partial']);
    expect(dayItems([h], idx, '2026-03-10', T).items[0]).toMatchObject({ mini: true, done: true, value: 0 });
  });
  it('bukan versi kecil lagi setelah target penuh, saat dilewati, untuk yang dihindari, dan total mingguan', () => {
    const on = (p: Parameters<typeof habit>[0], v: number) => isMiniOn(habit({ id: 'x', ...p }), indexCheckIns([ci('x', T, v, { mini: true })]), T);
    expect([on({}, 1), on({}, SKIP_VALUE), on({ kind: 'avoid' }, 0), on({ frequency: { kind: 'weeklyTotal' }, target: 9 }, 2), on({}, 0)]).toEqual([false, false, false, false, true]);
  });
});

describe('baru terlewat satu kali', () => {
  const m = (days: [string, number][], p: Parameters<typeof habit>[0] = {}) =>
    missedOnce(habit({ id: 'a', startDate: '2026-03-01', ...p }), indexCheckIns(days.map(([d, v]) => ci('a', d, v))), T);
  it('hanya bila tepat satu jadwal terakhir terlewat', () => {
    expect(m([['2026-03-10', 1]])).toBe(true);
    expect(m([['2026-03-10', 1], ['2026-03-11', 1]])).toBe(false);
    expect(m([['2026-03-09', 1]])).toBe(false); // sudah dua kali
    expect(m([])).toBe(false);
  });
  it('tetap di atas setelah dicentang hari ini, dan melompati hari dilewati serta tidak terjadwal', () => {
    expect(m([['2026-03-10', 1], [T, 1]])).toBe(true);
    expect(m([['2026-03-09', 1], ['2026-03-11', SKIP_VALUE]])).toBe(true);
    expect(m([['2026-03-05', 1]], { frequency: { kind: 'weekdays', days: [1, 4] } })).toBe(true); // Kamis lalu selesai, Senin terlewat
    expect(m([['2026-03-10', 1]], { frequency: { kind: 'weekdays', days: [1, 2, 3] } })).toBe(false); // hari ini tidak terjadwal
    expect(m([['2026-03-10', 1], [T, SKIP_VALUE]])).toBe(false);
  });
  it('tidak untuk yang dihindari, berkuota, dan diarsipkan', () => {
    for (const p of [{ kind: 'avoid' as const }, { frequency: { kind: 'perWeek' as const, times: 3 } }, { archived: true }]) expect(m([['2026-03-10', 1]], p)).toBe(false);
  });
});

describe('identitas', () => {
  it('satu suara per hari selesai, digabung untuk identitas yang sama', () => {
    const a = habit({ id: 'a', identity: 'orang yang sehat', startDate: '2026-03-01' });
    const b = habit({ id: 'b', identity: 'Orang yang sehat ', kind: 'avoid', startDate: '2026-03-08' });
    const c = habit({ id: 'c', identity: 'pembaca', startDate: '2026-03-01' });
    const idx = indexCheckIns([ci('a', '2026-03-03'), ci('a', '2026-03-10', 0, { mini: true }), ci('a', T), ci('b', '2026-03-09', 2)]);
    expect(votesOf(a, idx, T)).toEqual({ total: 3, week: 2 });
    expect(votesOf(b, idx, T)).toEqual({ total: 3, week: 2 }); // 8, 10, 11 Maret; hari ini belum dihitung
    expect(identities([a, b, c, habit()], idx, T).map((x) => [x.text, x.total, x.week, x.habits.length])).toEqual([['orang yang sehat', 6, 4, 2], ['pembaca', 0, 0, 1]]);
    expect(identityOf(b, [a, b, c], idx, T)?.total).toBe(6);
    expect(identityOf(habit(), [a], idx, T)).toBeNull();
  });
});

it('validasi field baru', () => {
  expect(validateHabit(habit({ mini: 'baca 1 halaman', identity: 'orang yang rajin membaca' }))).toBeNull();
  expect(validateHabit(habit({ mini: 'x'.repeat(61) }))).toBe('mini');
  expect(validateHabit(habit({ identity: 'x'.repeat(61) }))).toBe('identity');
  expect(validateCheckIn(ci('a', T, 0, { mini: true }))).toBeNull();
  expect(validateCheckIn({ ...ci('a', T, 0), mini: 1 })).toBe('mini');
});
