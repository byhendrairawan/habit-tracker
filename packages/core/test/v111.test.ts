import { describe, expect, it } from 'vitest';
import {
  type Habit, addDays, applyLevel, buildImport, habitOn, habitStreak, indexCheckIns, isDoneOn, makeBackup, monthFacts, nudge, parseBackup, parseGenericCsv, pastAfter,
  periodQuota, planRestore, reviewMonth, strengthOf, suggestLevel, targetOn, validateCheckIn, validateHabit, validateReview, validateScore,
} from '../src';
import { ci, habit } from './helpers';

const T = '2026-03-12'; // Kamis
const days = (id: string, from: string, to: string, value: number | ((i: number) => number)) => {
  const out = [];
  for (let k = from, i = 0; k <= to; k = addDays(k, 1), i++) out.push(ci(id, k, typeof value === 'number' ? value : value(i)));
  return out;
};
/** Ubah kebiasaan seperti actions.updateHabit. */
const change = (h: Habit, patch: Partial<Habit>, today = T, keep?: string): Habit => {
  const b = { ...h, ...patch };
  return { ...b, past: pastAfter(h, b, today, keep) };
};

describe('riwayat target', () => {
  const h = habit({ id: 'a', target: 10, unit: 'menit', startDate: '2026-03-01' });
  const idx = indexCheckIns(days('a', '2026-03-01', '2026-03-11', 10));
  it('menaikkan target tidak menghapus streak dan kekuatan', () => {
    const up = change(h, { target: 12 });
    expect(up.past).toEqual([{ until: '2026-03-11', target: 10 }]);
    expect([targetOn(up, '2026-03-11'), targetOn(up, T)]).toEqual([10, 12]);
    expect(habitStreak(up, idx, T).current).toBe(11);
    expect(strengthOf(up, idx, T).score).toBe(strengthOf(h, idx, T).score);
    expect(isDoneOn(up, indexCheckIns([ci('a', T, 10)]), T)).toBe(false);
    expect(validateHabit(up)).toBeNull();
  });
  it('dua kali ganti sehari hanya mencatat target kemarin, dan kembali ke semula menghapusnya', () => {
    const up = change(change(h, { target: 12 }), { target: 15 });
    expect(up.past).toEqual([{ until: '2026-03-11', target: 10 }]);
    expect(change(up, { target: 10 }).past).toBeUndefined();
    expect(change(h, { target: 12 }, '2026-03-01').past).toBeUndefined(); // hari pertama: belum ada hari lama
    expect(change(h, { name: 'x' }).past).toBeUndefined();
  });
  it('jumlah kali per minggu dan total mingguan berganti di batas minggu', () => {
    const w = habit({ id: 'w', frequency: { kind: 'perWeek', times: 3 }, startDate: '2026-02-02' });
    const w4 = change(w, { frequency: { kind: 'perWeek', times: 4 } });
    expect([periodQuota(w4, new Map(), '2026-03-02'), periodQuota(w4, new Map(), '2026-03-09')]).toEqual([3, 4]);
    expect(habitOn(w4, '2026-03-04').frequency).toEqual({ kind: 'perWeek', times: 3 });
    const later = change(w, { frequency: { kind: 'perWeek', times: 4 } }, T, '2026-03-15');
    expect([periodQuota(later, new Map(), '2026-03-09'), periodQuota(later, new Map(), '2026-03-16')]).toEqual([3, 4]);
    const s = change(habit({ id: 's', target: 150, frequency: { kind: 'weeklyTotal' }, startDate: '2026-02-02' }), { target: 200 });
    expect([periodQuota(s, new Map(), '2026-03-02'), periodQuota(s, new Map(), '2026-03-09')]).toEqual([150, 200]);
  });
  it('dibuang saat artinya berubah: total mingguan atau dihindari', () => {
    const up = change(h, { target: 12 });
    expect(change(up, { frequency: { kind: 'weeklyTotal' } }).past).toBeUndefined();
    expect(change(up, { kind: 'avoid', target: 1 }).past).toBeUndefined();
  });
  it('validasi menolak bentuk yang salah', () => {
    expect(validateHabit({ ...h, past: [{ until: 'x', target: 1 }] })).toBe('past');
    expect(validateHabit({ ...h, past: [{ until: T, target: 0 }] })).toBe('past');
    expect(validateHabit({ ...h, past: [null] })).toBe('past');
    expect(validateHabit({ ...h, tunedAt: 'kemarin' })).toBe('tunedAt');
    expect(validateHabit({ ...h, place: 'x'.repeat(61) })).toBe('place');
    expect(validateHabit({ ...h, pair: 'mendengar podcast', place: 'teras' })).toBeNull();
  });
});

describe('saran naik atau turun', () => {
  const h = habit({ id: 'a', target: 10, unit: 'menit', startDate: '2026-01-01' });
  const s = (list: ReturnType<typeof ci>[], p: Partial<Habit> = {}) => suggestLevel(habit({ ...h, ...p }), indexCheckIns(list), T);
  const all = days('a', '2026-02-01', '2026-03-11', 10);
  it('naik bila hampir selalu tercapai, turun bila sering gagal, selain itu diam', () => {
    expect(s(all)).toEqual({ dir: 'up', field: 'target', from: 10, to: 11, done: 28, due: 28, unit: 'days' });
    expect(s(days('a', '2026-02-01', '2026-03-11', (i) => (i % 3 ? 4 : 10)))).toMatchObject({ dir: 'down', from: 10, to: 8 });
    expect(s(days('a', '2026-02-01', '2026-03-11', (i) => (i % 4 ? 10 : 0)))).toBeNull();
    expect(s([])).toBeNull(); // sudah ditinggalkan, bukan soal besarnya target
  });
  it('tidak untuk target satu, yang dihindari, tantangan, jeda, baru dijawab, atau baru diganti', () => {
    const no: Partial<Habit>[] = [{ target: 1 }, { kind: 'avoid' }, { goalDays: 30 }, { pausedUntil: '2026-03-20' }, { tunedAt: '2026-03-01' }, { past: [{ until: '2026-03-01', target: 8 }] }, { archived: true }, { startDate: '2026-03-06' }];
    for (const p of no) expect(s(all, p)).toBeNull();
    expect(s(all, { tunedAt: '2026-02-01' })).not.toBeNull();
  });
  it('kebiasaan mingguan: jumlah kali atau total, dari minggu yang sudah selesai', () => {
    const w = { frequency: { kind: 'perWeek' as const, times: 3 }, target: 1 };
    const three = ['2026-02-09', '2026-02-16', '2026-02-23', '2026-03-02'].flatMap((m) => days('a', m, addDays(m, 2), 1));
    const r = s(three, w)!;
    expect(r).toMatchObject({ dir: 'up', field: 'times', from: 3, to: 4, done: 4, due: 4 });
    expect(applyLevel(habit({ ...h, ...w }), r)).toEqual({ frequency: { kind: 'perWeek', times: 4 } });
    expect(s(days('a', '2026-02-09', '2026-03-08', 1), { ...w, frequency: { kind: 'perWeek', times: 7 } })).toBeNull();
    expect(s(['2026-02-09', '2026-02-16'].map((d) => ci('a', d, 1)), w)).toMatchObject({ dir: 'down', to: 2 });
    expect(s(['2026-02-09', '2026-02-16'].map((d) => ci('a', d, 1)), { ...w, frequency: { kind: 'perWeek', times: 1 } })).toBeNull();
    expect(s(days('a', '2026-02-09', '2026-03-08', 30), { frequency: { kind: 'weeklyTotal' }, target: 150 })).toMatchObject({ field: 'target', from: 150, to: 170 });
  });
  it('langkahnya kecil dan angkanya enak dibaca', () => {
    expect([2, 8, 15, 30, 100, 8000, 1.5].map((n) => nudge(n, 'up'))).toEqual([3, 9, 17, 35, 110, 9000, 1.7]);
    expect([2, 5, 10, 30, 8000].map((n) => nudge(n, 'down'))).toEqual([1, 4, 8, 20, 6000]);
  });
});

describe('tinjauan bulanan dan kartu skor', () => {
  it('ditawarkan di akhir bulan dan minggu pertama bulan berikutnya', () => {
    expect(['2026-12-28', '2026-12-29', '2026-12-31', '2027-01-07', '2027-01-08', '2026-02-26'].map(reviewMonth)).toEqual([null, '2026-12', '2026-12', '2026-12', null, '2026-02']);
  });
  it('angka bulan: yang lancar dan yang sering terlewat', () => {
    const a = habit({ id: 'a', name: 'A' });
    const b = habit({ id: 'b', name: 'B' });
    const f = monthFacts([a, b], indexCheckIns(days('a', '2026-02-01', '2026-02-28', 1)), '2026-02', T);
    expect(f.rate).toBeCloseTo(0.5);
    expect([f.best.map((x) => x.habit.id), f.hardest.map((x) => x.habit.id)]).toEqual([['a'], ['b']]);
    expect(monthFacts([a], new Map(), '2026-03', '2026-03-01').rate).toBeNull(); // hari pertama bulan ini
  });
  it('validasi', () => {
    const r = { id: '2026-03', good: '', hard: '', change: 'x', updatedAt: 1, deleted: false };
    expect([validateReview(r), validateReview({ ...r, id: '2026-13' }), validateReview({ ...r, id: '2026-3' }), validateReview({ ...r, good: 'x'.repeat(501) })]).toEqual([null, 'id', 'id', 'good']);
    const s = { id: 's', text: 'Kopi', rating: 'good', sortOrder: 0, updatedAt: 1, deleted: false };
    expect([validateScore(s), validateScore({ ...s, rating: 'ok' }), validateScore({ ...s, text: ' ' })]).toEqual([null, 'rating', 'text']);
  });
  it('ikut cadangan; cadangan lama tidak menyebutnya sama sekali', () => {
    const r = { id: '2026-03', good: 'a', hard: '', change: '', updatedAt: 1, deleted: false };
    const s = { id: 's', text: 'Kopi', rating: 'good' as const, sortOrder: 0, updatedAt: 1, deleted: false };
    const p = parseBackup(JSON.parse(JSON.stringify(makeBackup({ habits: [], checkins: [], reviews: [r], scores: [s, { ...s, id: '' }] }))));
    expect(p.data).toMatchObject({ reviews: [r], scores: [s] });
    expect(p.skipped).toBe(1);
    expect(parseBackup({ habits: [] }).data.reviews).toBeUndefined();
  });
});

describe('perbaikan bug', () => {
  it('pulihkan melihat perubahan jadwal dan mengabaikan urutan kunci', () => {
    const old = habit({ id: 'a', frequency: { kind: 'weekdays', days: [1, 3] } });
    const now = { ...old, frequency: { kind: 'weekdays' as const, days: [1, 3, 5] }, updatedAt: 9 };
    expect(planRestore({ a: now }, [old], 10)).toMatchObject([{ frequency: { days: [1, 3] }, updatedAt: 10 }]);
    const same = { ...Object.fromEntries(Object.entries(old).reverse()), cue: undefined, updatedAt: 9 } as unknown as Habit;
    expect(planRestore({ a: same }, [old], 10)).toEqual([]);
  });
  const run = (csv: string, existing: Habit[] = [], checkins = {}) =>
    buildImport(parseGenericCsv(csv), { existing, existingCheckins: checkins, uid: () => 'baru', now: 5, todayKey: T, iconFor: () => 'check', colorFor: () => '#1e6b47' });
  it('impor CSV: versi kecil, petik pelindung, dan angka terlalu besar', () => {
    const r = run(`tanggal,kebiasaan,nilai,target,satuan,status,catatan\n2026-03-01,'-5 menit HP,0,10,menit,versi kecil,'=halo\n2026-03-02,'-5 menit HP,9999999,900000,menit,sebagian,`);
    expect(r.habits[0]).toMatchObject({ name: '-5 menit HP', target: 100_000 });
    expect(r.checkins).toMatchObject([{ value: 0, mini: true, deleted: false, note: '=halo' }, { value: 1_000_000 }]);
    expect(r.checkins.map(validateCheckIn)).toEqual([null, null]);
    expect(validateHabit(run('tanggal,kebiasaan,nilai,target\n2026-03-01,X,1,900000').habits[0])).toBeNull();
  });
  it('impor ke kebiasaan yang sudah ada memajukan tanggal mulainya', () => {
    const csv = 'tanggal,kebiasaan,nilai\n2026-02-20,Baca,1';
    const ex = habit({ id: 'a', name: 'Baca', startDate: '2026-03-01' });
    const r = run(csv, [ex]);
    expect([r.created, r.matched, r.habits[0]!.startDate]).toEqual([0, 1, '2026-02-20']);
    const every = run(csv, [{ ...ex, frequency: { kind: 'everyN', every: 4 } }]).habits[0]!;
    expect(every.startDate).toBe('2026-02-17'); // kelipatan 4 hari, jadwal ke depan tetap
    expect(run(csv, [{ ...ex, goalDays: 30 }]).habits).toEqual([]);
  });
});
