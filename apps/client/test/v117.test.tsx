import { today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HabitForm } from '../src/components/HabitForm';
import { HabitRow } from '../src/components/HabitRow';
import { exactAlarms, notifyNow, requestExactAlarms, scheduleNotifications } from '../src/lib/platform';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { syncNow } from '../src/lib/sync';

const native = vi.hoisted(() => ({ on: false, exact: 'denied', schedule: vi.fn(async (_o: { notifications: { isExactNotification?: boolean }[] }) => ({ notifications: [] })), ask: vi.fn() }));
vi.mock('@capacitor/core', async (orig) => {
  const m = await orig<typeof import('@capacitor/core')>();
  return { ...m, Capacitor: { ...m.Capacitor, isNativePlatform: () => native.on, getPlatform: () => 'web', isPluginAvailable: () => false } };
});
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    schedule: native.schedule, cancel: vi.fn(async () => {}), getPending: async () => ({ notifications: [] }), registerActionTypes: async () => {},
    checkExactNotificationSetting: async () => ({ exact_alarm: native.exact }),
    changeExactNotificationSetting: async () => { native.ask(); native.exact = 'granted'; return { exact_alarm: 'granted' }; },
  },
}));

const T = today();
const base = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'anytime' as const, reminder: null, startDate: '2026-12-01', target: 1 };
const auth = { token: 'lama', email: 'a@b.cd', server: 'https://srv.test' };
const reply = (status: number, json: object) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(json), { status })));

beforeEach(() => {
  resetStore();
  localStorage.clear();
  native.on = false;
  native.exact = 'denied';
  native.schedule.mockClear();
  native.ask.mockClear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('sesi akun', () => {
  it('token baru dari server dipakai untuk sinkron berikutnya', async () => {
    setState({ auth });
    reply(200, { cursor: 0, habits: [], checkins: [], token: 'baru' });
    await syncNow();
    expect(getState().auth).toEqual({ ...auth, token: 'baru' });
    await syncNow();
    const calls = vi.mocked(fetch).mock.calls;
    expect((calls.at(-1)![1]!.headers as Record<string, string>).authorization).toBe('Bearer baru');
  });
  it('sesi yang berakhir terlihat di layar dan mengajak masuk lagi dengan email yang sama', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    actions.setSettings({ onboarded: true });
    setState({ auth });
    reply(401, { error: 'Sesi tidak valid' });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Masuk lagi' }));
    expect(await screen.findByDisplayValue('a@b.cd', {}, { timeout: 5000 })).toBeTruthy();
    expect(Object.keys(getState().habits)).toHaveLength(1);
  });
  it('bisa ditutup, dan hilang setelah masuk', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    setState({ ended: { server: '', email: 'a@b.cd' } });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Tutup, tetap tanpa akun' }));
    expect(screen.queryByText('Sesi akun berakhir.')).toBeNull();
    expect(getState().ended).toBeNull();
  });
});

describe('pengingat yang mati', () => {
  const permission = (result: string) => {
    const ask = vi.fn(async () => result);
    vi.stubGlobal('Notification', Object.assign(vi.fn(), { permission: 'default', requestPermission: ask }));
    return ask;
  };
  it('jam pertama meminta izin dan menyalakan pengingat', async () => {
    const ask = permission('granted');
    render(<HabitForm onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: '+ Tambah jam' }));
    await waitFor(() => expect(getState().settings.reminders).toBe(true));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/Pengingat sedang mati/)).toBeNull();
  });
  it('izin ditolak: formulir mengatakannya', async () => {
    permission('denied');
    render(<HabitForm onClose={() => {}} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ Tambah jam' })); });
    expect(getState().settings.reminders).toBe(false);
    expect(screen.getByText(/Pengingat sedang mati/)).toBeTruthy();
  });
  it('pengingat yang sengaja dimatikan tidak dinyalakan sendiri', async () => {
    const ask = permission('granted');
    actions.addHabit({ ...base, name: 'Lain', reminder: '06:00', reminders: ['06:00'] });
    render(<HabitForm onClose={() => {}} />);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '+ Tambah jam' })); });
    expect(ask).not.toHaveBeenCalled();
    expect(getState().settings.reminders).toBe(false);
  });
  it('lonceng di baris ditandai mati', () => {
    const h = actions.addHabit({ ...base, name: 'Air', reminder: '06:00', reminders: ['06:00'] });
    render(<ul><HabitRow habit={h} value={0} done={false} date={T} onEdit={() => {}} /></ul>);
    expect(screen.getByTitle('Pengingat 06:00, mati di perangkat ini')).toBeTruthy();
    act(() => actions.setSettings({ reminders: true }));
    expect(screen.getByTitle('Pengingat 06:00')).toBeTruthy();
  });
});

describe('alarm tepat waktu di Android', () => {
  it('tanpa izin dipakai alarm biasa, jadi layar izin tidak pernah terbuka sendiri', async () => {
    native.on = true;
    actions.addHabit({ ...base, name: 'Air', reminder: '06:00', reminders: ['06:00'] });
    actions.setSettings({ reminders: true });
    await scheduleNotifications(getState());
    await notifyNow('a', 'b');
    const sent = native.schedule.mock.calls.flatMap((c) => c[0].notifications);
    expect(sent.length).toBeGreaterThan(1);
    expect(sent.every((n) => n.isExactNotification === false)).toBe(true);
    expect(native.ask).not.toHaveBeenCalled();
  });
  it('setelah diizinkan, pengingat dipasang ulang sebagai alarm tepat waktu', async () => {
    native.on = true;
    actions.addHabit({ ...base, name: 'Air', reminder: '06:00', reminders: ['06:00'] });
    actions.setSettings({ reminders: true });
    expect(await exactAlarms()).toBe(false);
    await scheduleNotifications(getState());
    expect(await requestExactAlarms()).toBe(true);
    expect(native.schedule.mock.calls.at(-1)![0].notifications.every((n) => n.isExactNotification === true)).toBe(true);
  });
  it('ditawarkan sekali di Hari Ini', async () => {
    native.on = true;
    actions.addHabit({ ...base, name: 'Air' });
    actions.setSettings({ reminders: true });
    const { unmount } = render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Izinkan' }));
    await waitFor(() => expect(native.ask).toHaveBeenCalledTimes(1));
    unmount();
    native.exact = 'denied';
    render(<App />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByRole('button', { name: 'Izinkan' })).toBeNull();
  });
});
