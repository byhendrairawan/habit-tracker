import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { syncNow } from '../src/lib/sync';

const base = { icon: '💧', color: '#3b82f6', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'anytime' as const, reminder: null, startDate: '2026-12-01', target: 1 };

function mockFetch(handler: (body: any) => { status?: number; json: unknown }) {
  const fn = vi.fn(async (_url: string, init: RequestInit) => {
    const r = handler(JSON.parse(String(init.body)));
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

beforeEach(() => {
  resetStore();
  setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
});
afterEach(() => vi.unstubAllGlobals());

describe('engine sinkronisasi', () => {
  it('mengirim record dirty lalu mengosongkan antrean', async () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    actions.toggle(h.id, '2026-12-19');
    const f = mockFetch((b) => ({ json: { cursor: 2, habits: b.habits, checkins: b.checkins } }));
    await syncNow();
    const body = JSON.parse(String(f.mock.calls[0]![1].body));
    expect(f.mock.calls[0]![0]).toBe('https://srv.test/api/sync');
    expect(body.habits).toHaveLength(1);
    expect(body.checkins).toHaveLength(1);
    expect(getState().dirtyHabits).toEqual([]);
    expect(getState().dirtyCheckins).toEqual([]);
    expect(getState().cursor).toBe(2);
    expect(getState().sync.status).toBe('ok');
  });
  it('menerima perubahan dari perangkat lain', async () => {
    const remote = { ...base, id: 'r1', name: 'Dari HP', archived: false, sortOrder: 0, createdAt: 1, updatedAt: 5, deleted: false };
    mockFetch(() => ({ json: { cursor: 9, habits: [remote], checkins: [] } }));
    await syncNow();
    expect(getState().habits.r1?.name).toBe('Dari HP');
  });
  it('edit saat request berjalan tetap dirty', async () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    mockFetch((b) => {
      actions.updateHabit(h.id, { name: 'B' }); // edit di tengah jalan
      return { json: { cursor: 1, habits: b.habits, checkins: [] } };
    });
    await syncNow();
    expect(getState().habits[h.id]!.name).toBe('B');
    expect(getState().dirtyHabits).toContain(h.id);
  });
  it('401 mengeluarkan sesi tanpa menghapus data lokal', async () => {
    actions.addHabit({ ...base, name: 'A' });
    mockFetch(() => ({ status: 401, json: { error: 'Sesi tidak valid' } }));
    await syncNow();
    expect(getState().auth).toBeNull();
    expect(Object.keys(getState().habits)).toHaveLength(1);
  });
  it('gagal jaringan -> offline, antrean tetap', async () => {
    actions.addHabit({ ...base, name: 'A' });
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
    await syncNow();
    expect(getState().sync.status).toBe('offline');
    expect(getState().dirtyHabits).toHaveLength(1);
  });
});
