import { type DayNote, addDays, today, validateHabit } from '@habit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HABIT_GLYPHS } from '../src/components/Glyph';
import { Journal, MoodLinks } from '../src/components/Journal';
import { PackDialog } from '../src/components/PackDialog';
import { longDate } from '../src/lib/format';
import { currentData } from '../src/lib/backup';
import { PACKS } from '../src/lib/packs';
import { planTasks } from '../src/lib/platform';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { signOut, syncNow } from '../src/lib/sync';

const T = today();
const base = { icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -60), target: 1 };
const tasks = () => Object.values(getState().tasks);
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('tugas', () => {
  it('ditambah, dicentang, dipindah, dan tidak mengubah persentase', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    render(<App />);
    fireEvent.click(screen.getByLabelText('Tambah tugas'));
    type('Tugas', '  Bayar listrik ');
    type('Jam pengingat tugas', '09:30');
    fireEvent.click(within(screen.getByRole('dialog')).getByText('Tambah'));
    expect(tasks()).toMatchObject([{ text: 'Bayar listrik', date: T, time: '09:30' }]);
    fireEvent.click(screen.getByLabelText('Tandai tugas Bayar listrik selesai'));
    expect(tasks()[0]!.doneOn).toBe(T);
    expect(document.querySelector('.hero-title')!.textContent).toBe('0 dari 1 kebiasaan'); // hanya kebiasaan yang dihitung
    fireEvent.click(screen.getByLabelText('Batalkan tugas Bayar listrik'));
    expect(tasks()[0]).not.toHaveProperty('doneOn');
    fireEvent.click(screen.getByLabelText('Pilihan untuk tugas Bayar listrik'));
    fireEvent.click(screen.getByText('Pindah ke besok'));
    expect(tasks()[0]!.date).toBe(addDays(T, 1));
    expect(screen.queryByLabelText('Tandai tugas Bayar listrik selesai')).toBeNull();
  });
  it('yang terlewat tampil dengan tanggal asalnya, dan dicentang di hari lalu tercatat di hari itu', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    actions.addTask('Cuci mobil', addDays(T, -2));
    render(<App />);
    expect(screen.getByText(/^Dari \d/)).toBeTruthy();
    act(() => setState({ selectedDate: addDays(T, -2) }, false));
    fireEvent.click(screen.getByLabelText('Tandai tugas Cuci mobil selesai'));
    expect(tasks()[0]!.doneOn).toBe(addDays(T, -2));
  });
  it('pengingat hanya untuk yang belum selesai dan belum lewat', () => {
    const at = new Date(2026, 5, 1, 8, 0).getTime();
    const t = (id: string, p = {}) => ({ id, text: id, date: '2026-06-01', time: '09:00', createdAt: 1, updatedAt: 1, deleted: false, ...p });
    const plan = planTasks([t('a'), t('b', { doneOn: '2026-06-01' }), t('c', { time: '07:00' }), t('d', { deleted: true }), t('e', { time: undefined }), t('f', { date: '2026-06-02' })], at);
    expect(plan.map((n) => n.title)).toEqual(['a', 'f']);
    expect(plan.every((n) => Number.isInteger(n.id) && n.id >= 99_300_000 && n.id < 99_400_000)).toBe(true);
  });
});

describe('catatan hari', () => {
  it('satu ketukan mencatat suasana hati, ketukan kedua menghapusnya', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: 'Baik' }));
    expect(getState().days[T]).toMatchObject({ mood: 4, note: '', deleted: false });
    fireEvent.click(screen.getByText('Tulis catatan'));
    fireEvent.change(screen.getByPlaceholderText('Apa yang terjadi hari ini?'), { target: { value: 'Rapat lancar' } });
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().days[T]).toMatchObject({ mood: 4, note: 'Rapat lancar' });
    fireEvent.click(screen.getByRole('radio', { name: 'Baik' }));
    expect(getState().days[T]).not.toHaveProperty('mood');
    expect(getState().days[T]!.deleted).toBe(false);
  });
  it('tampil di jurnal, bisa dicari, dan hilang saat disaring per kategori', () => {
    actions.saveDay(T, { note: 'Rapat lancar', mood: 5 });
    const { rerender } = render(<Journal habits={[]} />);
    expect(screen.getByText('Rapat lancar')).toBeTruthy();
    expect(screen.getByLabelText(`Ubah catatan ${longDate(T)}`)).toBeTruthy();
    rerender(<Journal habits={[]} dayNotes={false} />);
    expect(screen.queryByText('Rapat lancar')).toBeNull();
  });
  it('kaitan dengan kebiasaan muncul setelah datanya cukup', () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    const { rerender } = render(<MoodLinks habits={[h]} />);
    expect(screen.getByText(/Sejauh ini 0 hari/)).toBeTruthy();
    act(() => {
      for (let n = 1; n <= 12; n++) {
        actions.saveDay(addDays(T, -n), { mood: n % 2 ? 5 : 2 });
        if (n % 2) actions.setValue(h.id, addDays(T, -n), 1);
      }
    });
    rerender(<MoodLinks habits={[h]} />);
    expect(screen.getByText('Dilakukan').parentElement!.textContent).toContain('5 (6 hari)');
  });
});

describe('paket', () => {
  it('semua isinya sah, ikonnya ada, dan namanya tidak kembar', () => {
    for (const p of PACKS) {
      expect(HABIT_GLYPHS[p.icon], p.name).toBeTruthy();
      for (const h of p.habits) {
        expect(HABIT_GLYPHS[h.icon], h.name).toBeTruthy();
        expect(validateHabit({ ...h, id: 'x', startDate: T, archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted: false }), h.name).toBeNull();
      }
      expect(new Set(p.habits.map((h) => h.name)).size).toBe(p.habits.length);
    }
  });
  it('melewati yang sudah dilacak dan yang dilepas, lalu memberi kategori', () => {
    actions.addHabit({ ...base, name: 'peregangan' });
    render(<PackDialog onClose={() => undefined} />);
    fireEvent.click(screen.getByText('Pagi yang tenang'));
    expect(screen.getByText('Sudah dilacak')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Rencanakan hari/ }));
    fireEvent.click(screen.getByText('Tambah 2 kebiasaan'));
    const added = Object.values(getState().habits).filter((h) => h.category);
    expect(added.map((h) => [h.name, h.category, h.startDate])).toEqual([['Minum segelas air', 'Produktivitas', T], ['Merapikan tempat tidur', 'Produktivitas', T]]);
  });
});

describe('pencarian', () => {
  const open = () => { fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true }); return screen.getByRole('combobox', { name: 'Cari kebiasaan, tugas, catatan, atau menu' }); };
  it('Ctrl+K menemukan kebiasaan dan membuka rinciannya', async () => {
    actions.addHabit({ ...base, name: 'Baca buku' });
    render(<App />);
    fireEvent.change(open(), { target: { value: 'buku ba' } });
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Cari kebiasaan, tugas, catatan, atau menu' }), { key: 'Enter' });
    // Rinciannya terbuka di atas layar yang sedang dilihat, tanpa pindah menu.
    expect(await screen.findByRole('dialog', { name: 'Baca buku' })).toBeTruthy();
    expect(location.hash).not.toBe('#kebiasaan');
  });
  it('menemukan catatan lama, membuka menu, dan membuat tugas dari teksnya', async () => {
    actions.addHabit({ ...base, name: 'Baca' });
    actions.saveDay(addDays(T, -9), { note: 'Ketemu Rina di stasiun' });
    render(<App />);
    fireEvent.change(open(), { target: { value: 'stasiun' } });
    fireEvent.click(screen.getByText('Ketemu Rina di stasiun'));
    expect(getState().selectedDate).toBe(addDays(T, -9));
    fireEvent.change(open(), { target: { value: 'cadangan' } });
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Cari kebiasaan, tugas, catatan, atau menu' }), { key: 'Enter' });
    await waitFor(() => expect(location.hash).toBe('#pengaturan/cadangan'));
    fireEvent.change(open(), { target: { value: 'beli beras' } });
    fireEvent.click(screen.getByText('Tugas “beli beras”'));
    expect((screen.getByLabelText('Tugas') as HTMLInputElement).value).toBe('beli beras');
  });
});

describe('sinkron dan pulih', () => {
  const empty = { cursor: 1, habits: [], checkins: [], categories: [], prefs: [] };
  it('server lama: tugas dan catatan menunggu; server baru: terkirim', async () => {
    let reply: (b: Record<string, unknown>) => object = () => ({ ...empty, reviews: [], scores: [] });
    vi.stubGlobal('fetch', vi.fn(async (_u: string, i: RequestInit) => new Response(JSON.stringify(reply(JSON.parse(i.body as string))), { status: 200, headers: { 'content-type': 'application/json' } })));
    actions.addTask('Bayar listrik', T);
    actions.saveDay(T, { mood: 3 });
    setState({ auth: { token: 't', email: 'a@b.c', server: 'http://x' } });
    await syncNow();
    expect([getState().dirtyTasks.length, getState().dirtyDays.length]).toEqual([1, 1]);
    reply = (b) => ({ ...empty, reviews: [], scores: [], tasks: b.tasks, days: b.days });
    await syncNow();
    expect([getState().dirtyTasks.length, getState().dirtyDays.length]).toEqual([0, 0]);
    signOut(true);
    expect([getState().tasks, getState().days]).toEqual([{}, {}]);
  });
  it('memulihkan cadangan mengembalikan keduanya; cadangan lama membiarkannya', () => {
    const t = actions.addTask('Bayar listrik', T)!;
    actions.saveDay(T, { note: 'awal' });
    const saved = structuredClone(currentData());
    actions.updateTask(t.id, { deleted: true });
    actions.saveDay(T, { note: 'berubah' });
    actions.addTask('Baru', T);
    actions.restore(saved);
    expect(tasks().filter((x) => !x.deleted).map((x) => x.text)).toEqual(['Bayar listrik']);
    expect((getState().days[T] as DayNote).note).toBe('awal');
    actions.restore({ habits: [], checkins: [] });
    expect(getState().tasks[t.id]!.deleted).toBe(false);
  });
});
