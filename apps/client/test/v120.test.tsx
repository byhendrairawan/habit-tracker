import { addDays, today } from '@habit/core';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { plantScale, treeKind } from '../src/components/Garden';
import { dayTitle, dayTitleShort } from '../src/lib/format';
import { actions, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2563eb', category: '', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -9) };
const open = (hash: string) => { location.hash = hash; return render(<App />); };
const media = (query: string) => { window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: q.includes(query), media: q, addEventListener() {}, removeEventListener() {} })); };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  media('tidak ada');
});

describe('Kebiasaan', () => {
  it('angka di baris menyebut satuan dan rentangnya', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    for (let i = 0; i < 5; i++) actions.setValue(h.id, addDays(T, -i), 1);
    open('#kebiasaan');
    const stats = await screen.findByLabelText('Streak 5 hari, 50% dalam 30 hari');
    expect(stats.textContent).toContain('5 hari');
    expect(stats.textContent).toContain('50%');
    // Rentangnya ditulis sekali sebagai judul kolom.
    expect(document.querySelector('.manage-head')?.textContent).toBe('7 hari terakhirStreak30 hari');
  });
});

describe('Kebun', () => {
  it('makin kuat kebiasaannya, makin besar tanamannya; bentuknya tetap', () => {
    expect(plantScale(0.9)).toBeGreaterThan(plantScale(0.3));
    expect(treeKind('abc')).toBe(treeKind('abc'));
    expect(new Set(['a', 'b', 'c'].map(treeKind)).size).toBe(3);
  });
});

describe('Lencana', () => {
  it('yang diraih dipisah, dan yang terdekat ada di atas', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    for (let i = 0; i < 5; i++) actions.setValue(h.id, addDays(T, -i), 1);
    open('#progres/lencana');
    const got = await screen.findByRole('region', { name: 'Sudah diraih' });
    expect(got.querySelectorAll('li.locked')).toHaveLength(0);
    const next = [...screen.getByRole('region', { name: 'Berikutnya' }).querySelectorAll('li')];
    const pcts = next.map((li) => Number(li.textContent!.match(/(\d+)%/)?.[1] ?? 0));
    expect(pcts).toEqual([...pcts].sort((a, b) => b - a));
    expect(next.at(-1)!.className).toContain('idle');
  });
});

describe('Keadaan kosong', () => {
  it('Kebiasaan dan Progres memakai gambar, satu kalimat, dan satu tombol', async () => {
    for (const hash of ['#kebiasaan', '#progres', '#progres/grafik']) {
      open(hash);
      const card = (await screen.findByText(/^Kebiasaan yang kamu buat|^Kemajuanmu tampil/)).closest('.empty') as HTMLElement;
      expect(card.querySelector('.empty-art')).toBeTruthy();
      expect(within(card).getAllByRole('button')).toHaveLength(1);
      expect(document.querySelector('.stat-value')).toBeNull();
      cleanup();
    }
  });

  it('Progres mengajak mencentang bila belum ada yang selesai, dan angka tampil setelahnya', async () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    open('#progres');
    fireEvent.click(await screen.findByRole('button', { name: 'Buka Hari Ini' }));
    expect(document.querySelector('.today')).toBeTruthy();
    cleanup();
    actions.setValue(h.id, T, 1);
    open('#progres');
    expect((await screen.findByText('Total check-in'))).toBeTruthy();
  });

  it('kebiasaan yang dihindari sudah punya angka tanpa dicentang', async () => {
    actions.addHabit({ ...base, name: 'Rokok', kind: 'avoid' });
    open('#progres');
    expect((await screen.findByText('Total check-in'))).toBeTruthy();
  });
});

describe('Layar kecil', () => {
  it('judul tanggal disingkat di layar sempit atau dengan huruf besar di HP', () => {
    actions.addHabit({ ...base, name: 'Air' });
    const h1 = () => document.querySelector('h1')!.textContent;
    open('');
    expect(h1()).toBe(dayTitle(T));
    cleanup();
    media('max-width: 379px');
    open('');
    expect(h1()).toBe(dayTitleShort(T));
    cleanup();
    media('max-width: 430px');
    open('');
    expect(h1()).toBe(dayTitle(T));
    cleanup();
    actions.setSettings({ textSize: 'l' });
    open('');
    expect(h1()).toBe(dayTitleShort(T));
  });

  it('hari sempurna memakai tanda centang, bukan angka 100%', () => {
    const h = actions.addHabit({ ...base, name: 'Air' });
    actions.setValue(h.id, T, 1);
    open('');
    const ring = document.querySelector('.hero .ring')!;
    expect(ring.textContent).toBe('');
    expect(ring.querySelector('.ring-center svg')).toBeTruthy();
    expect(ring.getAttribute('aria-label')).toBe('100% selesai');
  });
});
