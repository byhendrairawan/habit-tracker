import { type Habit, SKIP_VALUE, addDays, habitStreak, indexCheckIns, today, weekStart } from '@habit/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HabitForm } from '../src/components/HabitForm';
import { LevelCard } from '../src/components/LevelCard';
import { ReviewCard, ReviewDialog } from '../src/components/Review';
import { Routine } from '../src/components/Routine';
import { ScoreCard } from '../src/components/ScoreCard';
import { pauseHabit, quickSet } from '../src/lib/checkin';
import { cleanPair, cleanPlace, planSentence, whereLabel } from '../src/lib/format';
import { reminderBody } from '../src/lib/platform';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { signOut, syncNow } from '../src/lib/sync';
import { type Toast, useToasts } from '../src/lib/toast';

const T = today();
const base = { icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' as const }, unit: 'menit', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -40), target: 10 };
const live = (id: string) => getState().habits[id]!;
const streak = (h: Habit) => habitStreak(h, indexCheckIns(Object.values(getState().checkins)), T).current;
const fill = (id: string, n: number, v: number) => actions.setMany(Array.from({ length: n }, (_, i) => ({ habitId: id, date: addDays(T, -1 - i), value: v })));
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('rencana dan pasangan', () => {
  it('kalimatnya memakai yang sudah diisi saja', () => {
    expect(planSentence({ name: 'Baca buku', cue: 'sarapan', place: 'teras', pair: 'minum teh' }, ['06:30'])).toBe('Setelah sarapan, saya akan baca buku pukul 06:30 di teras, sambil minum teh.');
    expect(planSentence({ name: 'PR sekolah', place: 'kamar' }, [])).toBe('Saya akan PR sekolah di kamar.');
    expect(planSentence({ name: 'Baca', pair: 'minum teh' }, [])).toBe('');
    expect([cleanPlace('Di teras'), cleanPlace('dinding'), cleanPair('sambil minum teh')]).toEqual(['teras', 'dinding', 'minum teh']);
    expect([whereLabel({ cue: 'sarapan', place: 'teras' }), whereLabel({ place: 'teras' }), whereLabel({})]).toEqual(['Setelah sarapan, di teras', 'Di teras', '']);
  });
  it('formulir menampilkan rencana lalu menyimpannya, dan pengingat menyebutnya', () => {
    render(<HabitForm onClose={() => undefined} />);
    fireEvent.change(screen.getByPlaceholderText('mis. Minum air'), { target: { value: 'Baca buku' } });
    fireEvent.click(screen.getByText('Opsi lain'));
    type('Tempat, di', 'di teras');
    type('Pasangan, sambil', 'minum teh');
    expect(screen.getByText('Saya akan baca buku di teras, sambil minum teh.')).toBeTruthy();
    fireEvent.click(screen.getByText('Tambah'));
    const h = Object.values(getState().habits)[0]!;
    expect(h).toMatchObject({ place: 'teras', pair: 'minum teh' });
    expect(reminderBody(h)).toBe('Di teras. Sambil minum teh. Belum dicentang hari ini.');
  });
});

describe('saran target', () => {
  it('menerima menjaga streak dan hari ini yang sudah selesai; Urungkan mengembalikan semuanya', () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    fill(h.id, 30, 10);
    actions.setValue(h.id, T, 10);
    render(<LevelCard habit={live(h.id)} />);
    fireEvent.click(screen.getByText('Naikkan ke 11'));
    expect(live(h.id)).toMatchObject({ target: 11, tunedAt: T, past: [{ until: T, target: 10 }] });
    expect(streak(live(h.id))).toBe(31);
    expect(getState().habits[h.id]!.target).toBe(11);
  });
  it('mingguan berlaku mulai Senin, menolak menunda', () => {
    const w = actions.addHabit({ ...base, name: 'Lari', target: 1, unit: 'kali', frequency: { kind: 'perWeek', times: 2 } });
    fill(w.id, 38, 1);
    const { rerender } = render(<LevelCard habit={live(w.id)} />);
    fireEvent.click(screen.getByText('Jangan sekarang'));
    rerender(<LevelCard habit={live(w.id)} />);
    expect(screen.queryByRole('group')).toBeNull();
    expect(live(w.id).frequency).toEqual({ kind: 'perWeek', times: 2 });
    actions.updateHabit(w.id, { tunedAt: undefined });
    rerender(<LevelCard habit={live(w.id)} />);
    fireEvent.click(screen.getByText('Naikkan ke 3×'));
    expect(live(w.id)).toMatchObject({ frequency: { times: 3 }, past: [{ until: addDays(weekStart(T), 6), target: 1, times: 2 }] });
  });
  it('mengisi hari lama memakai target saat itu', () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    actions.updateHabit(h.id, { target: 20 });
    quickSet(live(h.id), addDays(T, -1));
    quickSet(live(h.id), T);
    expect([actions.valueOf(h.id, addDays(T, -1)), actions.valueOf(h.id, T)]).toEqual([10, 20]);
  });
});

describe('tinjauan bulanan', () => {
  it('disimpan per bulan, tampil di kartu, dan dikosongkan berarti dihapus', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    const r = render(<ReviewDialog month="2026-11" onClose={() => undefined} />);
    expect((screen.getByText('Simpan') as HTMLButtonElement).disabled).toBe(true);
    type('Apa yang berjalan baik?', ' Membaca tiap malam ');
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().reviews['2026-11']).toMatchObject({ good: 'Membaca tiap malam', deleted: false });
    expect(getState().dirtyReviews).toEqual(['2026-11']);
    r.unmount();
    render(<ReviewCard />);
    expect(screen.getByText('November 2026')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Ubah tinjauan November 2026'));
    type('Apa yang berjalan baik?', '');
    fireEvent.click(screen.getByText('Simpan'));
    expect(getState().reviews['2026-11']!.deleted).toBe(true);
  });
});

describe('kartu skor', () => {
  it('menambah, menilai, dan mengubah yang buruk menjadi kebiasaan yang dihindari', () => {
    render(<ScoreCard onClose={() => undefined} />);
    type('Kegiatan sehari-hari', 'Membuka HP di kasur');
    fireEvent.click(screen.getByText('Tambah'));
    type('Kegiatan sehari-hari', 'membuka hp di kasur');
    expect((screen.getByText('Tambah') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(screen.getByLabelText('Nilai Membuka HP di kasur')).getByText('Buruk'));
    expect(Object.values(getState().scores)).toMatchObject([{ text: 'Membuka HP di kasur', rating: 'bad' }]);
    expect(screen.getByText('0 baik, 0 netral, 1 buruk')).toBeTruthy();
    fireEvent.click(screen.getByLabelText('Pilihan untuk Membuka HP di kasur'));
    fireEvent.click(screen.getByText('Hindari kebiasaan ini'));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Kebiasaan baru' })).getByText('Tambah'));
    expect(Object.values(getState().habits)).toMatchObject([{ name: 'Membuka HP di kasur', kind: 'avoid' }]);
    expect(screen.getByText('Sudah dilacak')).toBeTruthy();
  });
});

describe('sinkron', () => {
  const login = () => setState({ auth: { token: 't', email: 'a@b.cd', server: 'https://srv.test' } });
  const reply = (fn: (body: any) => { status?: number; json: unknown }) =>
    vi.stubGlobal('fetch', vi.fn(async (_u: string, i: RequestInit) => {
      const r = fn(i.body ? JSON.parse(String(i.body)) : {});
      return new Response(JSON.stringify(r.json), { status: r.status ?? 200, headers: { 'content-type': 'application/json' } });
    }));
  it('tinjauan dan kartu skor menunggu bila server belum mengenalnya', async () => {
    login();
    actions.saveReview('2026-11', { good: 'x', hard: '', change: '' });
    actions.addScore('Kopi', 'good');
    reply(() => ({ json: { cursor: 1, habits: [], checkins: [], categories: [], prefs: [] } }));
    await syncNow();
    expect([getState().dirtyReviews.length, getState().dirtyScores.length]).toEqual([1, 1]);
    reply((b) => ({ json: { cursor: 2, habits: [], checkins: [], categories: [], prefs: [], reviews: b.reviews, scores: b.scores } }));
    await syncNow();
    expect([getState().dirtyReviews.length, getState().dirtyScores.length]).toEqual([0, 0]);
  });
  it('jawaban yang datang setelah keluar tidak menghidupkan lagi data yang dihapus', async () => {
    login();
    actions.addHabit({ ...base, name: 'Baca' });
    reply((b) => {
      if (b.habits) signOut(true);
      return { json: { cursor: 5, habits: b.habits ?? [], checkins: [], categories: [], prefs: [] } };
    });
    await syncNow();
    expect(getState()).toMatchObject({ habits: {}, cursor: 0, auth: null });
  });
  it('401 untuk sesi lama tidak mengeluarkan sesi baru', async () => {
    login();
    reply(() => {
      setState({ auth: { token: 'baru', email: 'a@b.cd', server: 'https://srv.test' } });
      return { status: 401, json: { error: 'x' } };
    });
    await syncNow();
    expect(getState().auth?.token).toBe('baru');
  });
  it('jam perangkat terlalu maju: waktu server dipakai, jadi perubahan perangkat lain tetap masuk', async () => {
    login();
    const h = actions.addHabit({ ...base, name: 'Baca' });
    const sent = live(h.id).updatedAt;
    reply((b) => ({ json: { cursor: 1, habits: b.habits.map((x: Habit) => ({ ...x, updatedAt: sent - 9e5 })), checkins: [], categories: [], prefs: [] } }));
    await syncNow();
    expect(live(h.id).updatedAt).toBe(sent - 9e5);
    expect(getState().dirtyHabits).toEqual([]);
    reply(() => ({ json: { cursor: 2, habits: [{ ...live(h.id), name: 'Dari HP', updatedAt: sent - 8e5 }], checkins: [], categories: [], prefs: [] } }));
    await syncNow();
    expect(live(h.id).name).toBe('Dari HP');
  });
});

describe('perbaikan bug', () => {
  it('jumlah pecahan tepat mencapai target', () => {
    const h = actions.addHabit({ ...base, name: 'Lari', target: 0.3, unit: 'km' });
    actions.increment(h.id, T, 0.1);
    actions.increment(h.id, T, 0.2);
    expect(actions.valueOf(h.id, T)).toBe(0.3);
  });
  it('jadwal yang diubah saat dijeda ikut dilewati', () => {
    const all = [0, 1, 2, 3, 4, 5, 6];
    const day = new Date(`${addDays(T, 1)}T12:00:00`).getDay();
    const h = actions.addHabit({ ...base, name: 'Baca', frequency: { kind: 'weekdays', days: all.filter((d) => d !== day) } });
    pauseHabit(live(h.id), addDays(T, 3));
    expect(actions.valueOf(h.id, addDays(T, 1))).toBe(0);
    render(<HabitForm habit={live(h.id)} onClose={() => undefined} />);
    fireEvent.click(screen.getByText('Setiap hari'));
    fireEvent.click(screen.getByText('Simpan'));
    expect(actions.valueOf(h.id, addDays(T, 1))).toBe(SKIP_VALUE);
  });
  it('Esc di isian kategori baru tidak menutup formulir', () => {
    const close = vi.fn();
    render(<HabitForm onClose={close} />);
    fireEvent.click(screen.getByText('Opsi lain'));
    fireEvent.click(screen.getByText('Baru'));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByText('Baru')).toBeTruthy();
    fireEvent.keyDown(screen.getByPlaceholderText('mis. Minum air'), { key: 'Escape' });
    expect(close).toHaveBeenCalled();
  });
  it('duplikat tidak membawa riwayat target dan tidak memotong emoji', async () => {
    const h = actions.addHabit({ ...base, name: `${'a'.repeat(58)}😀😀😀` });
    actions.updateHabit(h.id, { target: 20, tunedAt: T });
    location.hash = '#kebiasaan';
    render(<App />);
    fireEvent.click(await screen.findByLabelText(/^Pilihan untuk/));
    fireEvent.click(screen.getByText('Duplikat'));
    const copy = Object.values(getState().habits).find((x) => x.id !== h.id)!;
    expect(copy.past).toBeUndefined();
    expect(copy.tunedAt).toBeUndefined();
    expect(copy.name).toBe(`${'a'.repeat(58)}😀… (salinan)`);
  });
  it('toast timer dari langkah sebelumnya tidak melewatkan langkah yang sedang tampil', () => {
    const list = ['Satu', 'Dua', 'Tiga'].map((name) => actions.addHabit({ ...base, name, target: 1, unit: 'menit' }));
    let toasts: Toast[] = [];
    const Spy = () => { toasts = useToasts(); return null; };
    render(<Spy />);
    render(<Routine title="Rutinitas" habits={list} onClose={() => undefined} />);
    vi.useFakeTimers();
    fireEvent.click(screen.getByText('Mulai timer'));
    fireEvent.click(screen.getByRole('button', { name: '5 mnt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mulai' }));
    act(() => { vi.advanceTimersByTime(61_000); });
    fireEvent.click(screen.getByLabelText('Tutup mode fokus'));
    vi.useRealTimers();
    fireEvent.click(screen.getByText('Nanti saja'));
    expect(screen.getByRole('heading', { name: 'Dua' })).toBeTruthy();
    act(() => toasts.at(-1)!.action!.run()); // "Catat" di toast
    expect(actions.valueOf(list[0]!.id, T)).toBe(1);
    expect(screen.getByRole('heading', { name: 'Dua' })).toBeTruthy();
  });
});
