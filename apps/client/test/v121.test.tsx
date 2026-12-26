import { addDays, makeBackup, today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { CategoryManager } from '../src/components/Categories';
import { currentData } from '../src/lib/backup';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { syncNow } from '../src/lib/sync';
import { dismiss, toast, useToasts } from '../src/lib/toast';

const T = today();
const base = { icon: 'water', color: '#2563eb', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -9) };
const auth = { token: 't', email: 'a@b.cd', server: 'https://srv.test' };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

/** Tab lain menyimpan keadaan: tab ini memuat ulang dan mendapat objek `auth` baru. */
const otherTab = (patch: Record<string, unknown> = {}) => {
  const s = getState();
  const raw = JSON.stringify({ habits: s.habits, dirtyHabits: s.dirtyHabits, reviews: {}, tasks: {}, cursor: s.cursor, auth: s.auth, settings: s.settings, ...patch });
  localStorage.setItem('habit-tracker:v1', raw);
  window.dispatchEvent(new StorageEvent('storage', { key: 'habit-tracker:v1', newValue: raw }));
};
const server = (during: () => void, status = 200) => {
  let first = true;
  const fn = vi.fn(async (_u: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body));
    const was = first;
    if (first) { first = false; during(); }
    const bad = was && status !== 200;
    return new Response(JSON.stringify(bad ? { error: 'Sesi tidak valid' } : { cursor: 5, habits: b.habits, checkins: b.checkins }), { status: bad ? status : 200, headers: { 'content-type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fn);
  return fn;
};

describe('Sinkron dengan dua tab terbuka', () => {
  it('tab lain menyimpan saat permintaan berjalan: jawabannya tetap dipakai', async () => {
    setState({ auth });
    actions.addHabit({ ...base, name: 'Air' });
    server(() => otherTab());
    await syncNow();
    expect(getState().sync.status).toBe('ok');
    expect(getState().dirtyHabits).toEqual([]);
    expect(getState().cursor).toBe(5);
  });
  it('token diperbarui tab lain: 401 untuk token lama tidak mengeluarkan akun', async () => {
    setState({ auth });
    const f = server(() => otherTab({ auth: { ...auth, token: 'baru' } }), 401);
    await syncNow();
    await waitFor(() => expect(getState().sync.status).toBe('ok'));
    expect(getState().auth?.token).toBe('baru');
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('keluar saat permintaan berjalan: jawabannya dibuang dan status tidak menggantung', async () => {
    setState({ auth });
    server(() => otherTab({ auth: null, cursor: 0 }));
    await syncNow();
    expect(getState().auth).toBeNull();
    expect(getState().cursor).toBe(0);
    expect(getState().sync.status).toBe('idle');
  });
});

describe('Pesan', () => {
  it('peringatan yang harus ditutup sendiri tidak terdesak pesan biasa', () => {
    const List = () => <ul>{useToasts().map((t) => <li key={t.id}>{t.title}</li>)}</ul>;
    render(<List />);
    let id = 0;
    act(() => {
      id = toast({ title: 'Perubahan belum tersimpan', ttl: 0 });
      for (const n of [1, 2, 3, 4]) toast({ title: `Biasa ${n}` });
    });
    expect(screen.getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Perubahan belum tersimpan', 'Biasa 3', 'Biasa 4']);
    act(() => dismiss(id));
  });
});

describe('Hapus yang bisa diurungkan', () => {
  it('kategori kembali beserta kebiasaannya, kecuali yang sudah dipindah', () => {
    const [a, b] = ['Air', 'Lari'].map((name) => actions.addHabit({ ...base, name, category: 'Kesehatan' }));
    render(<CategoryManager onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Kesehatan' }));
    expect(getState().habits[a!.id]!.category).toBeUndefined();
    expect(getState().categories['cat-kesehatan']!.deleted).toBe(true);
    actions.updateHabit(b!.id, { category: 'Belajar' });
    const cat = getState().categories['cat-kesehatan']!;
    act(() => actions.undeleteCategory(cat, [a!.id, b!.id]));
    expect(getState().categories['cat-kesehatan']!.deleted).toBe(false);
    expect([a, b].map((h) => getState().habits[h!.id]!.category)).toEqual(['Kesehatan', 'Belajar']);
  });
});

describe('Impor JSON', () => {
  it('mengatakan bila ada kebiasaan yang sudah dihapus, lalu menawarkan pemulihan', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    const text = JSON.stringify(makeBackup(currentData()));
    actions.deleteHabit(h.id);
    actions.setSettings({ onboarded: true });
    location.hash = '#pengaturan/cadangan';
    const { container } = render(<App />);
    await screen.findByRole('button', { name: 'Impor JSON' });
    fireEvent.change(container.querySelector('input[accept="application/json,.json"]')!, { target: { files: [new File([text], 'lama.json', { type: 'application/json' })] } });
    const ask = await screen.findByRole('dialog', { name: '1 kebiasaan tidak ikut kembali' });
    expect(getState().habits[h.id]!.deleted).toBe(true);
    fireEvent.click(within(ask).getByRole('button', { name: 'Pulihkan dari berkas' }));
    const sure = await screen.findByRole('dialog', { name: 'Pulihkan data?' });
    fireEvent.click(within(sure).getByRole('button', { name: 'Pulihkan' }));
    await waitFor(() => expect(getState().habits[h.id]!.deleted).toBe(false));
  });
});

describe('Hari Ini', () => {
  it('kalender bisa memilih hari depan', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    actions.setSettings({ onboarded: true });
    const { container } = render(<App />);
    const pick = await waitFor(() => { const el = container.querySelector<HTMLInputElement>('.date-pick input'); expect(el).toBeTruthy(); return el!; });
    expect(pick.max).toBe('');
    fireEvent.change(pick, { target: { value: addDays(T, 20) } });
    expect(getState().selectedDate).toBe(addDays(T, 20));
  });
});
