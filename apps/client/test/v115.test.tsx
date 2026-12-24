import { type CheckIn, type Habit, addDays, today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayNoteCard } from '../src/components/DayNote';
import { HabitForm } from '../src/components/HabitForm';
import { HabitRow } from '../src/components/HabitRow';
import { LockScreen } from '../src/components/Lock';
import { fromMinutes } from '../src/lib/checkin';
import { makeLock, isLocked, lockNow, startLockWatch, unlockWithPin } from '../src/lib/lock';
import { handleReminderAction, initReminderActions, reminderDay, scheduleNotifications } from '../src/lib/platform';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { BATCH, signedIn, syncNow } from '../src/lib/sync';

const T = today();
const base = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'gelas', timeOfDay: 'anytime' as const, reminder: null, startDate: addDays(T, -60), target: 8 };
const auth = { token: 't', email: 'a@b.cd', server: 'https://srv.test' };
type Body = { cursor: number; habits: Habit[]; checkins: CheckIn[]; days: unknown[]; prefs: { updatedAt: number; data: Record<string, unknown> }[] };
const reply = (fn: (b: Body) => object) => {
  const bodies: Body[] = [];
  vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
    const b = JSON.parse(String(init.body)) as Body;
    bodies.push(b);
    return new Response(JSON.stringify({ cursor: 1, habits: [], checkins: [], categories: [], prefs: [], reviews: [], scores: [], tasks: [], days: [], ...fn(b) }));
  }));
  return bodies;
};

beforeEach(() => {
  resetStore();
  localStorage.clear();
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sinkron', () => {
  it('ketukan selama sinkron berjalan tidak dihitung dua kali, dan tambahan dari perangkat lain ikut', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    setState({ auth });
    actions.setValue(h.id, T, 1);
    let server = 0;
    const strip = ({ base: _b, ...c }: CheckIn) => c;
    const bodies = reply((b) => {
      if (!b.checkins.length) return {};
      const c = b.checkins[0]!;
      server += c.value - (c.base ?? 0);
      if (bodies.length === 1) {
        actions.increment(h.id, T, 1); // ketukan di tengah permintaan
        server += 3; // perangkat lain
      }
      return { cursor: bodies.length, checkins: [{ ...strip(c), value: server, updatedAt: c.updatedAt + 1 }] };
    });
    await syncNow();
    expect(actions.valueOf(h.id, T)).toBe(5);
    await syncNow();
    expect(server).toBe(5);
    expect(actions.valueOf(h.id, T)).toBe(5);
    expect(getState().dirtyCheckins).toEqual([]);
  });
  it('perubahan atas data dari jam yang lebih maju tetap lebih baru', () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    const ahead = Date.now() + 200_000;
    setState((s) => ({ habits: { [h.id]: { ...s.habits[h.id]!, updatedAt: ahead } }, checkins: { [`${h.id}:${T}`]: { id: `${h.id}:${T}`, habitId: h.id, date: T, value: 1, updatedAt: ahead, deleted: false } } }));
    actions.updateHabit(h.id, { name: 'Air putih' });
    actions.setValue(h.id, T, 2);
    expect(getState().habits[h.id]!.updatedAt).toBeGreaterThan(ahead);
    expect(getState().checkins[`${h.id}:${T}`]!.updatedAt).toBeGreaterThan(ahead);
    actions.setMany([{ habitId: h.id, date: T, value: -1 }]);
    expect(getState().checkins[`${h.id}:${T}`]!.updatedAt).toBeGreaterThan(ahead + 1);
  });
  it('jumlah di atas batas server dipotong, bukan diam-diam tidak tersinkron', () => {
    const h = actions.addHabit({ ...base, name: 'Langkah', target: 100_000 });
    actions.setValue(h.id, T, 5_000_000);
    expect(actions.valueOf(h.id, T)).toBe(1_000_000);
  });
  it('satu permintaan tidak pernah melebihi batas, berapa pun jenisnya', async () => {
    const many = (n: number, f: (i: number) => { id: string }) => Object.fromEntries(Array.from({ length: n }, (_, i) => { const x = f(i); return [x.id, x]; }));
    const h = actions.addHabit({ ...base, name: 'Air' });
    const tasks = many(BATCH, (i) => ({ id: `t${i}`, text: 'x', date: T, createdAt: 1, updatedAt: 1, deleted: false }));
    const scores = many(BATCH, (i) => ({ id: `s${i}`, text: 'x', rating: 'good', sortOrder: i, updatedAt: 1, deleted: false }));
    const days = many(BATCH, (i) => ({ id: addDays(T, -i), note: 'x', updatedAt: 1, deleted: false }));
    setState({ auth, tasks, scores, days, dirtyTasks: Object.keys(tasks), dirtyScores: Object.keys(scores), dirtyDays: Object.keys(days) } as never);
    actions.setValue(h.id, T, 1);
    const bodies = reply((b) => b);
    await syncNow();
    for (const b of bodies) expect(Object.values(b).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0)).toBeLessThanOrEqual(5000);
    expect(getState().dirtyDays).toEqual([]);
    expect(getState().dirtyCheckins).toEqual([]);
  });
  it('masuk di perangkat baru memakai setelan akun, bukan setelan bawaan perangkat', async () => {
    actions.setSettings({ name: 'Hen', onboarded: true });
    const saved = { id: 'prefs', updatedAt: 5000, deleted: false, data: { name: 'Hendra', theme: 'dark', accent: 'ocean' } };
    reply((b) => ({ prefs: b.prefs.length && b.prefs[0]!.updatedAt > saved.updatedAt ? b.prefs : [saved] }));
    await signedIn(auth.server, auth.token, auth.email);
    expect(getState().settings).toMatchObject({ name: 'Hendra', theme: 'dark', accent: 'ocean' });
  });
});

describe('tampilan', () => {
  it('ikon dari versi lain tidak membuat formulir ubah macet', () => {
    const h = actions.addHabit({ ...base, name: 'Roket', icon: 'roket-baru' });
    render(<HabitForm habit={h} onClose={() => undefined} />);
    expect(screen.getByLabelText('Ikon khusus')).toBeTruthy();
  });
  it('timer untuk satuan "Jam" tercatat dalam jam', () => {
    const h = actions.addHabit({ ...base, name: 'Belajar', unit: ' Jam ', target: 2 });
    expect(fromMinutes(h, 30)).toBe(0.5);
    expect(fromMinutes({ ...h, unit: 'menit' }, 30)).toBe(30);
  });
  it('tanggal lampau tidak disebut hari ini', () => {
    const past = addDays(T, -3);
    const h = actions.addHabit({ ...base, name: 'Rokok', kind: 'avoid', target: 1 });
    const { rerender } = render(<HabitRow habit={h} value={0} done date={past} onEdit={() => undefined} />);
    expect(screen.getByText('Bersih hari itu')).toBeTruthy();
    rerender(<HabitRow habit={h} value={0} done date={T} onEdit={() => undefined} />);
    expect(screen.getByText('Bersih hari ini')).toBeTruthy();
    render(<DayNoteCard date={past} />);
    expect(screen.queryByLabelText('Suasana hati hari ini')).toBeNull();
  });
  it('mengganti jenis kebiasaan yang punya riwayat diberi peringatan; tahun salah ketik ditolak', () => {
    const h = actions.addHabit({ ...base, name: 'Kopi' });
    actions.setValue(h.id, T, 8);
    render(<HabitForm habit={h} onClose={() => undefined} />);
    expect(screen.queryByRole('note')).toBeNull();
    fireEvent.click(screen.getByText('Hindari kebiasaan'));
    expect(screen.getByRole('note').textContent).toMatch(/dibaca sebagai kejadian/);
    fireEvent.change(screen.getByLabelText('Mulai tanggal'), { target: { value: '0202-12-01' } });
    fireEvent.click(screen.getByText('Simpan'));
    expect(screen.getByRole('alert').textContent).toMatch(/Tanggal mulai/);
  });
});

describe('kunci', () => {
  const hide = (v: 'hidden' | 'visible') => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(v);
    document.dispatchEvent(new Event('visibilitychange'));
  };
  afterEach(() => vi.restoreAllMocks());
  it('dialog sidik jari yang menyembunyikan aplikasi tidak mengunci lagi sesudahnya', async () => {
    actions.setSettings({ lock: await makeLock('1234', 0, true) });
    const stop = startLockWatch();
    lockNow();
    hide('hidden');
    expect(await unlockWithPin('1234')).toBe('ok'); // sama dengan hasil sidik jari
    hide('visible');
    expect(isLocked()).toBe(false);
    hide('hidden');
    hide('visible');
    expect(isLocked()).toBe(true);
    await unlockWithPin('1234');
    stop();
  });
  it('Enter dua kali cepat dihitung satu percobaan', async () => {
    actions.setSettings({ lock: await makeLock('1234', 0, false) });
    lockNow();
    render(<LockScreen />);
    fireEvent.change(screen.getByLabelText('PIN'), { target: { value: '9999' } });
    const form = screen.getByText('Buka').closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/PIN salah/));
    await new Promise((r) => setTimeout(r, 300));
    expect(JSON.parse(localStorage.getItem('habit-tracker:pin-tries')!).tries).toBe(1);
    await act(async () => { await unlockWithPin('1234'); });
  });
});

describe('pengingat', () => {
  it('tombol Selesai yang ditekan lewat tengah malam mengisi hari pengingatnya', () => {
    const at = (s: string) => new Date(s);
    expect(reminderDay({ time: '21:00' }, at('2026-12-24T00:30:00'))).toBe('2026-12-23');
    expect(reminderDay({ time: '21:00' }, at('2026-12-24T21:00:01'))).toBe('2026-12-24');
    expect(reminderDay({ date: '2026-12-22' }, at('2026-12-24T08:00:00'))).toBe('2026-12-22');
    expect(reminderDay(undefined, at('2026-12-24T08:00:00'))).toBe('2026-12-24');
  });
  it('kebiasaan yang sudah diarsipkan tidak ikut dicentang dari notifikasi lama', () => {
    initReminderActions(actions);
    const h = actions.addHabit({ ...base, name: 'Air' });
    actions.updateHabit(h.id, { archived: true });
    handleReminderAction('done', h.id);
    expect(actions.valueOf(h.id, T)).toBe(0);
  });
  it('desktop: pengingat yang jatuh saat komputer tidur atau saat jadwal disusun ulang tetap muncul sekali', async () => {
    const shown: string[] = [];
    class N { static permission = 'granted'; onclick = null; constructor(t: string) { shown.push(t); } }
    vi.stubGlobal('Notification', N);
    vi.useFakeTimers({ now: new Date(`${T}T06:50:00`) });
    actions.setSettings({ reminders: true });
    actions.addHabit({ ...base, name: 'Air', reminder: '07:00', reminders: ['07:00'] });
    await scheduleNotifications(getState());
    vi.setSystemTime(new Date(`${T}T07:20:00`)); // komputer tidur: penghitung waktu tidak maju
    await scheduleNotifications(getState()); // perubahan data menyusun ulang jadwal
    expect(shown).toEqual(['Air']);
    actions.addHabit({ ...base, name: 'Baca', reminder: '07:10', reminders: ['07:10'] });
    vi.setSystemTime(new Date(`${T}T07:21:00`));
    await scheduleNotifications(getState());
    expect(shown).toEqual(['Air']); // jam lampau yang baru ditambahkan tidak langsung berbunyi
    actions.addHabit({ ...base, name: 'Jalan', reminder: '08:00', reminders: ['08:00'] });
    await scheduleNotifications(getState());
    vi.advanceTimersByTime(40 * 60_000);
    expect(shown).toEqual(['Air', 'Jalan']);
    vi.clearAllTimers();
  });
});
