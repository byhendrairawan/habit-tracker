import { describe, expect, it } from 'vitest';
import { type CheckIn, type Habit, addDays, checkInId, diffDays, habitStreak, indexCheckIns, moodStats, periodQuota, plantOf, reindex, volumeStats, weekStart, weekday } from '../src/index';

const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h', name: 'H', icon: 'water', color: '#1e6b47', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null,
  startDate: '2026-11-02', archived: false, sortOrder: 0, createdAt: 1, updatedAt: 1, deleted: false, ...p,
});
const ci = (date: string, value: number, p: Partial<CheckIn> = {}): CheckIn => ({ id: checkInId('h', date), habitId: 'h', date, value, updatedAt: 1, deleted: false, ...p });

describe('aritmetika tanggal', () => {
  it('sama dengan Date untuk tahun kabisat, pergantian tahun, dan hari', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(diffDays('2027-01-01', '2024-01-01')).toBe(1096);
    for (let i = 0, k = '2026-01-01'; i < 800; i++, k = addDays(k, 1)) {
      const d = new Date(2026, 0, 1 + i);
      expect(weekday(k)).toBe(d.getDay());
      expect(Number(k.slice(8))).toBe(d.getDate());
    }
  });
});

describe('libur untuk kebiasaan berkuota', () => {
  const h = habit({ frequency: { kind: 'perWeek', times: 3 } });
  const week = (from: string, vals: number[]) => vals.flatMap((v, i) => (v ? [ci(addDays(from, i), v)] : []));
  it('kuota mengecil sesuai hari yang dilewati', () => {
    const idx = indexCheckIns(week('2026-11-09', [-1, -1, -1, -1, 0, 0, 0]));
    expect(periodQuota(h, idx, '2026-11-09')).toBe(1);
    expect(periodQuota(h, idx, '2026-11-02')).toBe(3);
  });
  it('minggu yang seluruhnya libur tidak memutus streak dan tidak melayukan tanaman', () => {
    const cs = [...week('2026-11-02', [1, 1, 1]), ...week('2026-11-09', [-1, -1, -1, -1, -1, -1, -1]), ...week('2026-11-16', [1, 1, 1])];
    const idx = indexCheckIns(cs);
    expect(habitStreak(h, idx, '2026-11-22').current).toBe(2);
    expect(habitStreak(h, idx, '2026-11-22').best).toBe(2);
    expect(plantOf(h, idx, '2026-11-22').wilted).toBe(false);
  });
});

describe('index bertahap', () => {
  it('hanya membuat ulang peta kebiasaan yang berubah, dan hasil streak ikut berubah', () => {
    const a = habit();
    const b = habit({ id: 'b' });
    const src: Record<string, CheckIn> = {};
    for (const [hid, d] of [['h', '2026-12-01'], ['b', '2026-12-01']] as const) src[`${hid}:${d}`] = { ...ci(d, 1), id: `${hid}:${d}`, habitId: hid };
    const idx = reindex(null, src);
    expect(habitStreak(a, idx, '2026-12-02').current).toBe(1);
    const next = { ...src, 'h:2026-12-02': ci('2026-12-02', 1) };
    const idx2 = reindex({ src, idx }, next);
    expect(idx2.get('b')).toBe(idx.get('b'));
    expect(idx2.get('h')).not.toBe(idx.get('h'));
    expect(habitStreak(a, idx2, '2026-12-02').current).toBe(2);
    expect(habitStreak(b, idx2, '2026-12-02').current).toBe(1);
    // dihapus (tombstone) dan hilang dari sumber
    const gone = { ...next, 'h:2026-12-02': ci('2026-12-02', 0, { deleted: true }) };
    expect(reindex({ src: next, idx: idx2 }, gone).get('h')!.has('2026-12-02')).toBe(false);
    expect(reindex({ src: next, idx: idx2 }, {}).size).toBe(0);
    expect(reindex({ src, idx }, { ...src })).toBe(idx);
  });
});

describe('statistik jumlah dan suasana hati', () => {
  it('menjumlah per minggu dan mengabaikan hari yang dilewati', () => {
    const idx = indexCheckIns([ci('2026-12-07', 5), ci('2026-12-08', 10), ci('2026-12-15', 3), ci('2026-12-16', -1)]);
    const v = volumeStats(habit({ target: 8 }), idx, '2026-12-16', 2);
    expect(v).toMatchObject({ total: 18, days: 3, average: 6, max: { date: '2026-12-08', value: 10 } });
    expect(v.weeks).toEqual([{ from: '2026-12-07', value: 15 }, { from: weekStart('2026-12-16'), value: 3 }]);
  });
  it('kaitan suasana hati baru dihitung bila ada minimal 3 hari', () => {
    const good = ['2026-12-01', '2026-12-02', '2026-12-03'].map((d) => ci(d, 1, { mood: 5 }));
    const m = moodStats([habit()], indexCheckIns([...good, ci('2026-12-04', 0, { mood: 1 })]), '2026-12-01', '2026-12-10');
    expect(m.goodRate).toBe(1);
    expect(m.lowRate).toBeNull();
    expect(m.average).toBe(4);
  });
});
