// Audit aplikasi desktop (Windows & Linux): pita Ceria selebar jendela, Pengaturan dua kolom, pintasan, dan proses utama Electron.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { actions, resetStore } from '../src/lib/store';

const read = (f: string) => readFileSync(resolve(__dirname, '..', f), 'utf8');
const css = (f: string) => read(`src/${f}`);

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('Tata letak desktop', () => {
  it('pita Ceria sampai ke tepi jendela 1920px: main selebar kolomnya, isi layar tetap paling lebar 1432px', () => {
    const tata = css('tata.css');
    expect(tata).toMatch(/^main \{ max-width: none;/m);
    expect(tata).toMatch(/\.screen \{ padding-inline: max\(0px, calc\(\(100% - 1432px\) \/ 2\)\); \}/);
    expect(tata).not.toMatch(/main \{ max-width: 1480px/);
  });
  it('tombol Mulai hanya jadi ikon saat tiga panel waktu sempit, bukan di laptop 1366px', () => {
    const tata = css('tata.css');
    expect(tata).not.toMatch(/@media \(min-width: 1100px\) and \(max-width: 1499px\) \{ \.panels/);
    expect(tata).toMatch(/@container today \(min-width: 820px\) and \(max-width: 999px\)/);
  });
  it('cincin fokus tombol centang tidak terpotong tepi kartu', () => {
    expect(css('tata.css')).toMatch(/\.check-hit:focus-visible \{ outline-offset: -4px; \}/);
  });
  it('Pengaturan dua kolom bila isinya lebar, kartu tunggal tetap satu kolom, tanpa garis di atas baris pertama', () => {
    // Sejak menu bagian pindah ke kiri, dua kolom mengikuti lebar isi (container query), bukan lebar jendela. Lihat pengaturan.test.tsx.
    const s = css('pengaturan.css');
    expect(s).toMatch(/@container setpane \(min-width: 900px\) \{\n {2}\.settings-grid \{ display: block; columns: 2;/);
    expect(s).toMatch(/\.settings-grid:has\(> \.card:only-child\) \{ columns: auto; max-width: 820px; \}/);
    expect(s).toMatch(/\.card > \.setting-row:first-child \{ border-top: 0; padding-top: 0; \}/);
    expect(css('styles.css')).not.toMatch(/\.settings-grid \{ display: block; columns: 2;/);
  });
  it('Tampilan terbagi dua kartu supaya bisa berdampingan', async () => {
    location.hash = '#pengaturan/tampilan';
    render(<App />);
    const name = await screen.findByPlaceholderText('mis. Hendra');
    const theme = screen.getByText('Gaya tampilan');
    expect(name.closest('.card')).not.toBe(theme.closest('.card'));
    expect(screen.getByLabelText('Hitam pekat (AMOLED)').closest('.card')).toBe(theme.closest('.card'));
  });
});

describe('Pintasan keyboard desktop', () => {
  it('Ctrl+, membuka Pengaturan dan tercantum di bantuan', async () => {
    render(<App />);
    act(() => { fireEvent.keyDown(window, { key: ',', ctrlKey: true }); });
    expect(await screen.findByRole('heading', { name: 'Pengaturan' })).toBeTruthy();
    act(() => { fireEvent.keyDown(window, { key: '?' }); });
    expect(screen.getByText('Ctrl ,')).toBeTruthy();
  });
  it('T di layar Bulan kembali ke bulan ini', async () => {
    location.hash = '#bulan';
    render(<App />);
    const title = async () => (await screen.findAllByRole('heading', { level: 1 }))[0]!.textContent;
    const now = await title();
    act(() => { fireEvent.keyDown(window, { key: 'ArrowLeft' }); });
    expect(await title()).not.toBe(now);
    act(() => { fireEvent.keyDown(window, { key: 't' }); });
    expect(await title()).toBe(now);
  });
  it('menu Bantuan di aplikasi desktop membuka daftar pintasan', () => {
    render(<App />);
    act(() => { window.dispatchEvent(new Event('habit:shortcuts')); });
    expect(screen.getByRole('dialog', { name: 'Pintasan keyboard' })).toBeTruthy();
  });
});

describe('Proses utama Electron', () => {
  const main = read('../desktop/main.cjs');
  const preload = read('../desktop/preload.cjs');
  it('jendela tampil setelah halaman tergambar, dengan warna tema terakhir', () => {
    expect(main).toMatch(/show: false,/);
    expect(main).toMatch(/once\('ready-to-show', reveal\)/);
    expect(main).toMatch(/backgroundColor: HEX\.test\(prefs\.bg\) \? prefs\.bg : BG/);
    expect(main).toMatch(/ipcMain\.on\('theme'/);
    expect(preload).toMatch(/setTheme: \(bg\) => ipcRenderer\.send\('theme'/);
  });
  it('klik kanan memberi menu salin/tempel, Ctrl+= dan Ctrl+roda memperbesar, ukurannya diingat', () => {
    expect(main).toMatch(/on\('context-menu'/);
    expect(main).toMatch(/on\('before-input-event'/);
    expect(main).toMatch(/\['=', '\+', 'Add'\]/);
    expect(main).toMatch(/on\('zoom-changed'/);
    expect(main).toMatch(/writePrefs\(\{ \.\.\.readPrefs\(\), zoom: z \}\)/);
    expect(main).toMatch(/send\('shortcuts'\)/);
  });
});
