import { addDays, today } from '@habit/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { AimCard } from '../src/components/AimCard';
import { HabitForm } from '../src/components/HabitForm';
import { stepFor } from '../src/lib/checkin';
import { shiftMonth, shortDate } from '../src/lib/format';
import { handleReminderAction, initReminderActions } from '../src/lib/platform';
import { actions, getState, resetStore, setState } from '../src/lib/store';

const T = today();
const base = { icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -60), target: 1 };
const tasks = () => Object.values(getState().tasks).filter((t) => !t.deleted);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const key = (k: string) => fireEvent.keyDown(window, { key: k });

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('tugas berulang dan langkah', () => {
  it('dibuat dari dialog, juga saat belum ada kebiasaan', () => {
    render(<App />);
    fireEvent.click(screen.getByLabelText('Tambah tugas'));
    type('Tugas', 'Bersihkan kamar');
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'day' } });
    type('Langkah baru', 'Sapu');
    fireEvent.click(screen.getByText('Tambah langkah'));
    type('Langkah baru', 'Pel'); // belum ditekan Tambah langkah: tetap ikut tersimpan
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Tambah'));
    expect(tasks()).toMatchObject([{ text: 'Bersihkan kamar', date: T, repeat: { every: 'day', from: T }, steps: [{ text: 'Sapu', done: false }, { text: 'Pel', done: false }] }]);
    expect(screen.getByText('Tiap hari')).toBeTruthy();
  });
  it('mencentang membuat giliran berikutnya dengan langkah kosong, membatalkan menghapusnya', () => {
    actions.addTask('Siram tanaman', T, undefined, { repeat: { every: 'day', from: T }, steps: [{ text: 'Depan', done: false }] });
    render(<App />);
    fireEvent.click(screen.getByLabelText('0 dari 1 langkah Siram tanaman'));
    fireEvent.click(screen.getByLabelText('Depan'));
    expect(screen.getByLabelText('1 dari 1 langkah Siram tanaman')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Tandai tugas Siram tanaman selesai'));
    expect(tasks().map((t) => [t.date, !!t.doneOn, t.steps![0]!.done]).sort()).toEqual([[T, true, true], [addDays(T, 1), false, false]]);
    fireEvent.click(screen.getByLabelText('Batalkan tugas Siram tanaman'));
    expect(tasks()).toMatchObject([{ date: T }]);
  });
  it('tombol Selesai di notifikasi mencentang tugas', () => {
    const x = actions.addTask('Telepon ibu', T, '09:00')!;
    initReminderActions(actions);
    handleReminderAction('done', `task:${x.id}`);
    expect(tasks()[0]!.doneOn).toBe(T);
  });
});

describe('jumlah sekali ketuk dan sasaran', () => {
  it('langkah bawaan mengikuti besar target, dan bisa diatur sendiri', () => {
    expect([stepFor({ target: 1 }), stepFor({ target: 8 }), stepFor({ target: 30 }), stepFor({ target: 2000 }), stepFor({ target: 2000, step: 300 })]).toEqual([1, 1, 5, 250, 300]);
  });
  it('disimpan dari formulir dan dilepas lagi', () => {
    const h = actions.addHabit({ ...base, name: 'Baca', target: 20, unit: 'halaman' });
    const { unmount } = render(<HabitForm habit={h} onClose={() => {}} />);
    type('Jumlah sekali ketuk', '4');
    fireEvent.click(screen.getByLabelText('Pasang sasaran total'));
    type('Jumlah sasaran', '1000');
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().habits[h.id]).toMatchObject({ step: 4, aim: { total: 1000, from: T } });
    unmount();
    render(<HabitForm habit={getState().habits[h.id]} onClose={() => {}} />);
    fireEvent.click(screen.getByLabelText('Pasang sasaran total'));
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().habits[h.id]!.aim).toBeUndefined();
  });
  it('kartu sasaran menyebut yang terkumpul dan yang dibutuhkan', () => {
    const h = actions.addHabit({ ...base, name: 'Baca', target: 10, unit: 'halaman', aim: { total: 100, from: addDays(T, -9), by: addDays(T, 9) } });
    for (let n = 0; n < 5; n++) actions.setValue(h.id, addDays(T, -n), 10);
    render(<AimCard habits={[getState().habits[h.id]!]} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('50');
    expect(screen.getByText(/^Butuh 5 halaman per hari/)).toBeTruthy();
  });
  it('angka di formulir bisa dikosongkan sebelum diketik ulang', () => {
    const h = actions.addHabit({ ...base, name: 'Baca', goalDays: 30 });
    render(<HabitForm habit={h} onClose={() => {}} />);
    const el = screen.getByLabelText('Lama tantangan (hari)') as HTMLInputElement;
    fireEvent.change(el, { target: { value: '' } });
    expect(el.value).toBe('');
    fireEvent.change(el, { target: { value: '66' } });
    fireEvent.blur(el);
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().habits[h.id]!.goalDays).toBe(66);
  });
});

describe('tampilan bulan', () => {
  it('menandai hari dan membuka hari yang diketuk', async () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    const first = `${shiftMonth(T, -1).slice(0, 7)}-10`;
    actions.setValue(h.id, first, 1);
    actions.updateHabit(h.id, { startDate: addDays(first, -5) });
    render(<App />);
    fireEvent.click(screen.getAllByRole('button', { name: 'Bulan' })[0]!);
    await screen.findByRole('region', { name: 'Tabel bulan' });
    act(() => { key('ArrowLeft'); });
    const cell = screen.getByLabelText(new RegExp(`${shortDate(first)}, 1 dari 1 kebiasaan selesai`));
    fireEvent.click(cell);
    expect(getState().selectedDate).toBe(first);
    expect(getState().settings.todayView).toBe('day');
  });
  it('panah menggeser tujuh hari di tampilan minggu, satu hari di tampilan hari', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    render(<App />);
    act(() => { key('ArrowLeft'); });
    expect(getState().selectedDate).toBe(addDays(T, -1));
    act(() => { setState({ selectedDate: T }, false); actions.setSettings({ todayView: 'week' }); });
    act(() => { key('ArrowLeft'); });
    expect(getState().selectedDate).toBe(addDays(T, -7));
  });
  it('geser bulan berhenti di akhir bulan yang lebih pendek', () => {
    expect([shiftMonth('2027-01-31', 1), shiftMonth('2026-12-24', 1), shiftMonth('2027-01-05', -1)]).toEqual(['2027-02-28', '2027-01-24', '2026-12-05']);
  });
});
