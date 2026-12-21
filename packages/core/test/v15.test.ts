import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CATEGORIES, SKIP_VALUE, buildImport, categoryOf, makeBackup, parseBackup, parseCsv, parseDate, parseGenericCsv,
  parseLoopExport, planRestore, usedCategories, validateCategory, validateCheckIn, validateHabit, validatePrefs,
} from '../src';
import { ci, habit } from './helpers';

describe('validasi v1.5', () => {
  it('kategori, preferensi, health, base', () => {
    expect(validateCategory(DEFAULT_CATEGORIES[0])).toBeNull();
    expect(validateCategory({ ...DEFAULT_CATEGORIES[0], name: '' })).toBe('name');
    expect(validatePrefs({ id: 'prefs', updatedAt: 1, deleted: false, data: { theme: 'dark', sound: true } })).toBeNull();
    expect(validatePrefs({ id: 'prefs', updatedAt: 1, deleted: false, data: { x: { y: 1 } } })).toBe('data.value');
    expect(validatePrefs({ id: 'x', updatedAt: 1, deleted: false, data: {} })).toBe('id');
    expect(validateHabit(habit({ health: 'steps' }))).toBeNull();
    expect(validateHabit(habit({ health: 'nope' as never }))).toBe('health');
    expect(validateCheckIn(ci('h', '2026-01-02', 3, { base: 1 }))).toBeNull();
    expect(validateCheckIn(ci('h', '2026-01-02', 3, { base: -1 }))).toBe('base');
  });
});

describe('kategori', () => {
  it('cocok tanpa peduli huruf besar, kategori lama tetap tampil', () => {
    expect(categoryOf('kesehatan', DEFAULT_CATEGORIES)?.id).toBe('cat-kesehatan');
    const orphan = categoryOf('Hobi', DEFAULT_CATEGORIES)!;
    expect(orphan.id).toBe('orphan:hobi');
    expect(orphan.icon).toBe('tag');
    const used = usedCategories([habit({ category: 'Hobi' }), habit({ category: 'Belajar' }), habit({ category: 'belajar' })], DEFAULT_CATEGORIES);
    expect(used.map((c) => c.name)).toEqual(['Belajar', 'Hobi']);
  });
});

describe('cadangan & pemulihan', () => {
  it('parseBackup membuang record rusak dan field base', () => {
    const b = makeBackup({ habits: [habit({ id: 'a' })], checkins: [ci('a', '2026-01-02', 1, { base: 0 })], categories: DEFAULT_CATEGORIES });
    const { data, skipped } = parseBackup(JSON.parse(JSON.stringify({ ...b, habits: [...b.habits, { id: 1 }] })));
    expect(skipped).toBe(1);
    expect(data.habits).toHaveLength(1);
    expect('base' in data.checkins[0]!).toBe(false);
    expect(data.categories).toHaveLength(DEFAULT_CATEGORIES.length);
    expect(() => parseBackup({ foo: 1 })).toThrow();
  });
  it('planRestore: tulis ulang yang berbeda, hapus yang tidak ada, abaikan yang sama', () => {
    const a = habit({ id: 'a', name: 'A', updatedAt: 5 });
    const b = habit({ id: 'b', name: 'B', updatedAt: 5 });
    const cur = { a: { ...a, name: 'A2', updatedAt: 9 }, b, c: habit({ id: 'c', updatedAt: 7 }) };
    const out = planRestore(cur, [a, b], 100);
    const byId = Object.fromEntries(out.map((h) => [h.id, h]));
    expect(byId.a).toMatchObject({ name: 'A', updatedAt: 100 });
    expect(byId.b).toBeUndefined();
    expect(byId.c).toMatchObject({ deleted: true, updatedAt: 100 });
  });
});

describe('impor', () => {
  it('parseCsv: kutip, titik koma, BOM', () => {
    expect(parseCsv('\uFEFFa;b\n"x;y";"he said ""hi"""\n')).toEqual([['a', 'b'], ['x;y', 'he said "hi"']]);
    expect(parseDate('31/01/2026')).toBe('2026-01-31');
    expect(parseDate('2026-2-3')).toBe('2026-02-03');
    expect(parseDate('2026-02-30')).toBeNull();
  });
  it('CSV panjang (format ekspor aplikasi ini)', () => {
    const csv = 'tanggal,kebiasaan,kategori,jenis,nilai,target,satuan,status,suasana_hati,catatan\r\n'
      + '2026-01-01,Minum air,Kesehatan,dibangun,6,8,gelas,sebagian,4,segar\r\n'
      + '2026-01-02,Minum air,Kesehatan,dibangun,,8,gelas,dilewati,,\r\n'
      + '2026-01-02,Rokok,,dihindari,1,,kali,terjadi,,\r\n';
    const r = parseGenericCsv(csv);
    expect(r.habits.map((h) => [h.name, h.target, h.unit, h.kind, h.category])).toEqual([
      ['Minum air', 8, 'gelas', 'build', 'Kesehatan'], ['Rokok', 1, 'kali', 'avoid', undefined],
    ]);
    expect(r.entries[0]).toMatchObject({ value: 6, mood: 4, note: 'segar' });
    expect(r.entries[1]!.value).toBe('skip');
  });
  it('CSV lebar (tanggal + kolom kebiasaan)', () => {
    const r = parseGenericCsv('Date,Baca,Lari,\n2026-01-02,YES_MANUAL,NO,\n2026-01-01,x,SKIP,\n2026-01-03,,3,\n');
    expect(r.habits.map((h) => h.name)).toEqual(['Baca', 'Lari']);
    expect(r.entries).toEqual([
      { key: 'baca', date: '2026-01-02', value: 'done' },
      { key: 'baca', date: '2026-01-01', value: 'done' },
      { key: 'lari', date: '2026-01-01', value: 'skip' },
      { key: 'lari', date: '2026-01-03', value: 3 },
    ]);
    expect(() => parseGenericCsv('a,b\n1,2')).toThrow(/tanggal/);
  });
  it('ZIP Loop: Habits.csv + folder per kebiasaan, numerik ×1000', () => {
    const files = {
      'Habits.csv': 'Position,Name,Type,Question,Description,FrequencyNumerator,FrequencyDenominator,Color,Unit,Target Type,Target Value,Archived?,Category\n'
        + '001,Meditate,YES_NO,,,1,1,#FF8F00,,,,false,Mind\n'
        + '002,Push ups,NUMERICAL,,,3,7,#1E88E5,reps,AT_LEAST,20.0,false,\n'
        + '003,Floss,YES_NO,,,1,2,#000000,,,,true,\n',
      '001 Meditate/Checkmarks.csv': 'Date,Value,Notes\n2026-01-03,YES_MANUAL,tenang\n2026-01-02,YES_AUTO,\n2026-01-01,SKIP,\n',
      '002 Push ups/Checkmarks.csv': 'Date,Value,Notes\n2026-01-03,25000,\n2026-01-02,0,\n',
      'Checkmarks.csv': 'ignored',
    };
    const r = parseLoopExport(files);
    expect(r.habits.map((h) => [h.name, h.frequency, h.target, h.unit, h.archived, h.category])).toEqual([
      ['Meditate', { kind: 'daily' }, 1, 'kali', false, 'Mind'],
      ['Push ups', { kind: 'perWeek', times: 3 }, 20, 'reps', false, undefined],
      ['Floss', { kind: 'everyN', every: 2 }, 1, 'kali', true, undefined],
    ]);
    expect(r.entries).toEqual([
      { key: 'loop:001', date: '2026-01-03', value: 'done', note: 'tenang' },
      { key: 'loop:001', date: '2026-01-01', value: 'skip' },
      { key: 'loop:002', date: '2026-01-03', value: 25 },
    ]);
    expect(() => parseLoopExport({ 'x.csv': '' })).toThrow(/Habits\.csv/);
  });
  it('buildImport: pakai ulang nama sama, tidak menurunkan nilai, abaikan masa depan', () => {
    const ex = habit({ id: 'ex', name: 'Baca', target: 10 });
    let n = 0;
    const out = buildImport(
      { source: 'csv', habits: [{ key: 'baca', name: 'baca', target: 1, unit: 'kali', frequency: { kind: 'daily' }, kind: 'build', archived: false }, { key: 'lari', name: 'Lari', target: 1, unit: 'kali', frequency: { kind: 'daily' }, kind: 'build', archived: false }],
        entries: [{ key: 'baca', date: '2026-01-01', value: 'done' }, { key: 'baca', date: '2026-01-02', value: 3 }, { key: 'lari', date: '2026-01-02', value: 'skip' }, { key: 'lari', date: '2099-01-01', value: 1 }] },
      { existing: [ex], existingCheckins: { 'ex:2026-01-02': ci('ex', '2026-01-02', 7) }, uid: () => `n${++n}`, now: 50, todayKey: '2026-06-01', iconFor: () => 'check', colorFor: () => '#1e6b47' },
    );
    expect(out.matched).toBe(1);
    expect(out.habits).toHaveLength(1);
    expect(out.habits[0]).toMatchObject({ id: 'n1', name: 'Lari', startDate: '2026-01-02' });
    expect(out.checkins.map((c) => [c.id, c.value])).toEqual([['ex:2026-01-01', 10], ['n1:2026-01-02', SKIP_VALUE]]);
    expect(out.skipped).toBe(1);
  });
});
