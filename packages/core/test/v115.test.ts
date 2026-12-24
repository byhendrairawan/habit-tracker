import { describe, expect, it } from 'vitest';
import { addDays, buildImport, indexCheckIns, insights, parseGenericCsv, planRestore, validateCheckIn, weekTrend } from '../src';
import type { CheckIn, Habit, ImportResult } from '../src';
import { habit } from './helpers';

const T = '2026-12-24';
const build = (r: ImportResult, existing: Habit[] = [], existingCheckins: Record<string, CheckIn> = {}) => {
  let n = 0;
  return buildImport(r, { existing, existingCheckins, uid: () => `baru${n++}`, now: 1000, todayKey: T, iconFor: () => 'check', colorFor: () => '#2f855a' });
};

it('pagi hari tidak dilaporkan turun hanya karena hari ini belum diisi', () => {
  const h = habit({ id: 'a', startDate: '2026-11-01' });
  const list: CheckIn[] = [];
  for (let i = 1; i <= 30; i++) {
    const date = addDays(T, -i);
    list.push({ id: `a:${date}`, habitId: 'a', date, value: 1, updatedAt: 1, deleted: false });
  }
  const idx = indexCheckIns(list);
  expect(weekTrend([h], idx, T)).toEqual({ now: 1, before: 1 });
  expect(insights([h], idx, T).some((i) => i.kind === 'trend')).toBe(false);
});

describe('impor CSV', () => {
  it('suasana hati pecahan dibulatkan supaya tetap bisa disinkron', () => {
    const r = build(parseGenericCsv('tanggal,kebiasaan,nilai,mood\n2026-12-01,Baca,1,3.5'));
    expect(r.checkins[0]!.mood).toBe(4);
    expect(validateCheckIn(r.checkins[0])).toBeNull();
  });
  it('target diambil dari baris terbaru, apa pun urutannya', () => {
    const csv = (rows: string[]) => parseGenericCsv(`tanggal,kebiasaan,nilai,target\n${rows.join('\n')}`).habits[0]!.target;
    expect(csv(['2026-11-01,Baca,5,5', '2026-12-01,Baca,10,10'])).toBe(10);
    expect(csv(['2026-12-01,Baca,10,10', '2026-11-01,Baca,5,5'])).toBe(10);
  });
  it('tahun salah ketik diabaikan', () => {
    const r = build(parseGenericCsv('tanggal,kebiasaan,nilai\n1026-12-01,Baca,1\n2026-12-02,Baca,1'));
    expect(r.habits[0]!.startDate).toBe('2026-12-02');
  });
  it('dua kebiasaan bernama sama di file tidak saling menimpa tanggal mulai', () => {
    const one = (key: string) => ({ key, name: 'Baca', target: 1, unit: 'kali', frequency: { kind: 'daily' as const }, kind: 'build' as const, archived: false });
    const r = build({ source: 'loop', habits: [one('x'), one('y')], entries: [{ key: 'x', date: '2026-01-01', value: 1 }, { key: 'y', date: '2026-06-01', value: 1 }] }, [habit({ id: 'a', name: 'Baca', startDate: '2026-12-01' })]);
    expect(r.habits.map((h) => h.startDate)).toEqual(['2026-01-01']);
  });
});

it('pemulihan menang walau data sekarang dibuat perangkat yang jamnya lebih maju', () => {
  const cur = { a: habit({ id: 'a', name: 'Baru', updatedAt: 9000 }), b: habit({ id: 'b', updatedAt: 9000 }) };
  const out = planRestore(cur, [habit({ id: 'a', name: 'Lama', updatedAt: 10 })], 1000);
  expect(out.every((h) => h.updatedAt > 9000)).toBe(true);
});
