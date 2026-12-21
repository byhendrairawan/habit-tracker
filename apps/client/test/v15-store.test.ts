import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { syncNow } from '../src/lib/sync';

const base = { icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' as const }, unit: 'gelas', timeOfDay: 'anytime' as const, reminder: null, startDate: '2026-12-01', target: 8 };

function mockFetch(handler: (body: any) => { status?: number; json: unknown }) {
  const fn = vi.fn(async (_url: string, init: RequestInit) => {
    const r = handler(init.body ? JSON.parse(String(init.body)) : {});
    return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
const ok = (b: any) => ({ json: { cursor: 1, habits: b.habits, checkins: b.checkins, categories: b.categories ?? [], prefs: b.prefs ?? [] } });

beforeEach(() => {
  resetStore();
  setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
});
afterEach(() => vi.unstubAllGlobals());

describe('kategori', () => {
  it('bawaan ada tanpa dirty; tambah, ganti nama ikut ke kebiasaan, hapus', () => {
    expect(Object.keys(getState().categories)).toContain('cat-kesehatan');
    expect(getState().dirtyCategories).toEqual([]);
    const h = actions.addHabit({ ...base, name: 'Air', category: 'Kesehatan' });
    expect(actions.addCategory({ name: 'kesehatan', icon: 'tag', color: '#000' })).toBeNull();
    expect(actions.updateCategory('cat-kesehatan', { name: 'Sehat' })).toBe(true);
    expect(getState().habits[h.id]!.category).toBe('Sehat');
    expect(getState().dirtyHabits).toContain(h.id);
    expect(actions.updateCategory('cat-kebugaran', { name: 'sehat' })).toBe(false);
    expect(actions.deleteCategory('cat-kesehatan')).toBe(1);
    expect(getState().habits[h.id]!.category).toBeUndefined();
    expect(getState().categories['cat-kesehatan']!.deleted).toBe(true);
  });
  it('kategori teks lama bisa diberi ikon (membuat record)', () => {
    const h = actions.addHabit({ ...base, name: 'Gitar', category: 'Hobi' });
    expect(actions.updateCategory('orphan:hobi', { icon: 'music', color: '#6d55c7' }, 'Hobi')).toBe(true);
    const c = Object.values(getState().categories).find((x) => x.name === 'Hobi')!;
    expect(c.icon).toBe('music');
    expect(getState().habits[h.id]!.category).toBe('Hobi');
  });
});

describe('sinkron v1.5', () => {
  it('mengirim kategori, preferensi, dan base untuk kebiasaan berhitung', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    const once = actions.addHabit({ ...base, name: 'Doa', target: 1 });
    mockFetch(ok);
    await syncNow();
    actions.increment(h.id, '2026-12-19', 1);
    actions.increment(h.id, '2026-12-19', 1);
    actions.toggle(once.id, '2026-12-19');
    actions.setSettings({ theme: 'dark', amoled: true });
    actions.updateCategory('cat-pikiran', { color: '#123456' });
    const f = mockFetch(ok);
    await syncNow();
    const body = JSON.parse(String(f.mock.calls[0]![1].body));
    const air = body.checkins.find((c: any) => c.habitId === h.id);
    expect(air).toMatchObject({ value: 2, base: 0 });
    expect(body.checkins.find((c: any) => c.habitId === once.id).base).toBeUndefined();
    expect(body.categories.map((c: any) => c.id)).toEqual(['cat-pikiran']);
    expect(body.prefs[0].data.theme).toBe('dark');
    expect(body.prefs[0].data.amoled).toBeUndefined();
    expect(getState().bases).toEqual({});
    expect(getState().prefsDirty).toBe(false);
  });
  it('setelan dari perangkat lain diterapkan bila lebih baru', async () => {
    mockFetch(() => ({ json: { cursor: 3, habits: [], checkins: [], categories: [], prefs: [{ id: 'prefs', updatedAt: 9e12, deleted: false, data: { theme: 'dark', fontStyle: 'mudah', amoled: true, bogus: 1 } }] } }));
    await syncNow();
    expect(getState().settings.theme).toBe('dark');
    expect(getState().settings.fontStyle).toBe('mudah');
    expect(getState().settings.amoled).toBe(false);
  });
  it('setelan lokal yang lebih baru tidak ditimpa', async () => {
    actions.setSettings({ theme: 'light' });
    mockFetch(() => ({ json: { cursor: 3, habits: [], checkins: [], categories: [], prefs: [{ id: 'prefs', updatedAt: 1, deleted: false, data: { theme: 'dark' } }] } }));
    await syncNow();
    expect(getState().settings.theme).toBe('light');
  });
  it('server lama tanpa categories/prefs tetap aman', async () => {
    actions.addHabit({ ...base, name: 'A' });
    mockFetch((b) => ({ json: { cursor: 2, habits: b.habits, checkins: [] } }));
    await syncNow();
    expect(getState().sync.status).toBe('ok');
  });
});

describe('pulihkan', () => {
  it('restore mengembalikan isi cadangan dan menghapus yang baru', () => {
    const a = actions.addHabit({ ...base, name: 'A' });
    actions.setValue(a.id, '2026-12-19', 5);
    const snap = { habits: Object.values(getState().habits), checkins: Object.values(getState().checkins) };
    const b = actions.addHabit({ ...base, name: 'B' });
    actions.updateHabit(a.id, { name: 'A diubah' });
    actions.setValue(a.id, '2026-12-19', 1);
    const r = actions.restore(snap);
    expect(r.habits).toBe(2);
    expect(getState().habits[a.id]!.name).toBe('A');
    expect(getState().habits[b.id]!.deleted).toBe(true);
    expect(getState().checkins[`${a.id}:2026-12-19`]!.value).toBe(5);
  });
});
