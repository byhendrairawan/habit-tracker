import { addDays, habitStreak, indexCheckIns, today } from '@habit/core';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HabitForm } from '../src/components/HabitForm';
import { commitMini, quickSet } from '../src/lib/checkin';
import { cleanIdentity } from '../src/lib/format';
import { packCheckIns, unpackCheckIns } from '../src/lib/persist';
import { QUOTES, quoteOf } from '../src/lib/quotes';
import { actions, getState, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -10), target: 1 };
const ck = (id: string, d = T) => getState().checkins[`${id}:${d}`];
const streak = (id: string) => habitStreak(getState().habits[id]!, indexCheckIns(Object.values(getState().checkins)), T).current;

beforeEach(() => {
  resetStore();
  localStorage.clear();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('versi kecil', () => {
  it('menyimpan progres, bertahan bersama catatan, dan hilang saat dikosongkan', () => {
    const h = actions.addHabit({ ...base, name: 'Baca', target: 10, mini: 'baca 1 halaman' });
    actions.setValue(h.id, addDays(T, -1), 10);
    actions.setValue(h.id, T, 3);
    commitMini(h, T);
    expect(ck(h.id)).toMatchObject({ value: 3, mini: true });
    expect(streak(h.id)).toBe(2);
    actions.setNote(h.id, T, 'capek', null);
    actions.setValue(h.id, T, 4);
    expect(ck(h.id)).toMatchObject({ value: 4, mini: true, note: 'capek' });
    actions.setValue(h.id, T, 0);
    expect(ck(h.id)!.mini).toBeUndefined();
    expect(streak(h.id)).toBe(1);
    actions.setMini(h.id, T);
    expect(ck(h.id)!.deleted).toBe(false);
    quickSet(h, T);
    expect(actions.isMini(h.id, T)).toBe(false);
  });
  it('bertahan di penyimpanan ringkas', () => {
    const all = {
      'a:2026-01-01': { id: 'a:2026-01-01', habitId: 'a', date: '2026-01-01', value: 0, updatedAt: 5, deleted: false, mini: true },
      'a:2026-01-02': { id: 'a:2026-01-02', habitId: 'a', date: '2026-01-02', value: 2, updatedAt: 6, deleted: false, note: 'x', mood: 3, mini: true },
    };
    expect(unpackCheckIns(JSON.parse(packCheckIns(all).packed))).toEqual(all);
  });
  it('lewat menu baris, lalu diselesaikan penuh, dan Urungkan mengembalikan tandanya', () => {
    const h = actions.addHabit({ ...base, name: 'Baca', mini: 'baca 1 halaman' });
    actions.addHabit({ ...base, name: 'Lari' }); // supaya daftarnya tidak dilipat karena hari sempurna
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Baca' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Versi kecil: baca 1 halaman' }));
    expect(ck(h.id)).toMatchObject({ value: 0, mini: true });
    expect(document.querySelector('.habit-sub')!.textContent).toContain('Versi kecil: baca 1 halaman');
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Baca' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Selesaikan penuh' }));
    expect(ck(h.id)!.value).toBe(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Urungkan' }).at(-1)!);
    expect(ck(h.id)).toMatchObject({ value: 0, mini: true, deleted: false });
  });
});

describe('terlewat sekali', () => {
  it('yang baru terlewat sekali ditandai di barisnya sendiri, dengan versi kecil, sampai dikerjakan', () => {
    const a = actions.addHabit({ ...base, name: 'Lari' });
    const b = actions.addHabit({ ...base, name: 'Baca', mini: 'baca 1 halaman' });
    for (const h of [a, b]) actions.setValue(h.id, addDays(T, -2), 1);
    actions.setValue(a.id, addDays(T, -1), 1);
    render(<App />);
    expect([...document.querySelectorAll('.habit-name')].map((x) => x.textContent)).toEqual(['Lari', 'Baca']);
    expect(screen.getAllByText('Terlewat kemarin')).toHaveLength(1);
    expect(screen.getByText('Terlewat kemarin').closest('.habit-row')!.textContent).toContain('Baca');
    fireEvent.click(screen.getByRole('button', { name: 'Versi kecil: baca 1 halaman' }));
    expect(ck(b.id)!.mini).toBe(true);
    expect(screen.queryByRole('button', { name: 'Versi kecil: baca 1 halaman' })).toBeNull();
    expect(screen.queryByText('Terlewat kemarin')).toBeNull();
  });
  it('rutinitas pagi memuat yang terlewat kemarin', () => {
    const a = actions.addHabit({ ...base, name: 'Lari' });
    actions.addHabit({ ...base, name: 'Baca' });
    actions.setValue(a.id, addDays(T, -2), 1);
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Mulai rutinitas pagi' }));
    expect(within(screen.getByRole('dialog')).getByText('1 dari 2')).toBeTruthy();
  });
});

describe('identitas', () => {
  it('disimpan dari formulir dan suaranya disebut saat selesai', async () => {
    const h = actions.addHabit({ ...base, name: 'Baca' });
    const { unmount } = render(<HabitForm habit={h} onClose={() => undefined} />);
    fireEvent.change(screen.getByLabelText('Identitas, saya'), { target: { value: 'Saya orang yang rajin membaca' } });
    fireEvent.change(screen.getByLabelText('Versi kecil'), { target: { value: ' baca 1 halaman ' } });
    fireEvent.submit(document.querySelector('#habit-form')!);
    unmount();
    expect(getState().habits[h.id]).toMatchObject({ identity: 'orang yang rajin membaca', mini: 'baca 1 halaman' });
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Tandai Baca selesai' }));
    expect(screen.getByText('Suara ke-1 untuk "Saya orang yang rajin membaca"')).toBeTruthy();
    expect(cleanIdentity('sayangi diri')).toBe('sayangi diri');
  });
});

describe('kutipan', () => {
  it('berganti tiap hari, dan setiap kutipan menyebut sumber serta teks aslinya', () => {
    expect(new Set(QUOTES.map((_, i) => quoteOf(addDays(T, i)))).size).toBe(QUOTES.length);
    expect(quoteOf('2025-12-31')).toBeTruthy();
    actions.addHabit({ ...base, name: 'Baca' });
    render(<App />);
    const card = screen.getByRole('region', { name: 'Dari Atomic Habits' });
    for (let i = 0; i < QUOTES.length; i++) {
      const x = quoteOf(T, i);
      expect(card.textContent).toContain(x.text);
      expect(card.textContent!.includes('James Clear')).toBe(x.kind === 'quote');
      if (x.kind === 'quote') expect(card.textContent).toContain(x.original);
      fireEvent.click(within(card).getByRole('button', { name: 'Berikutnya' }));
    }
  });
  it('bisa dimatikan', () => {
    actions.addHabit({ ...base, name: 'Baca' });
    actions.setSettings({ quotes: false });
    render(<App />);
    expect(screen.queryByText('Dari Atomic Habits')).toBeNull();
  });
});
