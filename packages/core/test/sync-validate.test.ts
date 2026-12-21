import { describe, expect, it } from 'vitest';
import { mergeInto, shouldReplace, validateCheckIn, validateHabit } from '../src';
import { ci, habit } from './helpers';

describe('sinkronisasi LWW', () => {
  it('yang lebih baru menang, seri mempertahankan incumbent', () => {
    const a = habit({ id: 'x', updatedAt: 10, name: 'lama' });
    expect(shouldReplace(a, { ...a, updatedAt: 11 })).toBe(true);
    expect(shouldReplace(a, { ...a, updatedAt: 10 })).toBe(false);
    expect(shouldReplace(undefined, a)).toBe(true);
  });
  it('mergeInto mengembalikan id yang berubah', () => {
    const local = { x: habit({ id: 'x', updatedAt: 10 }), y: habit({ id: 'y', updatedAt: 50 }) };
    const changed = mergeInto(local, [habit({ id: 'x', updatedAt: 20, name: 'baru' }), habit({ id: 'y', updatedAt: 40 }), habit({ id: 'z' })]);
    expect(changed.sort()).toEqual(['x', 'z']);
    expect(local.x.name).toBe('baru');
  });
});

describe('validasi', () => {
  it('habit valid lolos, field rusak ditolak', () => {
    expect(validateHabit(habit())).toBeNull();
    expect(validateHabit({ ...habit(), name: '' })).toBe('name');
    expect(validateHabit({ ...habit(), reminder: '25:00' })).toBe('reminder');
    expect(validateHabit({ ...habit(), frequency: { kind: 'weekdays', days: [7] } })).toBe('frequency.days');
    expect(validateHabit({ ...habit(), frequency: { kind: 'perWeek', times: 9 } })).toBe('frequency.times');
    expect(validateHabit({ ...habit(), startDate: '2026-02-31' })).toBe('startDate');
  });
  it('check-in: id harus habitId:date', () => {
    expect(validateCheckIn(ci('a', '2026-12-19'))).toBeNull();
    expect(validateCheckIn({ ...ci('a', '2026-12-19'), id: 'lain' })).toBe('id');
    expect(validateCheckIn({ ...ci('a', '2026-12-19'), value: -2 })).toBe('value');
    // -1 = dilewati
    expect(validateCheckIn({ ...ci('a', '2026-12-19'), value: -1 })).toBeNull();
  });
});
