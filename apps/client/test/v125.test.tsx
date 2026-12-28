import { type Habit, addDays, checkInId, fastDebt, today } from '@habit/core';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DayDetail } from '../src/components/DayDetail';
import { HabitForm } from '../src/components/HabitForm';
import { backupDue } from '../src/lib/backup';
import { indexOf } from '../src/lib/data';
import { guessIcon } from '../src/lib/importer';
import { lazyPart } from '../src/lib/parts';
import { currentRamadan, ramadanStage, saveRamadan } from '../src/lib/ramadan';
import { actions, getState, resetStore } from '../src/lib/store';
import { applyWidgetPending } from '../src/lib/widget';

const native = vi.hoisted(() => ({ on: false, items: [] as { habitId: string; date: string; one?: boolean }[] }));
vi.mock('@capacitor/core', async (orig) => {
  const m = await orig<typeof import('@capacitor/core')>();
  return {
    ...m,
    Capacitor: { ...m.Capacitor, isNativePlatform: () => native.on, getPlatform: () => 'web', isPluginAvailable: () => false },
    registerPlugin: (name: string) => (name === 'HabitWidget' ? { takePending: async () => ({ items: native.items }), takeShortcut: async () => ({}) } : m.registerPlugin(name)),
  };
});

const T = today();
const base = { icon: 'check', color: '#2563eb', category: '', kind: 'build', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, startDate: addDays(T, -30) } as const;
const add = (over: Partial<Habit> & { name: string }) => actions.addHabit({ ...base, ...over } as never);
const value = (h: Habit) => getState().checkins[checkInId(h.id, T)]?.value ?? 0;

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  native.on = false;
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('Ramadan tahun berikutnya', () => {
  const lama = '2026-02-18/2026-03-19';
  it('ditawarkan lagi walau tahun lalu sudah diatur', () => {
    expect(ramadanStage(lama, '2026-04-10')?.stage).toBe('after');
    expect(ramadanStage(lama, '2026-08-01')).toBeNull();
    const next = ramadanStage(lama, '2027-01-25');
    expect(next?.stage).toBe('soon');
    expect(next?.r.start.slice(0, 4)).toBe('2027');
  });
  it('setelan lama tetap terbaca sampai Ramadan berikutnya ditawarkan', () => {
    expect(currentRamadan(lama, '2026-08-01')?.start).toBe('2026-02-18');
    expect(currentRamadan(lama, '2027-01-25')).toBeNull();
  });
  it('menyiapkan Ramadan baru tidak menggeser puasa tahun lalu, jadi utangnya tetap terhitung', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 18, 9, 0) });
    saveRamadan({ start: '2026-02-18', end: '2026-03-19', puasa: true, tarawih: false, khatam: 0 }, today());
    const h = Object.values(getState().habits)[0]!;
    for (let i = 0; i < 30; i++) if (i > 2) actions.setValue(h.id, addDays('2026-02-18', i), 1);
    vi.setSystemTime(new Date(2027, 0, 25, 9, 0));
    saveRamadan({ start: '2027-02-08', end: '2027-03-09', puasa: true, tarawih: false, khatam: 0 }, today());
    const puasa = Object.values(getState().habits).filter((x) => x.role === 'puasa');
    expect(puasa.map((x) => x.startDate).sort()).toEqual(['2026-02-18', '2027-02-08']);
    expect(getState().habits[h.id]!.archived).toBe(true);
    expect(fastDebt(Object.values(getState().habits), indexOf(getState().checkins), today(), 0).left).toBe(3);
  });
});

describe('Ketukan dari widget Android', () => {
  it('total mingguan terus bertambah, dan kebiasaan yang diarsipkan dilewati', async () => {
    native.on = true;
    const h = add({ name: 'Lari', frequency: { kind: 'weeklyTotal' }, target: 10, unit: 'km', step: 2 });
    const arsip = add({ name: 'Lama' });
    actions.updateHabit(arsip.id, { archived: true });
    native.items = [{ habitId: h.id, date: T, one: true }];
    await applyWidgetPending();
    const satu = value(h);
    await applyWidgetPending();
    expect(satu).toBeGreaterThan(0);
    expect(value(h)).toBe(satu * 2);
    native.items = [{ habitId: arsip.id, date: T }];
    expect(await applyWidgetPending()).toBe(0);
    expect(value(arsip)).toBe(0);
  });
});

describe('Bagian yang dimuat terpisah', () => {
  it('gagal dimuat: ditutup lagi, dan percobaan berikutnya berhasil', async () => {
    let ok = false;
    const Part = lazyPart<{ onClose: () => void }>(async () => { if (!ok) throw new Error('offline'); return () => <p>Isi dialog</p>; });
    const onClose = vi.fn();
    const r = render(<Part onClose={onClose} />);
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    r.unmount();
    ok = true;
    render(<Part onClose={onClose} />);
    expect(await screen.findByText('Isi dialog')).toBeTruthy();
  });
});

describe('Formulir kebiasaan', () => {
  it('kategori yang diganti nama di pengelola ikut berganti di formulir', async () => {
    const c = Object.values(getState().categories)[0]!;
    render(<HabitForm preset={{ name: 'Uji', category: c.name }} onClose={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: /Lainnya|Detail|opsi/i }));
    fireEvent.click(await screen.findByRole('button', { name: 'Kelola kategori' }));
    actions.updateCategory(c.id, { name: 'Nama Baru' });
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Kategori' })).getByRole('button', { name: 'Tutup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah' }));
    await waitFor(() => expect(Object.values(getState().habits)[0]?.category).toBe('Nama Baru'));
  });
});

describe('Hal kecil', () => {
  it('ikon tebakan tidak terkecoh potongan kata', () => {
    expect(guessIcon('Fix the chair')).not.toBe('water');
    expect(guessIcon('Start early')).not.toBe('art');
    expect(guessIcon('Minum air')).toBe('water');
    expect(guessIcon('Running')).toBe('run');
    expect(guessIcon('Mencuci piring')).toBe('clean');
  });
  it('cadangan otomatis tetap jalan setelah jam perangkat yang terlalu maju dibetulkan', () => {
    const now = Date.now();
    expect(backupDue('weekly', now + 40 * 86_400_000, now)).toBe(true);
    expect(backupDue('weekly', now - 86_400_000, now)).toBe(false);
    expect(backupDue('daily', now + 60_000, now)).toBe(false);
  });
  it('"Buka di Hari Ini" dari rincian tanggal membuka tampilan hari', () => {
    actions.setSettings({ todayView: 'month' });
    render(<DayDetail date={addDays(T, -2)} onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: /Buka di Hari Ini/ }));
    expect(getState().settings.todayView).toBe('day');
    expect(getState().selectedDate).toBe(addDays(T, -2));
  });
});
