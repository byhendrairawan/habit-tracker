import { addDays, today } from '@habit/core';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HabitForm } from '../src/components/HabitForm';
import { AuthForm } from '../src/components/SettingsAccount';
import { actions, resetStore, setState } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'kali', timeOfDay: 'anytime' as const, reminder: null, startDate: addDays(T, -30), target: 1 };
/** a ada sebelum b di halaman. */
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('Hari Ini', () => {
  it('kebun ada di bawah daftar, dan hanya untuk hari ini', () => {
    actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    const garden = document.querySelector('.garden')!;
    expect(garden.closest('.hero')).toBeNull();
    expect(before(document.querySelector('.habit-row')!, garden)).toBe(true);
    act(() => setState({ selectedDate: addDays(T, -1) }, false));
    expect(document.querySelector('.garden')).toBeNull();
  });
  it('kartu atas memuat minggu ini dan hari beruntun dalam satu baris', () => {
    const h = actions.addHabit({ ...base, name: 'Air', startDate: T });
    render(<App />);
    expect(document.querySelector('.hero-sub')!.textContent).not.toContain('beruntun');
    fireEvent.click(screen.getByRole('button', { name: `Tandai ${h.name} selesai` }));
    expect(document.querySelector('.hero-sub')!.textContent).toBe('100% minggu ini, 1 hari beruntun');
  });
  it('tombol tambah menawarkan kebiasaan atau tugas', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    fireEvent.click(document.querySelector('.tab-fab')!);
    const add = await screen.findByRole('dialog', { name: 'Tambah kebiasaan' });
    expect(within(add).getByRole('button', { name: 'Buat sendiri' })).toBeTruthy();
    fireEvent.click(within(add).getByRole('button', { name: 'Tugas sekali' }));
    expect(await screen.findByRole('dialog', { name: 'Tugas baru' })).toBeTruthy();
  });
});

describe('formulir', () => {
  it('kebiasaan baru: jadwal, waktu, dan pengingat di depan; ikon dan warna dilipat', () => {
    render(<HabitForm onClose={() => {}} />);
    const more = document.querySelector('details.more') as HTMLDetailsElement;
    expect(more.open).toBe(false);
    const at = (t: string) => [...document.querySelectorAll('legend')].find((x) => x.textContent!.startsWith(t))!;
    expect(before(at('Frekuensi'), at('Waktu')) && before(at('Waktu'), at('Pengingat')) && before(at('Pengingat'), more)).toBe(true);
    expect(more.contains(at('Ikon')) && more.contains(at('Warna'))).toBe(true);
  });
  it('alamat server dilipat, dan terlihat bila diganti', () => {
    const { unmount } = render(<AuthForm defaultServer="" />);
    expect((document.querySelector('.own-server') as HTMLDetailsElement).open).toBe(false);
    unmount();
    render(<AuthForm defaultServer="https://rumah.contoh.id" />);
    expect(document.querySelector('.own-server summary')!.textContent).toContain('rumah.contoh.id');
  });
});
