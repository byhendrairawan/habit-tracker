import { beforeEach, describe, expect, it } from 'vitest';
import { actions, getState, resetStore } from '../src/lib/store';

const base = { icon: '💧', color: '#3b82f6', frequency: { kind: 'daily' as const }, unit: 'gelas', timeOfDay: 'anytime' as const, reminder: null, startDate: '2026-12-01' };

beforeEach(() => resetStore());

describe('store', () => {
  it('menambah habit dan menandainya dirty', () => {
    const h = actions.addHabit({ ...base, name: '  Minum air ', target: 8 });
    expect(getState().habits[h.id]?.name).toBe('Minum air');
    expect(getState().dirtyHabits).toEqual([h.id]);
  });
  it('toggle: selesai penuh lalu batal (soft delete)', () => {
    const h = actions.addHabit({ ...base, name: 'Air', target: 8 });
    actions.toggle(h.id, '2026-12-19');
    expect(getState().checkins[`${h.id}:2026-12-19`]?.value).toBe(8);
    actions.toggle(h.id, '2026-12-19');
    const c = getState().checkins[`${h.id}:2026-12-19`]!;
    expect(c.value).toBe(0);
    expect(c.deleted).toBe(true);
  });
  it('increment & updatedAt monoton', () => {
    const h = actions.addHabit({ ...base, name: 'Air', target: 8 });
    actions.increment(h.id, '2026-12-19', 1);
    const t1 = getState().checkins[`${h.id}:2026-12-19`]!.updatedAt;
    actions.increment(h.id, '2026-12-19', 2);
    const c = getState().checkins[`${h.id}:2026-12-19`]!;
    expect(c.value).toBe(3);
    expect(c.updatedAt).toBeGreaterThan(t1);
  });
  it('moveHabit menukar urutan', () => {
    const a = actions.addHabit({ ...base, name: 'A', target: 1 });
    const b = actions.addHabit({ ...base, name: 'B', target: 1 });
    actions.moveHabit(b.id, -1);
    const s = getState();
    expect(s.habits[b.id]!.sortOrder).toBeLessThan(s.habits[a.id]!.sortOrder);
  });
  it('importData menggabung dengan LWW', () => {
    const h = actions.addHabit({ ...base, name: 'Lokal', target: 1 });
    const r = actions.importData({ habits: [{ ...getState().habits[h.id]!, name: 'Lama', updatedAt: 1 }] });
    expect(r.habits).toBe(0);
    expect(getState().habits[h.id]!.name).toBe('Lokal');
  });
  it('data tersimpan ke localStorage', async () => {
    actions.addHabit({ ...base, name: 'Simpan', target: 1 });
    await new Promise((r) => setTimeout(r, 200));
    expect(localStorage.getItem('habit-tracker:v1')).toContain('Simpan');
  });
});
