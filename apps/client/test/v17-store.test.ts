import { today } from '@habit/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, flush, getState, resetStore } from '../src/lib/store';

// Terpisah dari v17.test.tsx karena vi.resetModules memuat ulang store.
const T = today();
const base = { icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'anytime' as const, reminder: null, startDate: T, target: 1 };

beforeEach(() => {
  resetStore();
  localStorage.clear();
});

describe('memuat data tersimpan', () => {
  it('dimuat kembali dari bentuk ringkas maupun bentuk lama', async () => {
    const h = actions.addHabit({ ...base, name: 'Simpan' });
    actions.setValue(h.id, T, 1);
    const before = getState().checkins;
    flush();
    const raw = localStorage.getItem('habit-tracker:v1')!;
    expect(raw).toContain('"ck":{');
    for (const text of [raw, JSON.stringify({ ...JSON.parse(raw), ck: undefined, checkins: before })]) {
      vi.resetModules();
      localStorage.setItem('habit-tracker:v1', text);
      const fresh = await import('../src/lib/store');
      expect(fresh.getState().checkins).toEqual(before);
    }
  });
  it('data rusak disalin, bukan ditimpa', async () => {
    vi.resetModules();
    localStorage.setItem('habit-tracker:v1', '{"habits": rusak');
    await import('../src/lib/store');
    expect(localStorage.getItem('habit-tracker:v1:rusak')).toBe('{"habits": rusak');
  });
});
