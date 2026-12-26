import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PRAYERS, SALAT_STEPS, buildShare, buildSteps, dayOf, fastDebt, fitTicks, habitStreak, indexCheckIns, isScheduled, khatamPages, makeBackup, mergeTicks, metricStats, nextRamadan, parseBackup,
  parseRamadan, pointsByMetric, prayerTimes, ramadanDay, setDayStart, suggestTime, ticksOf, today, validateCheckIn, validateHabit, validateMetric, validatePoint,
} from '../src';
import { ci, habit } from './helpers';

afterEach(() => { setDayStart(0); vi.useRealTimers(); });

describe('jam pergantian hari', () => {
  it('lewat tengah malam masih hari sebelumnya sampai jamnya tiba', () => {
    setDayStart(3);
    expect(dayOf(new Date(2026, 11, 27, 0, 30))).toBe('2026-12-26');
    expect(dayOf(new Date(2026, 11, 27, 2, 59))).toBe('2026-12-26');
    expect(dayOf(new Date(2026, 11, 27, 3, 0))).toBe('2026-12-27');
    expect(dayOf(new Date(2027, 0, 1, 1, 0))).toBe('2026-12-31');
    vi.useFakeTimers({ now: new Date(2026, 11, 27, 0, 30) });
    expect(today()).toBe('2026-12-26');
    setDayStart(99);
    expect(today()).toBe('2026-12-27');
  });
});

describe('langkah', () => {
  const h = habit({ target: 5, steps: SALAT_STEPS });
  it('catatan lama tanpa langkah dibaca berurutan', () => {
    expect(ticksOf(h, ci('x', '2026-12-26', 2))).toBe(0b11);
    expect(ticksOf(h, ci('x', '2026-12-26', 2, { ticks: 0b10001 }))).toBe(0b10001);
    expect(ticksOf(h, ci('x', '2026-12-26', 3, { ticks: 0b10001 }))).toBe(0b10011);
    expect(ticksOf(h, ci('x', '2026-12-26', -1, { ticks: 0b1 }))).toBe(0);
  });
  it('mengubah nilai menyesuaikan langkahnya', () => {
    expect(fitTicks(h, 0b10000, 5)).toBe(0b11111);
    expect(fitTicks(h, 0b10001, 1)).toBe(0b1);
    expect(fitTicks(h, 0b111, 0)).toBe(0);
  });
  it('langkah yang dihapus tidak mengubah hitungan hari lama', () => {
    const now = habit({ target: 2, steps: SALAT_STEPS.slice(0, 2) });
    expect(ticksOf(now, ci('x', '2026-12-01', 3, { ticks: 0b10011 }))).toBe(0b11);
    expect(ticksOf(now, ci('x', '2026-12-01', 2, { ticks: 0b10001 }))).toBe(0b1);
  });
  it('nomor langkah tetap saat urutan diganti dan tidak dipakai ulang', () => {
    expect(buildSteps([{ text: ' a ' }, { text: '' }, { text: 'b' }])).toEqual([{ k: 0, text: 'a' }, { k: 1, text: 'b' }]);
    expect(buildSteps([{ k: 4, text: 'b' }, { text: 'c' }])).toEqual([{ k: 4, text: 'b' }, { k: 5, text: 'c' }]);
    const full = buildSteps([{ k: 29, text: 'x' }, { text: 'y' }, { text: 'z' }]).map((s) => s.k);
    expect(new Set(full).size).toBe(3);
    expect(Math.max(...full)).toBeLessThanOrEqual(29);
  });
  it('gabungan dua perangkat', () => {
    expect(mergeTicks(0b11, 0b101, 0b1)).toBe(0b111);
    expect(mergeTicks(0b10, 0b111, 0b11)).toBe(0b110);
  });
  it('validasi', () => {
    expect(validateHabit(h)).toBeNull();
    expect(validateHabit({ ...h, steps: [] })).toBe('steps');
    expect(validateHabit({ ...h, steps: [{ k: 1, text: 'a' }, { k: 1, text: 'b' }] })).toBe('steps');
    expect(validateHabit({ ...h, steps: [null] })).toBe('steps');
    expect(validateHabit({ ...h, role: 'lain' })).toBe('role');
    expect(validateCheckIn(ci('x', '2026-12-26', 1, { ticks: -1 }))).toBe('ticks');
    expect(validateCheckIn(ci('x', '2026-12-26', 1, { photo: '../a' }))).toBe('photo');
  });
});

describe('jadwal salat', () => {
  const place = { lat: -6.182, lng: 106.829, method: 'kemenag' as const };
  const show = (d: string, p: Parameters<typeof prayerTimes>[1] = place, tz = 7) => {
    const t = prayerTimes(d, p)!;
    return [t.imsak, ...PRAYERS.map((k) => t[k])].map((x) => new Date(x + tz * 3_600_000).toISOString().slice(11, 16));
  };
  // Jadwal Bimas Islam (Kemenag) untuk Kota Jakarta.
  it.each([
    ['2026-12-01', ['03:56', '04:06', '11:45', '15:10', '17:58', '19:13']],
    ['2026-12-26', ['04:06', '04:16', '11:57', '15:23', '18:11', '19:26']],
    ['2026-07-01', ['04:32', '04:42', '12:00', '15:21', '17:53', '19:07']],
    ['2026-07-15', ['04:35', '04:45', '12:02', '15:23', '17:56', '19:09']],
  ])('sama dengan jadwal resmi %s', (d, want) => expect(show(d)).toEqual(want));
  it('Muhammadiyah: Subuh lebih lambat, sisanya sama; koreksi menit ditambahkan', () => {
    const [, s, ...rest] = show('2026-12-26', { ...place, method: 'muhammadiyah' });
    expect(s! > '04:22' && s! < '04:28').toBe(true);
    expect(rest).toEqual(show('2026-12-26').slice(2));
    expect(show('2026-12-26', { ...place, adjust: [0, 0, 0, 2, 0] })[4]).toBe('18:13');
  });
  it('tetap ada di lintang tinggi, dan null saat matahari tidak terbenam', () => {
    const t = prayerTimes('2026-06-21', { lat: 52.5, lng: 13.4, method: 'mwl' })!;
    expect(t.subuh).toBeLessThan(t.terbit);
    expect(t.isya).toBeGreaterThan(t.magrib);
    expect(prayerTimes('2026-06-21', { lat: 78, lng: 15, method: 'mwl' })).toBeNull();
  });
});

describe('saran jam pengingat', () => {
  const at = (d: string, h: number, m: number) => { const [y, mo, dd] = d.split('-').map(Number); return new Date(y!, mo! - 1, dd!, h, m).getTime(); };
  const days = Array.from({ length: 12 }, (_, i) => `2026-12-${String(10 + i).padStart(2, '0')}`);
  const run = (h: ReturnType<typeof habit>, hour: number, min = 30) =>
    suggestTime(h, indexCheckIns(days.map((d, i) => ci(h.id, d, 1, { updatedAt: at(d, hour, min + (i % 3)) }))), '2026-12-26');
  it('menyarankan jam yang biasanya dipakai', () => {
    expect(run(habit({ reminder: '06:00' }), 19)).toEqual({ from: '06:00', to: '19:30', near: 12, days: 12 });
  });
  it('diam bila sudah dekat, baru dijawab, tanpa pengingat, atau dua pengingat', () => {
    expect(run(habit({ reminder: '19:15' }), 19)).toBeNull();
    expect(run(habit({ reminder: '06:00', timeAskedAt: '2026-12-20' }), 19)).toBeNull();
    expect(run(habit(), 19)).toBeNull();
    expect(run(habit({ reminder: '06:00', reminders: ['06:00', '12:00'] }), 19)).toBeNull();
  });
  it('mengabaikan hari yang diisi belakangan dan jam yang acak', () => {
    const h = habit({ reminder: '06:00' });
    expect(suggestTime(h, indexCheckIns(days.map((d) => ci(h.id, d, 1, { updatedAt: at('2026-12-25', 19, 30) }))), '2026-12-26')).toBeNull();
    const h2 = habit({ reminder: '06:00' });
    expect(suggestTime(h2, indexCheckIns(days.map((d, i) => ci(h2.id, d, 1, { updatedAt: at(d, 8 + i, 0) }))), '2026-12-26')).toBeNull();
  });
});

describe('angka', () => {
  const m = { id: 'm1', name: 'Berat', unit: 'kg', icon: 'x', color: '#fff', goal: 60, sortOrder: 0, updatedAt: 1, deleted: false };
  const pt = (date: string, value: number, deleted = false) => ({ id: `m1:${date}`, metricId: 'm1', date, value, updatedAt: 1, deleted });
  it('perubahan dihitung dari catatan terakhir sebelum rentang', () => {
    const list = pointsByMetric(Object.fromEntries([pt('2026-12-20', 63), pt('2026-11-20', 65), pt('2026-10-01', 70), pt('2026-12-25', 1, true)].map((p) => [p.id, p]))).get('m1')!;
    expect(list.map((p) => p.date)).toEqual(['2026-10-01', '2026-11-20', '2026-12-20']);
    expect(metricStats(m, list, '2026-12-26', 30)).toMatchObject({ change: { by: -2, since: '2026-11-20' }, toGoal: -3, min: 63 });
    expect(metricStats(m, list, '2026-12-26', 365)).toMatchObject({ change: { by: -7, since: '2026-10-01' }, min: 63, max: 70 });
    expect(metricStats(m, list.slice(-1), '2026-12-26', 30)!.change).toBeNull();
    expect(metricStats(m, [], '2026-12-26', 30)).toBeNull();
  });
  it('validasi dan cadangan', () => {
    expect(validateMetric(m)).toBeNull();
    expect(validateMetric({ ...m, name: ' ' })).toBe('name');
    expect(validatePoint(pt('2026-12-20', -5))).toBeNull();
    expect(validatePoint({ ...pt('2026-12-20', 1), id: 'x' })).toBe('id');
    const f = parseBackup(JSON.parse(JSON.stringify(makeBackup({ habits: [], checkins: [ci('h', '2026-12-01', 1, { ticks: 1, baseTicks: 0 })], metrics: [m], points: [pt('2026-12-20', 63), { ...pt('2026-12-21', 1), value: NaN }] }))));
    expect(f.data.metrics).toEqual([m]);
    expect(f.data.points).toHaveLength(1);
    expect(f.skipped).toBe(1);
    expect(f.data.checkins[0]).not.toHaveProperty('baseTicks');
  });
});

describe('Ramadan', () => {
  it('tanggal hisab, hari ke, dan halaman khatam', () => {
    const r = nextRamadan('2026-12-26')!;
    expect(r).toEqual({ start: '2027-02-08', end: '2027-03-08' });
    expect(ramadanDay(r, '2027-02-08')).toBe(1);
    expect(ramadanDay(r, '2027-03-09')).toBeNull();
    expect(khatamPages(r, 1)).toBe(21);
    expect(parseRamadan('2027-02-08/2027-03-08')).toEqual(r);
    expect(parseRamadan('2027-03-08/2027-02-08')).toBeNull();
    expect(parseRamadan('')).toBeNull();
  });
  it('kebiasaan berhenti terjadwal setelah tanggal akhir dan streak-nya bertahan', () => {
    const h = habit({ startDate: '2026-12-01', endDate: '2026-12-05' });
    expect(isScheduled(h, '2026-12-05')).toBe(true);
    expect(isScheduled(h, '2026-12-06')).toBe(false);
    const idx = indexCheckIns(['01', '02', '03', '04', '05'].map((d) => ci(h.id, `2026-12-${d}`)));
    expect(habitStreak(h, idx, '2026-12-26').current).toBe(5);
  });
  it('utang puasa: terlewat dan dilewati dihitung, hari ini belum', () => {
    const p = habit({ startDate: '2026-12-01', endDate: '2026-12-29', role: 'puasa' });
    const q = habit({ role: 'qadha' });
    const idx = indexCheckIns([...['01', '02', '03'].map((d) => ci(p.id, `2026-12-${d}`)), ci(p.id, '2026-12-04', -1), ci(q.id, '2026-12-05')]);
    expect(fastDebt([p, q], idx, '2026-12-06', 3)).toEqual({ owed: 5, paid: 1, left: 4 });
    expect(fastDebt([], idx, '2026-12-06')).toEqual({ owed: 0, paid: 0, left: 0 });
  });
});

it('ringkasan untuk teman tidak memuat catatan', () => {
  const h = habit({ id: 'h1', name: 'Lari' });
  const s = buildShare(['h1', 'hilang'], { h1: h }, indexCheckIns([ci('h1', '2026-12-26', 1, { note: 'rahasia' })]), '2026-12-26');
  expect(s.habits).toHaveLength(1);
  expect(s.habits[0]).toMatchObject({ week: 'mmmmmmd', streak: 1, unit: 'days' });
  expect(JSON.stringify(s)).not.toContain('rahasia');
});
