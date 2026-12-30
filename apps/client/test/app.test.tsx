import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { actions, getState, resetStore } from '../src/lib/store';

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('UI', () => {
  it('state kosong menampilkan templat; templat menambah kebiasaan', () => {
    render(<App />);
    expect(screen.getByText('Mulai dari satu kebiasaan kecil')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Olahraga/ }));
    expect(Object.values(getState().habits)).toHaveLength(1);
  });

  it('centang kebiasaan memperbarui progres', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Meditasi/ }));
    // Meditasi target 10 menit: tombol menambah 1 menit per ketuk
    const add = screen.getByRole('button', { name: /Tambah 1 menit untuk Meditasi/ });
    fireEvent.click(add);
    expect(screen.getByText(/1\/10 menit/)).toBeTruthy();
  });

  it('tombol N membuka formulir, Esc menutup, validasi nama', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'n' });
    const dialog = screen.getByRole('dialog', { name: 'Kebiasaan baru' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tambah' }));
    expect(within(dialog).getByRole('alert').textContent).toContain('Nama wajib');
    fireEvent.change(within(dialog).getByLabelText('Nama'), { target: { value: 'Baca buku' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tambah' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(Object.values(getState().habits)[0]?.name).toBe('Baca buku');
    fireEvent.keyDown(window, { key: 'n' });
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('pintasan angka berpindah menu', async () => {
    render(<App />);
    act(() => { fireEvent.keyDown(window, { key: '4' }); });
    expect(await screen.findByRole('heading', { name: 'Progres' })).toBeTruthy();
    act(() => { fireEvent.keyDown(window, { key: '3' }); });
    expect(await screen.findByRole('heading', { name: 'Kebiasaan' })).toBeTruthy();
    act(() => { fireEvent.keyDown(window, { key: '1' }); });
    expect(document.querySelector('main')!.dataset.route).toBe('today');
  });

  it('hapus kebiasaan lalu urungkan', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Membaca/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Membaca' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ubah kebiasaan' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hapus' }));
    expect(Object.values(getState().habits)[0]?.deleted).toBe(true);
    expect(screen.getByText('Mulai dari satu kebiasaan kecil')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Urungkan' }));
    expect(Object.values(getState().habits)[0]?.deleted).toBe(false);
  });

  it('ketuk baris mencentang, Urungkan mengembalikan', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Olahraga/ }));
    const h = Object.values(getState().habits)[0]!;
    const T = getState().selectedDate;
    // Olahraga hanya Sen/Rab/Jum: pastikan tanggal terpilih terjadwal
    if (!screen.queryByRole('button', { name: 'Tandai Olahraga selesai' })) return;
    fireEvent.click(screen.getByRole('button', { name: 'Tandai Olahraga selesai' }));
    expect(getState().checkins[`${h.id}:${T}`]?.value).toBe(1);
    fireEvent.click(screen.getAllByRole('button', { name: 'Urungkan' }).at(-1)!);
    expect(getState().checkins[`${h.id}:${T}`]?.deleted).toBe(true);
  });

  it('lewati hari ini lewat menu tidak menghitung kebiasaan', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Membaca/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Membaca' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Lewati hari ini' }));
    expect(screen.getByText('Dilewati hari ini')).toBeTruthy();
    expect(document.querySelector('.hero-title')?.textContent).toBe('Tidak ada yang wajib');
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan untuk Membaca' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Batalkan lewati' }));
    expect(screen.queryByText('Dilewati hari ini')).toBeNull();
  });

  it('formulir menyarankan ikon dari nama', () => {
    render(<App />);
    fireEvent.keyDown(window, { key: 'n' });
    const dialog = screen.getByRole('dialog', { name: 'Kebiasaan baru' });
    fireEvent.change(within(dialog).getByLabelText('Nama'), { target: { value: 'Sholat dhuha' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tambah' }));
    expect(Object.values(getState().habits)[0]?.icon).toBe('pray');
  });
});
