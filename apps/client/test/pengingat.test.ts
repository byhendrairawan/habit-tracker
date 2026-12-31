import { SALAT_STEPS, addDays, setDayStart, today } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PLAN_DAYS, planAhead, renewReminder, scheduleNotifications } from '../src/lib/platform';
import { saveRamadan } from '../src/lib/ramadan';
import { cityValue } from '../src/lib/salat';
import { actions, getState, resetStore } from '../src/lib/store';

vi.hoisted(() => { process.env.TZ = 'Asia/Jakarta'; });

type Sent = { id: number; title: string; body: string; schedule: { at?: Date } };
const native = vi.hoisted(() => ({ on: false, schedule: vi.fn(async (_o: { notifications: Sent[] }) => ({ notifications: [] })) }));
vi.mock('@capacitor/core', async (orig) => {
  const m = await orig<typeof import('@capacitor/core')>();
  return { ...m, Capacitor: { ...m.Capacitor, isNativePlatform: () => native.on, getPlatform: () => 'web', isPluginAvailable: () => false } };
});
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    schedule: native.schedule, cancel: vi.fn(async () => {}), getPending: async () => ({ notifications: [] }), registerActionTypes: async () => {},
    checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
  },
}));

const T = '2027-01-04';
const base = { icon: 'water', color: '#2563eb', category: '', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: '2026-12-01' };
const salat = { ...base, name: 'Salat lima waktu', target: 5, unit: 'waktu', salat: true, steps: SALAT_STEPS };
const midnight = (d: string) => new Date(`${d}T00:00:00`).getTime();
const sent = () => native.schedule.mock.calls.flatMap((c) => c[0].notifications);

beforeEach(() => {
  resetStore();
  localStorage.clear();
  native.on = false;
  native.schedule.mockClear();
  actions.setSettings({ city: cityValue('Jakarta'), reminders: true, dailySummary: false });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); setDayStart(0); });

describe('Pengingat salat di Android tidak berhenti setelah seminggu', () => {
  it('dipasang lima minggu ke depan, satu id per waktu per hari', () => {
    actions.addHabit(salat);
    const p = planAhead(getState(), T, midnight(T));
    expect(PLAN_DAYS).toBe(35);
    expect(p.days).toBe(35);
    expect(p.prayers).toHaveLength(35 * 5);
    const ids = p.prayers.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => id >= 30_000_000 && id < 50_000_000)).toBe(true);
    const days = new Set(p.prayers.map((n) => (n.extra as { date: string }).date));
    expect([...days].sort().at(-1)).toBe(addDays(T, 34));
    expect(p.more).toBe(true);
  });

  it('memendekkan jadwal bila alarm Android hampir penuh, paling sedikit 7 hari', () => {
    actions.addHabit(salat);
    expect(planAhead(getState(), T, midnight(T), 60).days).toBe(12);
    expect(planAhead(getState(), T, midnight(T), 10).days).toBe(7);
  });

  it('sahur dan berbuka sepanjang Ramadan tidak bertabrakan id, dan berhenti saat Ramadan selesai', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 1, 1, 9, 0) });
    saveRamadan({ start: '2027-02-08', end: '2027-03-09', puasa: true, tarawih: false, khatam: 0 }, today());
    const from = planAhead(getState(), '2027-02-01', midnight('2027-02-01'));
    // 8 Februari sampai 7 Maret (hari ke-35) terpasang; 8 dan 9 Maret menyusul setelah aplikasi dibuka.
    expect(from.prayers).toHaveLength(28 * 2);
    expect(new Set(from.prayers.map((n) => n.id)).size).toBe(56);
    expect(from.prayers.filter((n) => n.title.startsWith('Berbuka'))).toHaveLength(28);
    expect(from.more).toBe(true);
    const late = planAhead(getState(), '2027-03-01', midnight('2027-03-01'));
    expect(late.prayers).toHaveLength(9 * 2);
    expect(late.more).toBe(false);
  });

  it('ada pengingat untuk membuka aplikasi semalam sebelum jadwalnya habis', () => {
    const n = renewReminder(T, 35, midnight(T))!;
    expect(n.schedule!.at).toEqual(new Date(`${addDays(T, 33)}T20:00:00`));
    expect(n.body).toContain('sampai 7 Feb');
    expect(renewReminder(T, 1, Date.now() + 86_400_000 * 400)).toBeNull();
  });

  it('dipasang ke sistem bersama pengingat buka aplikasi, masih di bawah batas alarm', async () => {
    native.on = true;
    actions.addHabit(salat);
    actions.addHabit({ ...base, name: 'Air', reminder: '06:00', reminders: ['06:00'] });
    await scheduleNotifications(getState());
    const list = sent();
    const ids = list.map((n) => n.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(list.length).toBeLessThanOrEqual(480);
    expect(list.filter((n) => n.id >= 30_000_000 && n.id < 50_000_000).length).toBeGreaterThan(30 * 5);
    const renew = list.find((n) => n.id === 99_500_000)!;
    expect(renew.title).toBe('Buka Habitku sebentar');
    expect(renew.schedule.at!.getTime()).toBeGreaterThan(Date.now() + 30 * 86_400_000);
  });

  it('tanpa pengingat sekali jalan, tidak ada pengingat buka aplikasi', async () => {
    native.on = true;
    actions.setSettings({ city: '' });
    actions.addHabit({ ...base, name: 'Air', reminder: '06:00', reminders: ['06:00'] });
    await scheduleNotifications(getState());
    expect(sent().some((n) => n.id === 99_500_000)).toBe(false);
  });
});

describe('Pengingat sahur di komputer', () => {
  it('tetap berbunyi bila pergantian hari diatur setelah jam sahur', async () => {
    const shown: string[] = [];
    vi.stubGlobal('Notification', Object.assign(function (this: { onclick?: unknown }, title: string) { shown.push(title); }, { permission: 'granted' }));
    vi.useFakeTimers({ now: new Date(2027, 1, 8, 22, 0) });
    actions.setSettings({ dayStart: 5 });
    setDayStart(5);
    saveRamadan({ start: '2027-02-08', end: '2027-03-09', puasa: true, tarawih: false, khatam: 0 }, today());
    await scheduleNotifications(getState());
    // Sampai 04.15 tanggal 9: hari Habitku masih tanggal 8, sahur tanggal 9 (sekitar 03.20) harus sudah muncul.
    await vi.advanceTimersByTimeAsync((6 * 60 + 15) * 60_000);
    expect(shown.some((t) => t.startsWith('Sahur'))).toBe(true);
  });
});
