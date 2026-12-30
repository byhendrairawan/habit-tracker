import { addDays, today } from '@habit/core';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { InsightList } from '../src/components/Insights';
import { ReminderTime } from '../src/components/ReminderOff';
import { actions, resetStore } from '../src/lib/store';

const T = today();
const base = { icon: 'water', color: '#2563eb', category: '', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -20) };
const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const wide = (on: boolean) => { window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: on && q.includes('min-width: 1100px'), media: q, addEventListener() {}, removeEventListener() {} })); };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  wide(false);
});

describe('Hari Ini', () => {
  it('pengingat mati ditulis satu kali, bukan di tiap baris, dan bisa disembunyikan', () => {
    actions.addHabit({ ...base, name: 'Air', reminder: '07:00' });
    actions.addHabit({ ...base, name: 'Baca', reminder: '21:00' });
    render(<App />);
    const bell = () => fireEvent.click(screen.getAllByRole('button', { name: /^Perlu perhatian/ })[0]!);
    expect(screen.queryByText(/Pengingat mati di perangkat ini/)).toBeNull();
    bell();
    expect(screen.getAllByText(/Pengingat mati di perangkat ini/)).toHaveLength(1);
    expect(document.querySelectorAll('.habit-row .rem svg')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan keterangan pengingat' }));
    cleanup();
    render(<App />);
    bell();
    expect(screen.getByRole('dialog', { name: 'Perlu perhatian' })).toBeTruthy();
    expect(screen.queryByText(/Pengingat mati di perangkat ini/)).toBeNull();
  });
  it('tanpa jam pengingat, keterangan itu tidak muncul', () => {
    actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    expect(screen.queryByText(/Pengingat mati/)).toBeNull();
  });
  it('lonceng tampil bila pengingat menyala', () => {
    actions.setSettings({ reminders: true });
    const { container } = render(<ReminderTime time="07:00" />);
    expect(container.querySelector('svg')).not.toBeNull();
  });
  it('kartu kemajuan di atas daftar pada HP, sebaris dengan angka lain di atas daftar pada layar lebar', () => {
    actions.addHabit({ ...base, name: 'Air' });
    render(<App />);
    expect(before(document.querySelector('.hero')!, document.querySelector('.habit-row')!)).toBe(true);
    cleanup();
    wide(true);
    render(<App />);
    expect(document.querySelectorAll('.hero')).toHaveLength(1);
    expect(document.querySelector('.glance .hero')).not.toBeNull();
    expect(before(document.querySelector('.hero')!, document.querySelector('.habit-row')!)).toBe(true);
    expect(document.querySelector('.side .detail')).not.toBeNull();
  });
  it('lingkaran tugas ada setelah teksnya, sama dengan kebiasaan', () => {
    actions.addHabit({ ...base, name: 'Air' });
    actions.addTask('Bayar listrik', T);
    render(<App />);
    for (const row of document.querySelectorAll('.habit-row')) expect(before(row.querySelector('.habit-text')!, row.querySelector('.check-btn')!)).toBe(true);
  });
  it('layar Bulan: judulnya nama bulan, tanpa kartu hari ini, dengan tabel, peringkat, dan kalender', async () => {
    actions.addHabit({ ...base, name: 'Air' });
    location.hash = '#bulan';
    render(<App />);
    for (const name of ['Tabel bulan', 'Peringkat', /^Kalender /]) expect(await screen.findByRole('region', { name })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    expect(document.querySelector('.hero')).toBeNull();
    expect(screen.queryByText('Kebiasaan selesai')).toBeNull();
  });
});

describe('angka dan izin', () => {
  it('hari terbaik menyebut rentangnya', () => {
    const h = actions.addHabit({ ...base, name: 'Air', startDate: addDays(T, -56) });
    for (let i = 1; i <= 55; i++) actions.setValue(h.id, addDays(T, -i), 1);
    render(<InsightList />);
    expect(screen.getByText(/dalam 8 minggu terakhir/)).toBeTruthy();
  });
  it('izin notifikasi ditolak: langkahnya langsung terlihat', async () => {
    vi.stubGlobal('Notification', { permission: 'denied', requestPermission: async () => 'denied' });
    actions.addHabit({ ...base, name: 'Air' });
    location.hash = '#pengaturan/notifikasi';
    render(<App />);
    expect(await screen.findByText('Notifikasi belum diizinkan.')).toBeTruthy();
    vi.unstubAllGlobals();
  });
});
