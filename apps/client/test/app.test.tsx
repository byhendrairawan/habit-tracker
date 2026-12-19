import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { getState, resetStore } from '../src/lib/store';

beforeEach(() => {
  resetStore();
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
    expect(screen.getByText(/1 \/ 10 menit/)).toBeTruthy();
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

  it('pintasan angka berpindah menu', () => {
    render(<App />);
    act(() => { fireEvent.keyDown(window, { key: '3' }); });
    expect(screen.getByRole('heading', { name: 'Progres' })).toBeTruthy();
    act(() => { fireEvent.keyDown(window, { key: '4' }); });
    expect(screen.getByRole('heading', { name: 'Pengaturan' })).toBeTruthy();
  });

  it('hapus kebiasaan dengan konfirmasi', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Membaca/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Ubah Membaca' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hapus' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ya, hapus' }));
    expect(Object.values(getState().habits)[0]?.deleted).toBe(true);
    expect(screen.getByText('Mulai dari satu kebiasaan kecil')).toBeTruthy();
  });
});
