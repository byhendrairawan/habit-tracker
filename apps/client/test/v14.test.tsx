import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { addDays, lastWeekStart, today } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { flameTier } from '../src/components/Flame';
import { RecapStory } from '../src/components/Recap';
import { celebrate } from '../src/lib/platform';
import { skyAt } from '../src/lib/sky';
import { actions, getState, resetStore } from '../src/lib/store';

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

const T = today();
function seed(days = 12) {
  const h = actions.addHabit({ name: 'Baca', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'evening', reminder: null, startDate: addDays(T, -days) });
  const w = actions.addHabit({ name: 'Jalan', icon: 'walk', color: '#2a8a7a', frequency: { kind: 'daily' }, target: 20, unit: 'menit', timeOfDay: 'morning', reminder: null, startDate: addDays(T, -days) });
  for (let i = 1; i <= days; i++) actions.setValue(h.id, addDays(T, -i), 1);
  return { h, w };
}

describe('langit & api', () => {
  it('fase langit mengikuti jam', () => {
    expect([5, 10, 11, 14, 15, 17, 18, 23, 2].map(skyAt)).toEqual(['dawn', 'dawn', 'day', 'day', 'dusk', 'dusk', 'night', 'night', 'night']);
  });
  it('api berevolusi sesuai streak', () => {
    expect([0, 1, 6, 7, 29, 30, 99, 100].map(flameTier)).toEqual(['out', 'lit', 'lit', 'big', 'big', 'gold', 'gold', 'blue']);
  });
});

describe('Hari Ini', () => {
  it('hero memakai suasana langit, kebun menampilkan tanaman, baris terisi sesuai progres', () => {
    const { w } = seed();
    act(() => actions.setValue(w.id, T, 10));
    const { container } = render(<App />);
    expect(container.querySelector('.hero')?.getAttribute('data-sky')).toBe(skyAt(new Date().getHours()));
    expect(container.querySelector('.sky-art')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: /Baca: Semak/ }).length).toBeGreaterThan(0);
    const row = [...container.querySelectorAll<HTMLElement>('.habit-row')].find((r) => r.textContent?.includes('Jalan'))!;
    expect(row.style.getPropertyValue('--fill')).toBe('50%');
  });

  it('timer membuka mode fokus layar penuh', () => {
    seed();
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Mulai timer Jalan' }));
    const dlg = screen.getByRole('dialog', { name: 'Mode fokus · Jalan' });
    expect(within(dlg).getByRole('button', { name: /Mulai/ })).toBeTruthy();
    expect(within(dlg).getByRole('button', { name: 'Suara hujan lembut' })).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tanaman yang naik tahap dirayakan', () => {
    const h = actions.addHabit({ name: 'Air', icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, startDate: addDays(T, -3) });
    actions.addHabit({ name: 'Lain', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, startDate: T });
    for (let i = 1; i <= 3; i++) actions.setValue(h.id, addDays(T, -i), 1);
    render(<App />);
    act(() => { actions.toggle(h.id, T); celebrate(h.id, T); });
    expect(screen.getByText('Air tumbuh jadi bibit')).toBeTruthy();
  });
});

describe('Kebiasaan', () => {
  it('kartu menampilkan chip jadwal dan 7 titik', async () => {
    seed();
    location.hash = '#kebiasaan';
    const { container } = render(<App />);
    await screen.findByText('20 menit');
    const dots = container.querySelectorAll('.week-dots');
    expect(dots).toHaveLength(2);
    expect(dots[0]!.querySelectorAll('.wd')).toHaveLength(7);
    expect(screen.getAllByText('Setiap hari').length).toBeGreaterThan(0);
    expect(screen.getByText('20 menit')).toBeTruthy();
  });
});

describe('Progres', () => {
  it('tab, medali, kalender bulanan dengan detail hari', async () => {
    seed();
    location.hash = '#progres/lencana';
    render(<App />);
    expect(await screen.findByRole('navigation', { name: 'Bagian progres' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Medali perunggu: Langkah pertama' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Grafik' }));
    expect(location.hash).toBe('#progres/grafik');
    fireEvent.click(screen.getByRole('button', { name: 'Bulan' }));
    const yesterday = addDays(T, -1);
    const cell = screen.getAllByRole('button').find((b) => b.classList.contains('mg-day') && b.textContent === String(Number(yesterday.slice(8))) && !b.hasAttribute('disabled'));
    if (cell && yesterday.slice(0, 7) === T.slice(0, 7)) {
      fireEvent.click(cell);
      expect(screen.getByRole('dialog')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Buka di Hari Ini/ })).toBeTruthy();
    }
  });

  it('pintasan global tidak aktif saat dialog terbuka', async () => {
    seed();
    location.hash = '#progres';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Rekap mingguan/ }));
    fireEvent.keyDown(window, { key: '1' });
    expect(location.hash).toBe('#progres');
  });
});

describe('Rekap mingguan', () => {
  it('kartu cerita bisa digeser dan ditutup', () => {
    seed(20);
    const onClose = vi.fn();
    render(<RecapStory from={lastWeekStart(T)} onClose={onClose} />);
    expect(screen.getByText('Minggumu')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Kartu berikutnya' }));
    expect(screen.getByText('Ritme harian')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tutup rekap' }));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem('habit-tracker:recap-seen')).toBe(lastWeekStart(T));
  });
});

describe('Tampilan', () => {
  it('aksen dan AMOLED diterapkan ke dokumen', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: /Samudra/ }));
    expect(document.documentElement.dataset.accent).toBe('ocean');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Hitam pekat (AMOLED)' }));
    expect(document.documentElement.dataset.amoled).toBe('1');
    expect(getState().settings).toMatchObject({ accent: 'ocean', amoled: true });
    fireEvent.click(screen.getByRole('button', { name: /Evergreen/ }));
    expect(document.documentElement.dataset.accent).toBeUndefined();
  });
});
