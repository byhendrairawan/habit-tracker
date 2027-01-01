// Rupa v1.26: lapisan penghalus tampilan (rupa.css) dan perbaikan kecil hasil audit 1 Jan 2027.
import { addDays, today } from '@habit/core';
import { render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { actions, resetStore } from '../src/lib/store';

const src = (f: string) => readFileSync(resolve(__dirname, '../src', f), 'utf8');
const rupa = src('rupa.css');
const T = today();
const base = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -20), target: 1 };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.matchMedia = vi.fn((q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn(), onchange: null, dispatchEvent: vi.fn() })) as never;
  actions.setSettings({ onboarded: true });
});

const lum = (h: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
};
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05); };

describe('lapisan rupa.css', () => {
  it('diimpor paling akhir supaya bisa menghaluskan semua gaya', () => {
    const css = [...src('main.tsx').matchAll(/import '\.\/([\w-]+\.css)'/g)].map((m) => m[1]);
    expect(css.at(-1)).toBe('rupa.css');
    expect(css).toEqual(['styles.css', 'tata.css', 'ceria.css', 'pengaturan.css', 'fitur.css', 'rupa.css']);
  });

  it('karang "hari ini" dengan teks putih lolos 4,5:1', () => {
    const today = /--today: (#[0-9a-f]{6});/.exec(src('styles.css'))![1]!;
    const accent = /--accent: (#[0-9a-f]{6});/.exec(src('styles.css'))![1]!;
    expect(ratio(today, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(accent, '#ffffff')).toBeGreaterThanOrEqual(4.5);
  });

  it('menu bawah HP melayang: berjarak dari tepi, isi dan pesan bergeser ke atas', () => {
    const phone = /@media \(max-width: 759px\) \{\n {2}\.tabbar \{([\s\S]*?)\}/.exec(rupa)![1]!;
    expect(phone).toMatch(/left: 10px; right: 10px; bottom: calc\(10px \+ env\(safe-area-inset-bottom\)\)/);
    expect(phone).toMatch(/border-radius: 24px/);
    expect(rupa).toMatch(/\.tabbar \.nav-pill \{ left: 6px; width: calc\(\(100% - 12px\) \/ 5\); \}/);
    expect(rupa).toMatch(/main \{ padding-bottom: calc\(var\(--tabbar-h\) \+ 50px/);
    expect(rupa).toMatch(/\.toasts \{ bottom: calc\(var\(--tabbar-h\) \+ 22px/);
  });

  it('mode gelap punya lapisan kartu, dan sorotan tetikus hanya untuk tetikus', () => {
    expect(rupa).toMatch(/:root\[data-theme='dark'\]:not\(\[data-look='ceria'\]\) \{\n {2}--lift: inset 0 1px 0/);
    expect(rupa).toMatch(/@media \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?--lift-hover/);
  });

  it('perbaikan audit: judul Kalender utuh, kategori HP satu baris, cari Kebiasaan tidak terpotong', () => {
    expect(rupa).toMatch(/\.month-view \.ph h2 \{ flex: 1 0 auto; overflow-wrap: normal; \}/);
    expect(rupa).toMatch(/\.habits \.filter-row:has\(> :nth-child\(4\)\) \{ display: flex; overflow-x: auto;/);
    expect(rupa).toMatch(/@media \(max-width: 419px\) \{\n {2}\.habits \.toolbar \.search-field \{ order: 3; flex: 1 1 100%; \}/);
    expect(rupa).toMatch(/\.rgs\[data-bal\] \{ display: flex; flex-wrap: wrap; justify-content: center;/);
  });
});

describe('perubahan kecil di layar', () => {
  it('Hari Ini: panel yang lengkap ditandai, yang belum tidak', async () => {
    const a = actions.addHabit({ ...base, name: 'Air' });
    actions.addHabit({ ...base, name: 'Baca', timeOfDay: 'evening' });
    actions.setValue(a.id, T, 1);
    render(<App />);
    await screen.findByRole('button', { name: 'Rincian Air' });
    await waitFor(() => expect(screen.getByLabelText('1 dari 1 selesai').dataset.full).toBe('true'));
    expect(screen.getByLabelText('0 dari 1 selesai').dataset.full).toBeUndefined();
  });
});
