import { DEFAULT_CATEGORIES, addDays, today, validateHabit } from '@habit/core';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { ExploreDialog } from '../src/components/ExploreDialog';
import { HABIT_GLYPHS } from '../src/components/Glyph';
import { HabitForm } from '../src/components/HabitForm';
import { ALL_IDEAS, IDEAS, ideaKey, matchesIdea, suggestIdeas } from '../src/lib/ideas';
import { ideaSummary } from '../src/lib/format';
import { COLORS } from '../src/lib/templates';
import { actions, getState, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'check', color: '#1e6b47', frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -20) };
const live = () => Object.values(getState().habits).filter((h) => !h.deleted);

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('pustaka kegiatan', () => {
  it('tiap kategori bawaan terisi, semua isinya sah, dan namanya tidak kembar', () => {
    expect(Object.keys(IDEAS).sort()).toEqual(DEFAULT_CATEGORIES.map((c) => c.id).sort());
    for (const { habit: h } of ALL_IDEAS) {
      expect(HABIT_GLYPHS[h.icon], h.name).toBeTruthy();
      expect(COLORS, h.name).toContain(h.color);
      expect(validateHabit({ ...h, id: 'x', startDate: T, archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted: false }), h.name).toBeNull();
    }
    expect(new Set(ALL_IDEAS.map((i) => ideaKey(i.habit.name))).size).toBe(ALL_IDEAS.length);
  });
  it('pencarian mencocokkan awal kata, dan saran berhenti saat namanya sudah lengkap', () => {
    expect(matchesIdea('ba an', 'Bacakan buku untuk anak')).toBe(true);
    expect(matchesIdea('kan', 'Bacakan buku untuk anak')).toBe(false);
    expect(suggestIdeas('memb', false).map((i) => i.habit.name)).toContain('Membaca');
    expect(suggestIdeas('membaca', false)).toEqual([]);
    expect(suggestIdeas('mer', true).map((i) => i.habit.name)).toEqual(['Merokok']);
    expect(ideaSummary(ALL_IDEAS.find((i) => i.habit.name === 'Lari')!.habit)).toBe('3× per minggu, 3 km');
  });
  it('tombol tambah memberi kategori dengan nama terbaru, dan bisa diurungkan', () => {
    actions.updateCategory('cat-rumah', { name: 'Rumahku' });
    const closed = vi.fn();
    render(<ExploreDialog onClose={closed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rumahku' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Ganti seprai' }));
    expect(live()).toMatchObject([{ name: 'Ganti seprai', category: 'Rumahku', startDate: T, frequency: { kind: 'everyN', every: 14 } }]);
    expect(screen.queryByRole('button', { name: 'Tambah Ganti seprai' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
    expect(closed).toHaveBeenCalledWith(1);
  });
  it('dari layar kosong tetap terbuka setelah kebiasaan pertama ditambahkan', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /^Jelajahi/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Sarapan' }));
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Lari' }));
    expect(live().map((h) => h.name)).toEqual(['Sarapan', 'Lari']);
  });
  it('mengetuk baris membuka formulir terisi, termasuk jadwal, versi kecil, dan jenis hindari', () => {
    render(<ExploreDialog onClose={() => undefined} />);
    fireEvent.click(screen.getByRole('button', { name: 'Sesuaikan Hubungi keluarga' }));
    fireEvent.submit(document.querySelector('#habit-form')!);
    fireEvent.click(screen.getByRole('button', { name: 'Sesuaikan Begadang' }));
    fireEvent.submit(document.querySelector('#habit-form')!);
    expect(live()).toMatchObject([
      { name: 'Hubungi keluarga', icon: 'call', category: 'Sosial', mini: 'kirim 1 pesan', frequency: { kind: 'perWeek', times: 2 } },
      { name: 'Begadang', kind: 'avoid', category: 'Pikiran' },
    ]);
  });
  it('yang tidak ada di pustaka bisa langsung dibuat', () => {
    render(<ExploreDialog onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Cari kegiatan'), { target: { value: 'Merajut' } });
    fireEvent.click(screen.getByRole('button', { name: /Buat “Merajut”/ }));
    expect((screen.getByLabelText('Nama') as HTMLInputElement).value).toBe('Merajut');
  });
  it('saran di formulir mengisi semuanya tanpa menimpa kategori yang sudah dipilih', () => {
    render(<HabitForm preset={{ category: 'Rumah' }} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Nama'), { target: { value: 'siram' } });
    fireEvent.click(within(screen.getByRole('list', { name: 'Saran kegiatan' })).getByRole('button'));
    expect(screen.queryByRole('list', { name: 'Saran kegiatan' })).toBeNull();
    fireEvent.submit(document.querySelector('#habit-form')!);
    expect(live()).toMatchObject([{ name: 'Siram tanaman', icon: 'grow', category: 'Rumah', frequency: { kind: 'everyN', every: 2 } }]);
  });
});

describe('Hari Ini lebih rapi', () => {
  it('susunan menurut kategori dipilih dari menu layar', () => {
    actions.addHabit({ ...base, name: 'Baca', category: 'Belajar' });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan layar Hari Ini' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Susun menurut kategori' }));
    expect(getState().settings.groupBy).toBe('category');
    expect(document.querySelector('.group-title.by-cat')!.textContent).toContain('Belajar');
  });
  it('ajakan "kembali" berhenti setelah kebiasaannya dikerjakan', () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    actions.setValue(h.id, addDays(T, -2), 1);
    render(<App />);
    expect(screen.getByText(/supaya tidak terlewat dua kali/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tandai Baca selesai' }));
    expect(screen.queryByText(/supaya tidak terlewat dua kali/)).toBeNull();
    cleanup();
  });
});
