import { describe, expect, it } from 'vitest';
import {
  addDays, badges, challengeOf, completionRate, dayItems, dayScore, habitStreak, indexCheckIns, isDueOn, isScheduled,
  monthEnd, monthStart, remindersOf, totalCheckIns, validateCheckIn, validateHabit,
} from '../src';
import { ci, habit } from './helpers';

const T = '2026-12-19'; // Sabtu

describe('tanggal bulan', () => {
  it('awal dan akhir bulan', () => {
    expect(monthStart('2026-02-17')).toBe('2026-02-01');
    expect(monthEnd('2026-02-17')).toBe('2026-02-28');
    expect(monthEnd('2028-02-03')).toBe('2028-02-29');
    expect(monthEnd('2026-12-31')).toBe('2026-12-31');
  });
});

describe('setiap N hari', () => {
  it('terjadwal tiap N hari sejak tanggal mulai', () => {
    const h = habit({ frequency: { kind: 'everyN', every: 3 }, startDate: '2026-12-01' });
    expect(isScheduled(h, '2026-12-01')).toBe(true);
    expect(isScheduled(h, '2026-12-02')).toBe(false);
    expect(isScheduled(h, '2026-12-04')).toBe(true);
    expect(isScheduled(h, '2026-11-28')).toBe(false);
  });
  it('streak dihitung per jadwal', () => {
    const h = habit({ id: 'e', frequency: { kind: 'everyN', every: 2 }, startDate: '2026-12-11' });
    const idx = indexCheckIns(['2026-12-13', '2026-12-15', '2026-12-17', '2026-12-19'].map((d) => ci('e', d)));
    expect(habitStreak(h, idx, T)).toMatchObject({ current: 4, unit: 'days' });
  });
});

describe('N kali per bulan', () => {
  it('kuota bulan dan streak bulanan', () => {
    const h = habit({ id: 'm', frequency: { kind: 'perMonth', times: 2 }, startDate: '2026-10-01' });
    const idx = indexCheckIns(['2026-10-03', '2026-10-20', '2026-11-02', '2026-11-30', '2026-12-05', '2026-12-06'].map((d) => ci('m', d)));
    expect(habitStreak(h, idx, T)).toMatchObject({ current: 3, best: 3, unit: 'months' });
    // kuota Desember sudah tercapai sebelum tanggal 19 -> tidak tampil
    expect(isDueOn(h, idx, T)).toBe(false);
    expect(isDueOn(h, idx, '2026-12-06')).toBe(true);
    expect(completionRate([h], idx, '2026-11-01', '2026-11-30')).toBe(1);
  });
});

describe('total mingguan', () => {
  const h = habit({ id: 'w', frequency: { kind: 'weeklyTotal' }, target: 150, unit: 'menit', startDate: '2026-11-01' });
  it('hari dengan aktivitas dihitung, minggu tercapai bila total >= target', () => {
    const idx = indexCheckIns([ci('w', '2026-12-14', 60), ci('w', '2026-12-16', 50), ci('w', '2026-12-18', 40)]);
    expect(dayScore([h], idx, '2026-12-16')).toEqual({ date: '2026-12-16', due: 1, done: 1 });
    expect(dayScore([h], idx, '2026-12-15')).toEqual({ date: '2026-12-15', due: 0, done: 0 });
    expect(isDueOn(h, idx, T)).toBe(false);
    expect(isDueOn(h, idx, '2026-12-17')).toBe(true);
    expect(habitStreak(h, idx, T)).toMatchObject({ current: 1, unit: 'weeks' });
    expect(completionRate([h], idx, '2026-12-14', '2026-12-20')).toBeCloseTo(1);
  });
  it('separuh target = separuh penyelesaian', () => {
    const idx = indexCheckIns([ci('w', '2026-12-14', 75)]);
    expect(completionRate([h], idx, '2026-12-14', '2026-12-20')).toBeCloseTo(0.5);
  });
});

describe('kebiasaan dihindari', () => {
  const h = habit({ id: 'x', kind: 'avoid', startDate: '2026-12-10' });
  it('hari tanpa kejadian = bersih; kejadian memutus streak', () => {
    const idx = indexCheckIns([ci('x', '2026-12-14', 1)]);
    expect(habitStreak(h, idx, T).current).toBe(5);
    expect(habitStreak(h, idx, T).best).toBe(5);
    // Hari ini belum dihitung (baru lulus setelah harinya lewat), kemarin dihitung bersih.
    expect(dayItems([h], idx, T, T)).toMatchObject({ done: 0, total: 0 });
    expect(dayItems([h], idx, T, '2026-12-20')).toMatchObject({ done: 1, total: 1 });
    expect(dayScore([h], idx, T, T)).toEqual({ date: T, due: 0, done: 0 });
    expect(dayScore([h], idx, '2026-12-14', T)).toEqual({ date: '2026-12-14', due: 1, done: 0 });
  });
  it('tidak dihitung sebagai check-in', () => {
    const idx = indexCheckIns([ci('x', '2026-12-14', 1)]);
    expect(totalCheckIns([h], idx)).toBe(0);
  });
});

describe('tantangan', () => {
  it('progres dan status', () => {
    const h = habit({ id: 'c', goalDays: 5, startDate: '2026-12-15' });
    const idx = indexCheckIns(['2026-12-15', '2026-12-16', '2026-12-17'].map((d) => ci('c', d)));
    expect(challengeOf(h, idx, '2026-12-17')).toMatchObject({ goal: 5, done: 3, day: 3, status: 'active', end: '2026-12-19' });
    expect(challengeOf(h, idx, '2026-12-20')).toMatchObject({ status: 'over' });
    const all = indexCheckIns(Array.from({ length: 5 }, (_, i) => ci('c', addDays('2026-12-15', i))));
    expect(challengeOf(h, all, T)).toMatchObject({ status: 'won', done: 5 });
    expect(badges([h], all, T).find((b) => b.id === 'challenge')?.earned).toBe(true);
  });
  it('tidak untuk habit berkuota', () => {
    expect(challengeOf(habit({ goalDays: 10, frequency: { kind: 'perWeek', times: 3 } }), indexCheckIns([]), T)).toBeNull();
  });
});

describe('lencana', () => {
  it('langkah pertama dan streak 7', () => {
    const h = habit({ id: 'b', startDate: '2026-12-01' });
    const idx = indexCheckIns(Array.from({ length: 8 }, (_, i) => ci('b', addDays('2026-12-10', i))));
    const list = badges([h], idx, T);
    expect(list.find((b) => b.id === 'first')?.earned).toBe(true);
    expect(list.find((b) => b.id === 'streak7')?.earned).toBe(true);
    expect(list.find((b) => b.id === 'streak30')).toMatchObject({ earned: false });
    expect(list.find((b) => b.id === 'streak30')!.progress).toBeCloseTo(8 / 30);
  });
});

describe('validasi field baru', () => {
  it('menerima field opsional yang benar', () => {
    expect(validateHabit(habit({ kind: 'avoid', category: 'Kesehatan', goalDays: 30, reminders: ['06:00', '20:00'], frequency: { kind: 'everyN', every: 3 } }))).toBeNull();
    expect(validateHabit(habit({ frequency: { kind: 'perMonth', times: 4 } }))).toBeNull();
    expect(validateHabit(habit({ frequency: { kind: 'weeklyTotal' } }))).toBeNull();
    expect(validateCheckIn(ci('a', T, 1, { note: 'Pagi yang segar', mood: 4 }))).toBeNull();
  });
  it('menolak nilai yang salah', () => {
    expect(validateHabit(habit({ kind: 'x' as never }))).toBe('kind');
    expect(validateHabit(habit({ reminders: ['25:00'] }))).toBe('reminders');
    expect(validateHabit(habit({ goalDays: 0 }))).toBe('goalDays');
    expect(validateHabit(habit({ frequency: { kind: 'everyN', every: 1 } }))).toBe('frequency.every');
    expect(validateCheckIn(ci('a', T, 1, { mood: 6 }))).toBe('mood');
    expect(validateCheckIn(ci('a', T, 1, { note: 'x'.repeat(281) }))).toBe('note');
  });
  it('remindersOf membaca format lama dan baru', () => {
    expect(remindersOf(habit({ reminder: '07:00' }))).toEqual(['07:00']);
    expect(remindersOf(habit({ reminder: '07:00', reminders: ['07:00', '19:00'] }))).toEqual(['07:00', '19:00']);
    expect(remindersOf(habit())).toEqual([]);
  });
});
