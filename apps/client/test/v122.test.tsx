import { addDays, today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ActivityCalendar, WeekBars, heatLevel } from '../src/components/Charts';
import { SHORT_SCREEN } from '../src/lib/hooks';
import { actions, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2563eb', category: '', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -20) };
const weekly = { kind: 'perWeek' as const, times: 3 };
const open = (hash = '') => { location.hash = hash; return render(<App />); };
const media = (...on: string[]) => { window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: on.includes(q), media: q, addEventListener() {}, removeEventListener() {} })); };
const hero = () => document.querySelector('.hero')!;

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  media();
});

describe('Hari Ini: kebiasaan fleksibel', () => {
  it('tidak menahan hari sempurna dan tetap terlihat saat yang selesai dilipat', async () => {
    const air = actions.addHabit({ ...base, name: 'Air' });
    actions.addHabit({ ...base, name: 'Lari', frequency: weekly });
    open();
    // Keterangannya ada di kartu, dan dibacakan pembaca layar bersama tombolnya.
    expect(await screen.findByRole('button', { name: 'Tandai Lari selesai', description: '3× per minggu, fleksibel' })).toBeTruthy();
    expect(hero().textContent).toContain('0 dari 1 kebiasaan');
    act(() => actions.setValue(air.id, T, 1));
    expect(hero().textContent).toContain('Hari sempurna');
    expect(screen.getByRole('button', { name: /1 kebiasaan sudah beres/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tandai Lari selesai' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /2 kebiasaan sudah beres/ })).toBeTruthy());
  });
  it('hanya ada yang fleksibel: tidak tertulis 0 dari 0', async () => {
    actions.addHabit({ ...base, name: 'Lari', frequency: weekly });
    open();
    await screen.findByRole('button', { name: 'Tandai Lari selesai' });
    expect(hero().textContent).toContain('Tidak ada yang wajib');
    expect(document.body.textContent).not.toMatch(/0 dari 0|0\/0/);
  });
});

describe('Yang dihindari hari ini', () => {
  it('perisai bergaris putus-putus di tampilan Hari dan Minggu', async () => {
    actions.addHabit({ ...base, name: 'Rokok', kind: 'avoid' });
    open();
    await screen.findByRole('button', { name: 'Catat kejadian Rokok' });
    expect(document.querySelector('.check-btn.clean.open')).toBeTruthy();
    act(() => actions.setSettings({ todayView: 'week' }));
    const cell = await screen.findByRole('button', { name: /^Rokok, .*bersih sejauh ini$/ });
    expect(cell.className).toContain('pending');
    expect(cell.querySelector('svg')).toBeTruthy();
  });
});

describe('Layar kecil', () => {
  it('HP: catatan minggu ini hanya di Progres', async () => {
    media('(max-width: 759px)');
    actions.addHabit({ ...base, name: 'Air' });
    open();
    await screen.findByRole('button', { name: 'Tandai Air selesai' });
    expect(screen.queryByText('Catatan minggu ini')).toBeNull();
  });
  it('HP mendatar: ringkasan pindah ke kolom kanan, pilihan tampilan ada di menu', async () => {
    media(SHORT_SCREEN);
    actions.addHabit({ ...base, name: 'Air' });
    open();
    await screen.findByRole('button', { name: 'Tandai Air selesai' });
    const side = document.querySelector<HTMLElement>('.today-side')!;
    expect(side.querySelector('.hero')).toBeTruthy();
    expect(document.querySelectorAll('.hero')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan layar Hari Ini' }));
    expect(screen.getByRole('menuitem', { name: 'Lihat seminggu' })).toBeTruthy();
    // Nama tombol tetap terbaca walau hanya ikonnya yang tampil.
    expect(screen.getByRole('button', { name: 'Hari Ini' })).toBeTruthy();
  });
});

describe('Grafik', () => {
  const d = (done: number, due: number, date = T) => ({ date, due, done });
  it('75% ke atas punya warna sendiri', () => {
    expect([d(0, 0), d(0, 4), d(1, 4), d(2, 4), d(3, 4), d(4, 4)].map(heatLevel)).toEqual([0, 1, 2, 3, 4, 5]);
  });
  it('batang 7 hari menulis persentasenya', () => {
    render(<WeekBars data={[d(1, 2, addDays(T, -2)), d(0, 0, addDays(T, -1)), d(2, 3)]} />);
    expect([...document.querySelectorAll('.bar-num')].map((x) => x.textContent)).toEqual(['50%', '–', '67%']);
  });
  it('"Riwayat" sampai datanya genap setahun', () => {
    const year = (used: number) => Array.from({ length: 370 }, (_, i) => d(0, i >= 370 - used ? 1 : 0, addDays(T, i - 369)));
    const { rerender } = render(<ActivityCalendar data={year(120)} todayKey={T} />);
    expect(screen.getByRole('button', { name: 'Riwayat' })).toBeTruthy();
    rerender(<ActivityCalendar data={year(366)} todayKey={T} />);
    expect(screen.getByRole('button', { name: 'Tahun' })).toBeTruthy();
  });
  it('per kategori menyebut yang naik dan yang turun', async () => {
    const naik = actions.addHabit({ ...base, name: 'Lari', category: 'Olahraga' });
    const turun = actions.addHabit({ ...base, name: 'Sayur', category: 'Kesehatan' });
    for (let i = 1; i <= 6; i++) actions.setValue(naik.id, addDays(T, -i), 1);
    for (let i = 8; i <= 13; i++) actions.setValue(turun.id, addDays(T, -i), 1);
    open('#progres/grafik');
    const text = (await waitFor(() => { const e = document.querySelector('.cat-insight'); expect(e).toBeTruthy(); return e!; })).textContent!;
    expect(text).toMatch(/^Olahraga naik \d+ poin, Kesehatan turun \d+ poin dibanding 7 hari sebelumnya\.$/);
    expect(document.querySelector('.delta.down')!.textContent).toMatch(/^−\d+ poin minggu ini$/);
  });
});
