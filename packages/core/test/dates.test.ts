import { describe, expect, it } from 'vitest';
import { addDays, diffDays, isValidKey, rangeKeys, weekStart, weekday } from '../src';

describe('dates', () => {
  it('addDays melewati batas bulan dan tahun', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2024-03-01', -1)).toBe('2024-02-29');
  });
  it('weekday & weekStart (Senin)', () => {
    expect(weekday('2026-12-19')).toBe(6); // Sabtu
    expect(weekStart('2026-12-19')).toBe('2026-12-14');
    expect(weekStart('2026-12-14')).toBe('2026-12-14');
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Minggu
  });
  it('diffDays & rangeKeys', () => {
    expect(diffDays('2026-03-30', '2026-03-28')).toBe(2);
    expect(rangeKeys('2026-01-30', '2026-02-02')).toEqual(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-02']);
  });
  it('isValidKey menolak tanggal tidak valid', () => {
    expect(isValidKey('2026-02-30')).toBe(false);
    expect(isValidKey('2026-2-3')).toBe(false);
    expect(isValidKey('2026-02-28')).toBe(true);
  });
});
