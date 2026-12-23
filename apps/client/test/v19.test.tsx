import { SKIP_VALUE, addDays, habitStreak, indexCheckIns, today } from '@habit/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HabitForm } from '../src/components/HabitForm';
import { closeTopLayer } from '../src/components/Modal';
import { YearStory } from '../src/components/YearRecap';
import { endHoliday, isPaused, pauseHabit, resumeHabit, startHoliday } from '../src/lib/checkin';
import { cleanCue, nextLine } from '../src/lib/format';
import { reminderBody } from '../src/lib/platform';
import { actions, getState, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -40), target: 1 };
const val = (id: string, d = T) => actions.valueOf(id, d);

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('jeda satu kebiasaan', () => {
  it('menandai dilewati, streak utuh, dan bisa dilanjutkan', () => {
    const a = actions.addHabit({ ...base, name: 'A' });
    const b = actions.addHabit({ ...base, name: 'B' });
    for (let i = 1; i <= 5; i++) actions.setValue(a.id, addDays(T, -i), 1);
    pauseHabit(a, addDays(T, 6));
    expect([val(a.id), val(a.id, addDays(T, 6)), val(a.id, addDays(T, 7)), val(b.id)]).toEqual([SKIP_VALUE, SKIP_VALUE, 0, 0]);
    expect(isPaused(getState().habits[a.id]!)).toBe(true);
    expect(habitStreak(getState().habits[a.id]!, indexCheckIns(Object.values(getState().checkins)), T).current).toBe(5);
    resumeHabit(a);
    expect([val(a.id), val(a.id, addDays(T, 6)), getState().habits[a.id]!.pausedUntil]).toEqual([0, 0, undefined]);
  });
  it('hari yang sudah terisi tidak ditimpa, dan jeda ulang yang lebih pendek melepas sisanya', () => {
    const a = actions.addHabit({ ...base, name: 'A' });
    actions.setValue(a.id, T, 1);
    pauseHabit(a, addDays(T, 10));
    pauseHabit(getState().habits[a.id]!, addDays(T, 2));
    expect([val(a.id), val(a.id, addDays(T, 2)), val(a.id, addDays(T, 3))]).toEqual([1, SKIP_VALUE, 0]);
  });
  it('libur dan jeda tidak saling membatalkan', () => {
    const a = actions.addHabit({ ...base, name: 'A' });
    const b = actions.addHabit({ ...base, name: 'B' });
    pauseHabit(a, addDays(T, 5));
    startHoliday(T, addDays(T, 2));
    endHoliday();
    expect([val(a.id), val(b.id)]).toEqual([SKIP_VALUE, 0]);
    startHoliday(T, addDays(T, 2));
    resumeHabit(a);
    expect([val(a.id), val(a.id, addDays(T, 3))]).toEqual([SKIP_VALUE, 0]);
  });
  it('lewat menu baris: Jeda, lalu Lanjutkan', () => {
    const a = actions.addHabit({ ...base, name: 'Lari' });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Lari' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Jeda…' }));
    const dlg = screen.getByRole('dialog', { name: 'Jeda Lari' });
    fireEvent.click(within(dlg).getByRole('button', { name: '3 hari' }));
    fireEvent.submit(dlg.querySelector('form')!);
    expect(getState().habits[a.id]!.pausedUntil).toBe(addDays(T, 2));
    expect(document.querySelector('.habit-sub')!.textContent).toContain('Dijeda sampai');
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Lari' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Lanjutkan sekarang' }));
    expect(val(a.id)).toBe(0);
  });
});

describe('rutinitas', () => {
  it('berurutan, bisa ditunda, dibatalkan, dan ditutup dengan tombol Kembali', () => {
    const a = actions.addHabit({ ...base, name: 'Minum', target: 3, unit: 'gelas' });
    const b = actions.addHabit({ ...base, name: 'Lari', cue: 'bangun tidur' });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Mulai rutinitas pagi' }));
    const dlg = screen.getByRole('dialog', { name: 'Rutinitas pagi' });
    const press = (name: string | RegExp) => fireEvent.click(within(dlg).getByRole('button', { name }));
    press('+1 gelas');
    expect(val(a.id)).toBe(1);
    expect(within(dlg).getByRole('heading').textContent).toBe('Minum');
    press('Selesai');
    expect(val(a.id)).toBe(3);
    expect(within(dlg).getByRole('heading').textContent).toBe('Lari');
    expect(within(dlg).getByText(/Setelah bangun tidur/)).toBeTruthy();
    press('Nanti saja');
    expect(within(dlg).getByRole('heading').textContent).toBe('1 dari 2 selesai');
    press('Kerjakan');
    press('Kembali');
    press('Batalkan');
    expect(val(a.id)).toBe(0);
    expect(val(b.id)).toBe(0);
    act(() => { closeTopLayer(); });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  it('tidak ditawarkan bila hanya satu yang tersisa', () => {
    actions.addHabit({ ...base, name: 'Satu' });
    actions.addHabit({ ...base, name: 'Hindari', kind: 'avoid' });
    render(<App />);
    expect(screen.queryByRole('button', { name: /Mulai rutinitas/ })).toBeNull();
  });
});

describe('pemicu', () => {
  it('disimpan dari formulir, tampil di baris dan pengingat', () => {
    const h = actions.addHabit({ ...base, name: 'Vitamin' });
    const { unmount } = render(<HabitForm habit={h} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Pemicu, setelah'), { target: { value: ' Setelah sarapan ' } });
    fireEvent.submit(document.querySelector('#habit-form')!);
    unmount();
    const saved = getState().habits[h.id]!;
    expect(saved.cue).toBe('sarapan');
    expect(reminderBody(saved)).toBe('Setelah sarapan. Belum dicentang hari ini.');
    render(<App />);
    expect(screen.getByText('Setelah sarapan')).toBeTruthy();
  });
  it('merapikan teks', () => {
    expect(cleanCue('setelahnya makan')).toBe('setelahnya makan');
    expect(nextLine({ name: 'Lari', reminder: '07:00' }, 3)).toBe('Berikutnya: Lari, 07:00');
    expect(nextLine(undefined, 0)).toBe('Tidak ada kebiasaan terjadwal.');
  });
});

describe('tab di alamat', () => {
  it('membuka tab dari alamat dan berpindah saat alamat berubah', async () => {
    location.hash = '#pengaturan/akun';
    render(<App />);
    expect(await screen.findByText('Akun & sinkronisasi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lainnya' }));
    expect(location.hash).toBe('#pengaturan/lainnya');
    expect(screen.getByText('Kunci aplikasi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Hanya di perangkat ini/ }));
    expect(await screen.findByText('Akun & sinkronisasi')).toBeTruthy();
  });
});

describe('rekap tahun', () => {
  it('menampilkan jumlah tahun itu dan menandai sudah dilihat', () => {
    const y = Number(T.slice(0, 4)) - 1;
    const h = actions.addHabit({ ...base, name: 'Lari', startDate: `${y}-03-01` });
    actions.setMany(Array.from({ length: 12 }, (_, i) => ({ habitId: h.id, date: addDays(`${y}-03-01`, i), value: 1 })));
    const onClose = vi.fn();
    render(<YearStory year={y} onClose={onClose} />);
    expect(screen.getByRole('dialog', { name: `Rekap ${y}` })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Kartu berikutnya' }));
    expect(screen.getByText('Bulan terbaik: Maret')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tutup rekap' }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem('habit-tracker:year-seen')).toBe(String(y));
  });
});
