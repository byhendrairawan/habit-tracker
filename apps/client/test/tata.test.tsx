import { addDays, monthStart, today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { SIDE_PANE } from '../src/lib/hooks';
import { actions, getState, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -60), target: 1 };
const media = (...on: string[]) => { window.matchMedia = vi.fn((q: string) => ({ matches: on.includes(q), media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })) as never; };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  media();
  actions.setSettings({ onboarded: true });
});

describe('layar Bulan', () => {
  it('kotak di tabel mengisi dan mengosongkan hari itu', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    location.hash = '#bulan';
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Tabel bulan' });
    const now = () => table.querySelector<HTMLElement>('.ce.now')!;
    fireEvent.click(now());
    expect(actions.valueOf(h.id, T)).toBe(1);
    await waitFor(() => expect(now().classList.contains('y')).toBe(true));
    fireEvent.click(now());
    expect(actions.valueOf(h.id, T)).toBe(0);
  });

  it('minggu dalam sebulan mencakup semua tanggal, dan hari mendatang tidak bisa diisi', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    location.hash = '#bulan';
    render(<App />);
    const table = await screen.findByRole('region', { name: 'Tabel bulan' });
    const cells = [...table.querySelectorAll<HTMLButtonElement>('.ce')];
    const next = addDays(monthStart(T), 31);
    expect(cells).toHaveLength(Number(addDays(monthStart(next), -1).slice(8)));
    expect(cells.slice(Number(T.slice(8))).every((c) => c.disabled)).toBe(true);
  });
});

describe('rincian', () => {
  it('di HP terbuka dari kartu sebagai halaman, dan bisa mencatat dari sana', async () => {
    const h = actions.addHabit({ ...base, name: 'Air', target: 8, unit: 'gelas' });
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rincian Air' }));
    const page = await screen.findByRole('dialog', { name: 'Air' });
    fireEvent.click(within(page).getByRole('button', { name: /^Tambah 1 gelas/ }));
    expect(actions.valueOf(h.id, T)).toBe(1);
    expect(within(page).getByText('Hari ini: 1/8 gelas')).toBeTruthy();
  });

  it('di layar lebar tampil di kolom kanan dan mengikuti kartu yang dipilih', async () => {
    media(SIDE_PANE);
    actions.addHabit({ ...base, name: 'Air' });
    actions.addHabit({ ...base, name: 'Baca' });
    render(<App />);
    const side = await screen.findByRole('complementary', { name: 'Kalender dan rincian' });
    expect(within(side).getByText('Air')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Rincian Baca' }));
    expect(await within(side).findByText('Baca')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it('lonceng menghitung yang perlu perhatian dan berkurang setelah ditutup', async () => {
  actions.addHabit({ ...base, name: 'Air', reminder: '07:00' });
  render(<App />);
  const bell = () => screen.getAllByRole('button', { name: /^Perlu perhatian/ })[0]!;
  const count = () => Number(/(\d+) hal/.exec(bell().getAttribute('aria-label') ?? bell().textContent ?? '')?.[1] ?? bell().textContent?.match(/\d+/)?.[0] ?? 0);
  const start = count();
  expect(start).toBeGreaterThan(0);
  fireEvent.click(bell());
  fireEvent.click(within(await screen.findByRole('dialog', { name: 'Perlu perhatian' })).getByRole('button', { name: 'Sembunyikan keterangan pengingat' }));
  await waitFor(() => expect(count()).toBe(start - 1));
});

it('tampilan bulan yang lama tersimpan dibaca sebagai harian', async () => {
  actions.addHabit({ ...base, name: 'Air' });
  act(() => actions.setSettings({ todayView: 'month' }));
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Tandai Air selesai' })).toBeTruthy();
  expect(getState().settings.todayView).toBe('month');
});
