import { type Habit, addDays, checkInId, today } from '@habit/core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HabitRow } from '../src/components/HabitRow';
import { HijriLine } from '../src/components/HijriLine';
import { TallyDialog } from '../src/components/TallyDialog';
import { canTally } from '../src/lib/checkin';
import { fastText, hijriLine, hijriText } from '../src/lib/hijri';
import { actions, getState, resetStore } from '../src/lib/store';

const toasts = vi.hoisted(() => [] as { title: string; action?: { label: string; run: () => void } }[]);
vi.mock('../src/lib/toast', async (orig) => {
  const m = await orig<typeof import('../src/lib/toast')>();
  return { ...m, toast: (t: (typeof toasts)[number]) => { toasts.push(t); return m.toast(t as never); } };
});

const T = today();
const base = { icon: 'pray', color: '#14857a', category: '', kind: 'build', frequency: { kind: 'daily' }, target: 100, unit: 'kali', timeOfDay: 'morning', reminder: null, startDate: addDays(T, -10) } as const;
const add = (over: Partial<Habit> & { name: string }) => actions.addHabit({ ...base, ...over } as never);
const value = (h: Habit) => getState().checkins[checkInId(h.id, T)]?.value ?? 0;
const on = { hijri: true, hijriAdjust: 0, sunnah: true };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  toasts.length = 0;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('tanggal Hijriah', () => {
  it('mati sampai dinyalakan, dan ikut tersinkron', () => {
    expect(getState().settings.hijri).toBe(false);
    expect(hijriLine(getState().settings, '2027-01-01', true, 9)).toBeNull();
    actions.setSettings({ hijri: true, hijriAdjust: -1 });
    expect(actions.prefsDoc().data).toMatchObject({ hijri: true, hijriAdjust: -1, sunnah: true });
  });

  it('menulis tanggal dengan nama bulan Indonesia, koreksi menggeser tanggalnya', () => {
    expect(hijriText('2027-01-01')).toBe('23 Rajab 1448 H');
    expect(hijriText('2027-01-01', -1)).toBe('22 Rajab 1448 H');
    expect(hijriText('2027-02-08')).toBe('1 Ramadan 1448 H');
  });

  it('menandai puasa sunnah hari itu, dan sore hari juga puasa besok', () => {
    // Rabu 23 Desember 2026 = 14 Rajab; Kamis 24 Desember = 15 Rajab.
    expect(hijriLine(on, '2026-12-23', true, 9)).toEqual({ date: '14 Rajab 1448 H', today: ['bidh'], tomorrow: [] });
    expect(hijriLine(on, '2026-12-23', true, 17)?.tomorrow).toEqual(['thursday', 'bidh']);
    expect(hijriLine(on, '2026-12-23', false, 17)?.tomorrow).toEqual([]);
    expect(hijriLine({ ...on, sunnah: false }, '2026-12-23', true, 17)).toEqual({ date: '14 Rajab 1448 H', today: [], tomorrow: [] });
    expect(fastText(['thursday', 'bidh'])).toBe('Puasa Kamis & Ayyamul Bidh');
    expect(fastText(['monday'], true)).toBe('Besok puasa Senin');
  });

  it('tampil di Hari Ini hanya bila dinyalakan', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 4, 8, 0) }); // Senin 26 Rajab
    const { rerender } = render(<HijriLine date="2027-01-04" isToday />);
    expect(screen.queryByLabelText('Tanggal Hijriah')).toBeNull();
    act(() => actions.setSettings({ hijri: true }));
    rerender(<HijriLine date="2027-01-04" isToday />);
    expect(screen.getByLabelText('Tanggal Hijriah').textContent).toContain('26 Rajab 1448 H');
    expect(screen.getByText('Puasa Senin')).toBeTruthy();
  });
});

describe('penghitung', () => {
  it('untuk jumlah yang dihitung satu per satu saja', () => {
    const h = (over: Partial<Habit>) => ({ ...base, id: 'x', name: 'x', archived: false, sortOrder: 0, createdAt: 1, updatedAt: 1, deleted: false, ...over }) as Habit;
    expect(canTally(h({}))).toBe(true);
    expect(canTally(h({ target: 8, unit: 'gelas' }))).toBe(true);
    expect(canTally(h({ target: 1 }))).toBe(false);
    expect(canTally(h({ target: 30, unit: 'menit' }))).toBe(false);
    expect(canTally(h({ kind: 'avoid' }))).toBe(false);
    expect(canTally(h({ target: 8000, unit: 'langkah', health: 'steps' }))).toBe(false);
    expect(canTally(h({ frequency: { kind: 'weeklyTotal' } }))).toBe(false);
    expect(canTally(h({ target: 5, steps: [1, 2, 3, 4, 5].map((k) => ({ k, text: `L${k}` })) }))).toBe(false);
  });

  it('menyimpan setelah jeda, langsung saat target tercapai, dan saat ditutup', () => {
    vi.useFakeTimers();
    const habit = { ...base, id: 'z', name: 'Zikir', target: 3 } as unknown as Habit;
    const onSave = vi.fn(), onReach = vi.fn(), onClose = vi.fn();
    render(<TallyDialog habit={habit} start={0} onSave={onSave} onReach={onReach} onClose={onClose} />);
    const pad = screen.getByRole('button', { name: /Tambah satu/ });
    fireEvent.click(pad);
    fireEvent.click(pad);
    expect(onSave).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(800); });
    expect(onSave).toHaveBeenLastCalledWith(2);
    fireEvent.click(pad);
    expect(onSave).toHaveBeenLastCalledWith(3);
    expect(onReach).toHaveBeenCalledTimes(1);
    fireEvent.click(pad);
    fireEvent.click(pad); // lewat target tetap dihitung, tanpa perayaan kedua
    expect(onReach).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(onSave).toHaveBeenLastCalledWith(5);
    expect(onClose).toHaveBeenCalledWith(5);
  });

  it('keyboard: Spasi menambah satu kali, Backspace mengurangi, tidak di bawah nol', () => {
    const habit = { ...base, id: 'z', name: 'Zikir', target: 33 } as unknown as Habit;
    const onClose = vi.fn();
    render(<TallyDialog habit={habit} start={1} onSave={() => {}} onReach={() => {}} onClose={onClose} />);
    const pad = screen.getByRole('button', { name: /Tambah satu/ });
    expect(document.activeElement).toBe(pad);
    fireEvent.keyDown(pad, { key: ' ' });
    fireEvent.keyUp(pad, { key: ' ' });
    fireEvent.keyDown(pad, { key: 'Enter' });
    expect(pad.getAttribute('aria-label')).toContain('3 dari 33');
    for (let i = 0; i < 5; i++) fireEvent.keyDown(pad, { key: 'Backspace' });
    expect(pad.getAttribute('aria-label')).toContain('0 dari 33');
    expect(screen.getByRole('button', { name: 'Kurangi satu' })).toHaveProperty('disabled', true);
  });

  it('putaran dan pilihan getar tersimpan di perangkat ini', () => {
    const habit = { ...base, id: 'z', name: 'Zikir', target: 100 } as unknown as Habit;
    render(<TallyDialog habit={habit} start={34} onSave={() => {}} onReach={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Tiap 33' }));
    expect(getState().settings.tallyRound).toBe(33);
    expect(actions.prefsDoc().data.tallyRound).toBeUndefined();
    expect(screen.getByText('Putaran 2 · 1/33')).toBeTruthy();
  });

  it('dibuka dari menu kebiasaan; menutupnya memberi Urungkan ke hitungan awal', async () => {
    const h = add({ name: 'Zikir pagi' });
    actions.setValue(h.id, T, 10);
    render(<ul><HabitRow habit={getState().habits[h.id]!} value={10} done={false} date={T} onEdit={() => {}} /></ul>);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Zikir pagi' }));
    fireEvent.click(screen.getByRole('menuitem', { name: /Penghitung/ }));
    const pad = await screen.findByRole('button', { name: /Tambah satu/ });
    for (let i = 0; i < 5; i++) fireEvent.click(pad);
    await act(() => new Promise((r) => setTimeout(r, 800)));
    expect(value(h)).toBe(15);
    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(screen.queryByRole('button', { name: /Tambah satu/ })).toBeNull();
    const t = toasts.at(-1)!;
    expect(t.title).toBe('Zikir pagi: 15/100 kali');
    act(() => t.action!.run());
    expect(value(h)).toBe(10);
  });

  it('tidak ditawarkan untuk kebiasaan sekali centang atau bersatuan waktu', () => {
    const a = add({ name: 'Tidur siang', target: 1 });
    const b = add({ name: 'Baca', target: 20, unit: 'menit' });
    for (const h of [a, b]) {
      const { unmount } = render(<ul><HabitRow habit={h} value={0} done={false} date={T} onEdit={() => {}} /></ul>);
      fireEvent.click(screen.getByRole('button', { name: `Pilihan untuk ${h.name}` }));
      expect(screen.queryByRole('menuitem', { name: /Penghitung/ })).toBeNull();
      unmount();
    }
  });
});
