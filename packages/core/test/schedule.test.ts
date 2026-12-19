import { describe, expect, it } from 'vitest';
import { dayItems, indexCheckIns, isDueOn, isScheduled } from '../src';
import { ci, habit } from './helpers';

describe('jadwal', () => {
  it('weekdays hanya pada hari terpilih', () => {
    const h = habit({ frequency: { kind: 'weekdays', days: [1, 3, 5] } });
    expect(isScheduled(h, '2026-12-14')).toBe(true); // Senin
    expect(isScheduled(h, '2026-12-15')).toBe(false); // Selasa
  });
  it('tidak terjadwal sebelum startDate atau saat dihapus', () => {
    expect(isScheduled(habit({ startDate: '2026-12-10' }), '2026-12-09')).toBe(false);
    expect(isScheduled(habit({ deleted: true }), '2026-12-10')).toBe(false);
  });
  it('perWeek disembunyikan setelah kuota minggu tercapai', () => {
    const h = habit({ id: 'p', frequency: { kind: 'perWeek', times: 2 } });
    const idx = indexCheckIns([ci('p', '2026-12-14'), ci('p', '2026-12-15')]);
    expect(isDueOn(h, idx, '2026-12-15')).toBe(true); // selesai hari itu tetap tampil
    expect(isDueOn(h, idx, '2026-12-16')).toBe(false);
    expect(isDueOn(h, idx, '2026-12-21')).toBe(true); // minggu baru
  });
  it('dayItems menghitung selesai dengan target', () => {
    const a = habit({ id: 'a', target: 10, unit: 'menit' });
    const b = habit({ id: 'b' });
    const arch = habit({ id: 'c', archived: true });
    const idx = indexCheckIns([ci('a', '2026-12-19', 5), ci('b', '2026-12-19', 1)]);
    const r = dayItems([a, b, arch], idx, '2026-12-19');
    expect(r.total).toBe(2);
    expect(r.done).toBe(1);
    expect(r.items.find((i) => i.habit.id === 'a')?.value).toBe(5);
  });
  it('check-in yang dihapus diabaikan', () => {
    const h = habit({ id: 'd' });
    const idx = indexCheckIns([ci('d', '2026-12-19', 1, { deleted: true })]);
    expect(dayItems([h], idx, '2026-12-19').done).toBe(0);
  });
});
