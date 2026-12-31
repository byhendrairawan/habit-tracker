// Halaman Pengaturan yang dirancang ulang: menu bagian berikon dengan keterangan, kepala bagian, kotak cari pengaturan,
// kartu berjudul, dan zona berbahaya yang terpisah. Fungsi dan arti setiap pengaturan tidak berubah.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { SETTINGS_INDEX, searchSettings } from '../src/components/SettingsSearch';
import { actions, getState, resetStore, setState } from '../src/lib/store';

const css = readFileSync(resolve(__dirname, '../src/pengaturan.css'), 'utf8');
const TABS = ['tampilan', 'akun', 'notifikasi', 'cadangan', 'lainnya'] as const;
const label = (t: string) => ({ tampilan: 'Tampilan', akun: 'Akun', notifikasi: 'Notifikasi', cadangan: 'Cadangan', lainnya: 'Lainnya' })[t]!;
const subuh = () => actions.addHabit({ name: 'Subuh', icon: 'pray', color: '#4f7a5b', kind: 'build', target: 1, unit: 'kali', frequency: { kind: 'daily' }, timeOfDay: 'morning', startDate: '2026-12-01', reminders: [], salat: 'subuh' } as never);

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  actions.setSettings({ onboarded: true });
  window.scrollTo = vi.fn() as never;
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: q.includes('min-width'), media: q, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
});

const login = () => setState({ auth: { token: 't', email: 'hendra@contoh.id', server: 'https://srv.test' } });

describe('Menu bagian Pengaturan', () => {
  it('lima bagian berikon; nama tombol tetap nama bagiannya, keterangannya jadi deskripsi', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    const nav = await screen.findByRole('navigation', { name: 'Bagian pengaturan' });
    expect(nav.classList.contains('set-nav')).toBe(true);
    for (const t of TABS) {
      const b = screen.getByRole('button', { name: label(t) });
      expect(b.querySelector('.pt-ico svg')).toBeTruthy();
      expect(document.getElementById(b.getAttribute('aria-describedby')!)?.textContent).toBeTruthy();
    }
    expect(screen.getByRole('button', { name: 'Tampilan' }).getAttribute('aria-current')).toBe('true');
    expect(screen.getByRole('heading', { level: 2, name: 'Tampilan' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi' }));
    expect(location.hash).toBe('#pengaturan/notifikasi');
    expect(screen.getByRole('heading', { level: 2, name: 'Notifikasi' })).toBeTruthy();
  });

  it('setiap kartu punya judul (atau logo dan nama aplikasi), kecuali kartu satu baris Mode Ramadan', async () => {
    login();
    subuh();
    for (const t of TABS) {
      location.hash = `#pengaturan/${t}`;
      const { unmount } = render(<App />);
      await screen.findByRole('heading', { level: 2, name: label(t) });
      const bare = [...document.querySelectorAll('.settings-grid .card')].filter((c) => !c.querySelector('.card-head h2, .about strong') && !c.textContent!.includes('Mode Ramadan'));
      expect(bare.map((c) => c.textContent!.slice(0, 40))).toEqual([]);
      unmount();
    }
  });
});

describe('Cari pengaturan', () => {
  const names = (q: string) => searchSettings(q, SETTINGS_INDEX, label).map((e) => e.title);

  it('mencocokkan judul, kata lain, dan nama bagian, tanpa peduli huruf besar dan tanda aksen', () => {
    expect(names('gelap')[0]).toBe('Tema');
    expect(names('GÉLAP')).toEqual(names('gelap'));
    expect(names('puasa')).toContain('Mode Ramadan');
    expect(names('suara')).toEqual(['Suara centang']);
    expect(names('notifikasi pengingat')).toContain('Pengingat kebiasaan');
    expect(names('')).toEqual([]);
    expect(names('zzzz')).toEqual([]);
  });

  it('judul yang diawali kata yang diketik tampil lebih dulu', () => {
    expect(names('ringkasan')[0]).toBe('Ringkasan harian');
  });

  it('Enter membuka bagiannya, menggulir ke pengaturannya, dan memindahkan fokus ke kontrolnya', async () => {
    location.hash = '#pengaturan/lainnya';
    render(<App />);
    const box = await screen.findByRole('combobox', { name: 'Cari pengaturan' });
    fireEvent.change(box, { target: { value: 'suara' } });
    expect(screen.getByRole('option', { name: /Suara centang/ }).getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(location.hash).toBe('#pengaturan/notifikasi'));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Suara centang')));
    expect(document.querySelector('[data-set="sound"]')!.classList.contains('set-flash')).toBe(true);
    expect((screen.getByRole('combobox', { name: 'Cari pengaturan' }) as HTMLInputElement).value).toBe('');
  });

  it('panah bawah memilih hasil berikutnya, klik juga membuka', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    const box = await screen.findByRole('combobox', { name: 'Cari pengaturan' });
    fireEvent.change(box, { target: { value: 'versi' } });
    const opts = screen.getAllByRole('option');
    expect(opts.length).toBeGreaterThan(1);
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1]!.getAttribute('aria-selected')).toBe('true');
    expect(box.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]!.id);
    fireEvent.mouseDown(screen.getByRole('option', { name: /Perbarui otomatis/ }));
    await waitFor(() => expect(location.hash).toBe('#pengaturan/lainnya'));
  });

  it('tanpa hasil: pesan yang jelas', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    fireEvent.change(await screen.findByRole('combobox', { name: 'Cari pengaturan' }), { target: { value: 'qwerty' } });
    expect(screen.getByText('Tidak ada pengaturan yang cocok')).toBeTruthy();
  });

  it('setiap pengaturan di daftar cari benar-benar ada di bagiannya', async () => {
    login();
    subuh();
    // Jalankan saat komputer menyala hanya ada di aplikasi Windows/Linux.
    const want = SETTINGS_INDEX.filter((e) => e.when !== 'autostart');
    for (const t of TABS) {
      location.hash = `#pengaturan/${t}`;
      const { unmount } = render(<App />);
      await screen.findByRole('heading', { level: 2, name: label(t) });
      await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
      const missing = want.filter((e) => e.tab === t && !document.querySelector(`[data-set="${e.key}"]`)).map((e) => e.key);
      expect(missing, t).toEqual([]);
      unmount();
    }
  });
});

describe('Akun', () => {
  it('Keluar dan Hapus akun dipisah ke kartu zona berbahaya, jauh dari tombol Sinkronkan', async () => {
    login();
    location.hash = '#pengaturan/akun';
    render(<App />);
    const sync = await screen.findByRole('button', { name: /Sinkronkan/ });
    const danger = screen.getByText('Zona berbahaya').closest('.card')!;
    expect(danger.classList.contains('danger-zone')).toBe(true);
    expect(sync.closest('.card')).not.toBe(danger);
    expect(danger.contains(screen.getByRole('button', { name: 'Keluar' }))).toBe(true);
    expect(danger.contains(screen.getByRole('button', { name: 'Hapus akun' }))).toBe(true);
    expect(screen.getByText('hendra@contoh.id')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Keluar' }));
    expect(screen.getByRole('dialog', { name: 'Keluar dari akun' })).toBeTruthy();
  });

  it('belum masuk: tanpa zona berbahaya', async () => {
    location.hash = '#pengaturan/akun';
    render(<App />);
    await screen.findByRole('heading', { level: 2, name: 'Akun' });
    expect(screen.queryByText('Zona berbahaya')).toBeNull();
  });
});

describe('Pengaturan tetap bekerja seperti sebelumnya', () => {
  it('sakelar dan pilihan mengubah setelan yang sama', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Gelap' }));
    fireEvent.click(screen.getByRole('button', { name: /^Serif/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Besar' }));
    fireEvent.click(screen.getByLabelText('Kutipan Atomic Habits'));
    fireEvent.change(screen.getByLabelText('Hari berganti jam'), { target: { value: '2' } });
    expect(getState().settings).toMatchObject({ theme: 'dark', fontStyle: 'serif', textSize: 'l', dayStart: 2 });
    fireEvent.click(screen.getByRole('button', { name: 'Notifikasi' }));
    const sound = getState().settings.sound;
    fireEvent.click(screen.getByLabelText('Suara centang'));
    expect(getState().settings.sound).toBe(!sound);
    expect(screen.getByLabelText('Jam ringkasan')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kirim notifikasi uji' })).toBeTruthy();
  });

  it('pintasan keyboard tetap bisa dibuka dari Pengaturan', async () => {
    location.hash = '#pengaturan';
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lihat' }));
    expect(screen.getByRole('dialog', { name: 'Pintasan keyboard' })).toBeTruthy();
  });
});

describe('Tata letak Pengaturan', () => {
  it('menu di kiri mulai 1180px, kartu dua kolom bila isinya selebar 900px, satu kartu tetap satu kolom', () => {
    expect(css).toMatch(/@media \(min-width: 1180px\) \{\n {2}\.screen\.settings \{ display: grid; grid-template-columns: 272px minmax\(0, 1fr\);/);
    expect(css).toMatch(/\.set-pane \{[^}]*container: setpane \/ inline-size;/);
    expect(css).toMatch(/@container setpane \(min-width: 900px\) \{\n {2}\.settings-grid \{ display: block; columns: 2;/);
    expect(css).toMatch(/\.settings-grid:has\(> \.card:only-child\) \{ columns: auto; max-width: 820px; \}/);
    expect(css).toMatch(/\.card > \.setting-row:first-child \{ border-top: 0; padding-top: 0; \}/);
  });
  it('pengaturan.css dibaca paling akhir supaya menang atas gaya Ceria', () => {
    const main = readFileSync(resolve(__dirname, '../src/main.tsx'), 'utf8');
    expect(main.indexOf("import './pengaturan.css'")).toBeGreaterThan(main.indexOf("import './ceria.css'"));
  });
  it('sorotan hasil cari dan cincin fokus ada', () => {
    expect(css).toMatch(/\.set-flash \{ animation: set-flash/);
    expect(css).toMatch(/\.toggle:focus-visible/);
  });
});
