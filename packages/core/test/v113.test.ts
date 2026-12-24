import { describe, expect, it } from 'vitest';
import { type Habit, type Task, aimOf, followUp, indexCheckIns, nextRepeat, undoneFollowUps, upcomingRepeats, validateHabit, validateTask } from '../src';

const task = (p: Partial<Task> = {}): Task => ({ id: 'a', text: 'Bayar', date: '2026-06-01', createdAt: 1, updatedAt: 1, deleted: false, ...p });
const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h', name: 'Lari', icon: 'run', color: '#1e6b47', frequency: { kind: 'daily' }, target: 5, unit: 'km', timeOfDay: 'morning', reminder: null,
  archived: false, sortOrder: 0, startDate: '2026-01-01', createdAt: 1, updatedAt: 1, deleted: false, ...p,
});

describe('tugas berulang', () => {
  it('menghitung giliran berikutnya tanpa bergeser', () => {
    const r = (every: 'day' | 'weekday' | 'week' | 'month' | 'year', from: string) => ({ every, from });
    expect(nextRepeat(r('day', '2026-06-01'), '2026-06-05')).toBe('2026-06-06');
    expect(nextRepeat(r('weekday', '2026-06-01'), '2026-06-05')).toBe('2026-06-08'); // Jumat ke Senin
    expect(nextRepeat(r('week', '2026-06-01'), '2026-06-01')).toBe('2026-06-08');
    expect(nextRepeat(r('week', '2026-06-01'), '2026-06-20')).toBe('2026-06-22');
    expect(nextRepeat(r('month', '2026-01-31'), '2026-01-31')).toBe('2026-02-28');
    expect(nextRepeat(r('month', '2026-01-31'), '2026-02-28')).toBe('2026-03-31');
    expect(nextRepeat(r('month', '2026-11-15'), '2026-12-20')).toBe('2027-01-15');
    expect(nextRepeat(r('year', '2024-02-29'), '2026-03-01')).toBe('2027-02-28');
    expect(nextRepeat(r('year', '2024-02-29'), '2027-02-28')).toBe('2028-02-29');
    expect(nextRepeat(r('week', '2026-06-10'), '2026-06-01')).toBe('2026-06-10');
  });
  it('membuat satu giliran dengan id yang sama di semua perangkat, langkahnya kosong lagi', () => {
    const t = task({ repeat: { every: 'week', from: '2026-06-01' }, time: '09:00', doneOn: '2026-06-03', steps: [{ text: 'Cek', done: true }] });
    const n = followUp([t], t)!;
    expect(n).toMatchObject({ id: 'a~2026-06-08', date: '2026-06-08', time: '09:00', steps: [{ text: 'Cek', done: false }] });
    expect(n).not.toHaveProperty('doneOn');
    const open = { ...n, createdAt: 2, updatedAt: 2 };
    expect(followUp([t, open], t)).toBeNull();
    expect(undoneFollowUps([t, open], t)).toEqual([open]);
    expect(followUp([task({ doneOn: '2026-06-01' })], task({ doneOn: '2026-06-01' }))).toBeNull();
  });
  it('terlambat berhari-hari tidak menumpuk, dan yang dikerjakan lebih awal tidak terulang', () => {
    const late = task({ repeat: { every: 'day', from: '2026-06-01' }, doneOn: '2026-06-10' });
    expect(followUp([late], late)!.date).toBe('2026-06-11');
    const early = task({ id: 'a~2026-06-08', date: '2026-06-05', doneOn: '2026-06-05', repeat: { every: 'week', from: '2026-06-01' } });
    expect(followUp([early], early)!.id).toBe('a~2026-06-15');
  });
  it('gilirannya terlihat di tanggal mendatang', () => {
    const t = task({ repeat: { every: 'month', from: '2026-06-01' } });
    expect(upcomingRepeats([t], '2026-08-01', '2026-06-01')).toHaveLength(1);
    expect(upcomingRepeats([t], '2026-08-02', '2026-06-01')).toHaveLength(0);
    expect(upcomingRepeats([t], '2026-06-01', '2026-06-01')).toHaveLength(0);
  });
  it('divalidasi', () => {
    expect(validateTask(task({ repeat: { every: 'week', from: '2026-06-01' }, steps: [{ text: 'x', done: false }] }))).toBeNull();
    expect(validateTask({ ...task(), repeat: { every: 'hour', from: '2026-06-01' } })).toBe('repeat');
    expect(validateTask({ ...task(), steps: [{ text: ' ', done: false }] })).toBe('steps');
    expect(validateTask({ ...task(), steps: Array(21).fill({ text: 'x', done: false }) })).toBe('steps');
  });
});

describe('sasaran total', () => {
  const c = (date: string, value: number) => ({ id: `h_${date}`, habitId: 'h', date, value, updatedAt: 1, deleted: false });
  it('menjumlah sejak dipasang, menghitung kebutuhan dan perkiraan', () => {
    const h = habit({ aim: { total: 100, from: '2026-06-01', by: '2026-06-30' } });
    const p = aimOf(h, indexCheckIns([c('2026-05-31', 50), c('2026-06-01', 10), c('2026-06-02', 10), c('2026-06-03', -1)]), '2026-06-10')!;
    expect(p).toMatchObject({ sum: 20, left: 80, ratio: 0.2, reached: false, over: false, pace: 2, eta: '2026-07-20' });
    expect(p.need).toBeCloseTo(80 / 21);
  });
  it('tercapai, lewat tenggat, dan tanpa sasaran', () => {
    const h = habit({ aim: { total: 10, from: '2026-06-01', by: '2026-06-05' } });
    expect(aimOf(h, indexCheckIns([c('2026-06-02', 10)]), '2026-06-10')).toMatchObject({ reached: true, need: null, eta: null });
    expect(aimOf(h, indexCheckIns([c('2026-06-07', 10)]), '2026-06-10')).toMatchObject({ sum: 0, over: true, need: null });
    expect(aimOf(habit(), indexCheckIns([]), '2026-06-10')).toBeNull();
  });
  it('divalidasi bersama jumlah sekali ketuk', () => {
    expect(validateHabit(habit({ step: 0.5, aim: { total: 1000, from: '2026-01-01' } }))).toBeNull();
    expect(validateHabit(habit({ step: 0 }))).toBe('step');
    expect(validateHabit(habit({ aim: { total: 5, from: '2026-02-01', by: '2026-01-01' } }))).toBe('aim');
  });
});
