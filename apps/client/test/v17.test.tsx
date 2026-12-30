import { type CheckIn, type Habit, addDays, indexCheckIns, today, weekday } from '@habit/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { closeTopLayer } from '../src/components/Modal';
import { endHoliday, quickSet, startHoliday } from '../src/lib/checkin';
import { packCheckIns, unpackCheckIns } from '../src/lib/persist';
import { planReminders } from '../src/lib/platform';
import { actions, flush, getState, resetStore, setState } from '../src/lib/store';
import { BATCH, syncNow } from '../src/lib/sync';

const T = today();
const base = { icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'anytime' as const, reminder: null, startDate: addDays(T, -40), target: 1 };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('penyimpanan ringkas', () => {
  const cs: CheckIn[] = [
    { id: 'a:2026-12-01', habitId: 'a', date: '2026-12-01', value: 1, updatedAt: 5, deleted: false },
    { id: 'a:2026-12-02', habitId: 'a', date: '2026-12-02', value: 0, updatedAt: 6, deleted: true },
    { id: 'a:2026-12-03', habitId: 'a', date: '2026-12-03', value: -1, updatedAt: 7, deleted: false, mood: 4 },
    { id: 'b:2026-12-03', habitId: 'b', date: '2026-12-03', value: 2.5, updatedAt: 8, deleted: false, note: 'kata "kutip"', mood: 1 },
  ];
  it('bolak-balik tanpa kehilangan apa pun', () => {
    const all = Object.fromEntries(cs.map((c) => [c.id, c]));
    const { packed, rest } = packCheckIns(all);
    expect(rest).toEqual({});
    expect(unpackCheckIns(JSON.parse(packed))).toEqual(all);
  });
  it('tab lain menyimpan saat tab ini punya perubahan: keduanya tetap ada', () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    flush();
    const other = JSON.parse(localStorage.getItem('habit-tracker:v1')!);
    other.ck = { [h.id]: [[addDays(T, -1), 1, 10]] };
    actions.setValue(h.id, T, 1); // belum ditulis
    localStorage.setItem('habit-tracker:v1', JSON.stringify(other));
    window.dispatchEvent(new StorageEvent('storage', { key: 'habit-tracker:v1', newValue: 'x' }));
    expect(actions.valueOf(h.id, T)).toBe(1);
    expect(actions.valueOf(h.id, addDays(T, -1))).toBe(1);
  });
});

describe('sinkron data besar', () => {
  const server = () => {
    const bodies: any[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      bodies.push(b);
      return new Response(JSON.stringify({ cursor: b.cursor + b.checkins.length, habits: [], checkins: [], categories: [] }), { status: 200 });
    }));
    return bodies;
  };
  it('dikirim bertahap sampai antrean habis', async () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    actions.setMany(Array.from({ length: BATCH * 2 + 10 }, (_, i) => ({ habitId: h.id, date: addDays('2015-01-01', i), value: 1 })));
    setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
    const bodies = server();
    await syncNow();
    expect(bodies.length).toBe(3);
    expect(bodies.every((b) => b.checkins.length + b.habits.length <= BATCH)).toBe(true);
    expect(getState().dirtyCheckins).toEqual([]);
  });
  it('catatan tidak valid tidak menghentikan yang lain', async () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    actions.setValue(h.id, T, 1);
    actions.setValue(h.id, 'bukan-tanggal', 1);
    setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
    const bodies = server();
    await syncNow();
    expect(bodies[0].checkins.map((c: CheckIn) => c.date)).toEqual([T]);
    expect(getState().dirtyCheckins).toEqual([]);
  });
  it('tanpa perubahan, referensi data tetap sama', async () => {
    actions.addHabit({ ...base, name: 'A' });
    setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
    server();
    await syncNow();
    const { habits, checkins } = getState();
    await syncNow();
    expect(getState().habits).toBe(habits);
    expect(getState().checkins).toBe(checkins);
  });
});

describe('libur', () => {
  it('menandai dilewati tanpa menimpa isi, lalu diakhiri', () => {
    const h = actions.addHabit({ ...base, name: 'A' });
    const avoid = actions.addHabit({ ...base, name: 'B', kind: 'avoid' });
    actions.setValue(h.id, T, 1);
    startHoliday(addDays(T, -1), addDays(T, 3));
    expect([-1, 0, 1, 3].map((n) => actions.valueOf(h.id, addDays(T, n)))).toEqual([-1, 1, -1, -1]);
    expect(actions.valueOf(avoid.id, addDays(T, 1))).toBe(0);
    endHoliday();
    expect([-1, 0, 1, 3].map((n) => actions.valueOf(h.id, addDays(T, n)))).toEqual([-1, 1, 0, 0]);
    expect(getState().settings.holiday).toBe('');
  });
});

describe('pengingat Android', () => {
  const h = { ...base, id: 'h', name: 'A', reminder: '08:00', archived: false, deleted: false, sortOrder: 0, createdAt: 1, updatedAt: 1 } as Habit;
  const early = new Date(`${T}T06:00:00`).getTime();
  const late = new Date(`${T}T21:00:00`).getTime();
  const done = indexCheckIns([{ id: `h:${T}`, habitId: 'h', date: T, value: 1, updatedAt: 1, deleted: false }]);
  it('satu pengingat harian bila semua hari masih perlu', () => {
    expect(planReminders([h], new Map(), T, early).map((n) => n.schedule)).toEqual([{ on: { hour: 8, minute: 0 }, allowWhileIdle: true }]);
  });
  it('hari ini sudah selesai: tidak berbunyi hari ini, mulai lagi minggu depan', () => {
    const plan = planReminders([h], done, T, early);
    expect(plan).toHaveLength(7);
    const once = plan.filter((n) => n.schedule!.at);
    expect(once).toHaveLength(1);
    expect(once[0]!.schedule!.at!.getTime()).toBe(new Date(`${addDays(T, 7)}T08:00:00`).getTime());
    expect(plan.some((n) => n.schedule!.on?.weekday === weekday(T) + 1)).toBe(false);
    expect(new Set(plan.map((n) => n.id)).size).toBe(7);
  });
  it('jam sudah lewat: cukup pengingat harian', () => {
    expect(planReminders([h], done, T, late)).toHaveLength(1);
  });
});

describe('layar', () => {
  it('tampilan minggu mengisi dan mengosongkan hari', () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan layar Hari Ini' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Lihat seminggu' }));
    const cell = screen.getAllByRole('button', { name: /^Air, .*: belum diisi$/ })[0]!;
    fireEvent.click(cell);
    expect(actions.valueOf(h.id, T)).toBe(1);
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Air, .* ${Number(T.slice(8))} .*: selesai$`) }));
    expect(actions.valueOf(h.id, T)).toBe(0);
  });
  it('yang kosong kemarin dibuka dari Perlu perhatian', () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    const bell = () => fireEvent.click(screen.getAllByRole('button', { name: /^Perlu perhatian/ })[0]!);
    bell();
    expect(screen.getByText('Kemarin: 1 belum diisi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Buka kemarin' }));
    expect(getState().selectedDate).toBe(addDays(T, -1));
    act(() => { actions.setValue(h.id, addDays(T, -1), 1); setState({ selectedDate: T }, false); });
    bell();
    expect(screen.queryByText(/^Kemarin:/)).toBeNull();
  });
  it('tombol Kembali menutup dialog, lalu pulang ke Hari Ini, lalu keluar', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    const back = () => { let r = false; act(() => { r = (window as unknown as { habitBack: () => boolean }).habitBack(); }); return r; };
    fireEvent.click(screen.getAllByRole('button', { name: 'Kebiasaan' })[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Detail Air' }));
    expect(screen.getByRole('dialog', { name: 'Air' })).toBeTruthy();
    expect(back()).toBe(true);
    expect(screen.queryByRole('dialog', { name: 'Air' })).toBeNull();
    expect(back()).toBe(true);
    expect(back()).toBe(false);
    expect(closeTopLayer()).toBe(false);
  });
  it('isi cepat tidak berlaku untuk tanggal mendatang atau sebelum mulai', () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    quickSet(h, addDays(T, 1));
    quickSet(h, addDays(T, -41));
    expect(Object.keys(getState().checkins)).toHaveLength(0);
  });
});
