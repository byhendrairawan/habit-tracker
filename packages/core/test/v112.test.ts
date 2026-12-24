import { describe, expect, it } from 'vitest';
import { type DayNote, type Task, addDays, indexCheckIns, isOverdue, makeBackup, moodByDay, moodLinks, moodStats, openTasks, parseBackup, tasksOn, validateDayNote, validateTask } from '../src';
import { ci, habit } from './helpers';

const T = '2026-03-12';
const task = (id: string, p: Partial<Task> = {}): Task => ({ id, text: id, date: T, createdAt: 1, updatedAt: 1, deleted: false, ...p });
const day = (id: string, p: Partial<DayNote> = {}): DayNote => ({ id, note: '', updatedAt: 1, deleted: false, ...p });
const ids = (l: Task[]) => l.map((t) => t.id);

describe('tugas', () => {
  const list = [
    task('lama', { date: '2026-03-09' }), task('kini'), task('jam', { time: '08:00' }), task('beres', { date: '2026-03-10', doneOn: T }),
    task('kemarin', { date: '2026-03-11', doneOn: '2026-03-11' }), task('besok', { date: '2026-03-13' }), task('hapus', { deleted: true }),
    task('awal', { date: '2026-03-13', doneOn: T }),
  ];
  it('yang belum selesai terbawa ke hari ini, yang selesai tinggal di harinya', () => {
    expect(ids(tasksOn(list, T, T))).toEqual(['jam', 'lama', 'beres', 'kini', 'awal']);
    expect(ids(tasksOn(list, '2026-03-11', T))).toEqual(['kemarin']);
    expect(ids(tasksOn(list, '2026-03-09', T))).toEqual(['lama']);
    expect(ids(tasksOn(list, '2026-03-13', T))).toEqual(['awal', 'besok']);
    expect(openTasks(list, T)).toHaveLength(3);
    expect([isOverdue(list[0]!, T), isOverdue(list[1]!, T), isOverdue(list[3]!, T)]).toEqual([true, false, false]);
  });
  it('urutan tidak berubah saat dicentang', () => {
    const a = [task('a', { createdAt: 1 }), task('b', { createdAt: 2 })];
    expect(ids(tasksOn([{ ...a[0]!, doneOn: T }, a[1]!], T, T))).toEqual(['a', 'b']);
  });
  it('validasi', () => {
    expect(validateTask(task('x', { time: '09:30', doneOn: T }))).toBeNull();
    expect(validateTask(task('x', { text: '  ' }))).toBe('text');
    expect(validateTask(task('x', { text: 'x'.repeat(121) }))).toBe('text');
    expect(validateTask(task('x', { date: '2026-02-30' }))).toBe('date');
    expect(validateTask(task('x', { time: '25:00' }))).toBe('time');
    expect(validateDayNote(day(T, { mood: 5, note: 'x'.repeat(1000) }))).toBeNull();
    expect(validateDayNote(day('2026-03'))).toBe('id');
    expect(validateDayNote(day(T, { mood: 6 }))).toBe('mood');
  });
});

describe('suasana hati', () => {
  const h = habit({ id: 'a', startDate: '2026-02-01' });
  const at = (n: number) => addDays(T, -n);
  it('catatan hari menang atas rata-rata catatan kebiasaan', () => {
    const idx = indexCheckIns([ci('a', at(1), 1, { mood: 2 }), ci('a', at(2), 1, { mood: 2 })]);
    const days = { [at(1)]: day(at(1), { mood: 5 }), [at(3)]: day(at(3), { mood: 4, deleted: true }) };
    expect([...moodByDay([h], idx, days, at(10), T)]).toEqual([[at(1), 5], [at(2), 2]]);
    expect(moodStats([h], idx, at(10), T, days).average).toBe(3.5);
  });
  it('membandingkan hari dilakukan dan tidak, tanpa hari ini dan tanpa hari yang dilewati', () => {
    const days: Record<string, DayNote> = { [T]: day(T, { mood: 1 }) };
    const cs = [ci('a', at(11), -1)];
    for (let n = 1; n <= 10; n++) {
      days[at(n)] = day(at(n), { mood: n % 2 ? 5 : 2 });
      if (n % 2) cs.push(ci('a', at(n), 1));
    }
    days[at(11)] = day(at(11), { mood: 1 });
    const idx = indexCheckIns(cs);
    const moods = moodByDay([h], idx, days, at(90), T);
    expect(moodLinks([h], idx, moods, T)).toMatchObject([{ done: 5, missed: 2, doneDays: 5, missedDays: 5 }]);
    moods.delete(at(1));
    expect(moodLinks([h], idx, moods, T)).toEqual([]); // kurang dari 5 hari di satu sisi
  });
});

describe('cadangan', () => {
  it('memuat tugas dan catatan hari; cadangan lama tidak menyebutnya sama sekali', () => {
    const file = JSON.parse(JSON.stringify(makeBackup({ habits: [], checkins: [], tasks: [task('a')], days: [day(T, { note: 'hai' })] })));
    file.tasks.push({ id: 'rusak' });
    const r = parseBackup(file);
    expect([r.data.tasks, r.data.days, r.skipped]).toEqual([[task('a')], [day(T, { note: 'hai' })], 1]);
    expect(parseBackup({ habits: [], checkins: [] }).data).not.toHaveProperty('tasks');
  });
});
