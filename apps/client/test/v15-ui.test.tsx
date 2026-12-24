import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { addDays, today } from '@habit/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { parsePair, pairUrl } from '../src/components/SettingsAccount';
import { backupDue, backupName, timeFromName } from '../src/lib/backup';
import { guessIcon } from '../src/lib/importer';
import { checkPin, isLocked, lockNow, makeLock, unlockWithPin } from '../src/lib/lock';
import { actions, getState, resetStore } from '../src/lib/store';

beforeEach(() => {
  resetStore();
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});

describe('onboarding', () => {
  it('nama → kategori → kebiasaan awal', () => {
    render(<App />);
    const dlg = screen.getByRole('dialog', { name: 'Selamat datang' });
    fireEvent.change(within(dlg).getByLabelText('Mau dipanggil siapa?'), { target: { value: 'Hendra' } });
    fireEvent.click(within(dlg).getByRole('button', { name: /Lanjut/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: /Kesehatan/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: /Kebugaran/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: /Lanjut/ }));
    fireEvent.click(within(dlg).getByRole('button', { name: /Mulai dengan 2 kebiasaan/ }));
    const hs = Object.values(getState().habits);
    expect(hs.map((h) => h.name).sort()).toEqual(['Jalan kaki', 'Minum air']);
    expect(hs.find((h) => h.name === 'Minum air')?.category).toBe('Kesehatan');
    expect(getState().settings).toMatchObject({ name: 'Hendra', onboarded: true });
    expect(screen.queryByRole('dialog', { name: 'Selamat datang' })).toBeNull();
  });

  it('lewati tidak membuat kebiasaan', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Lewati' }));
    expect(Object.keys(getState().habits)).toHaveLength(0);
    expect(getState().settings.onboarded).toBe(true);
  });
});

describe('Hari Ini per kategori', () => {
  it('pengelompokan kategori menampilkan judul kategori dan progres mini', () => {
    actions.setSettings({ onboarded: true });
    const t = today();
    actions.addHabit({ name: 'Minum air', icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: null, startDate: addDays(t, -1), category: 'Kesehatan' });
    actions.addHabit({ name: 'Membaca', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'evening', reminder: null, startDate: addDays(t, -1), category: 'Belajar' });
    const { container } = render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'Pilihan layar Hari Ini' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Susun menurut kategori' }));
    expect(getState().settings.groupBy).toBe('category');
    const titles = [...container.querySelectorAll('.group-title.by-cat')].map((e) => e.textContent);
    expect(titles.some((x) => x?.includes('Kesehatan'))).toBe(true);
    expect(titles.some((x) => x?.includes('Belajar'))).toBe(true);
    expect(container.querySelectorAll('.mini-bar')).toHaveLength(2);
  });
});

describe('kunci aplikasi', () => {
  it('PIN di-hash, salah ditolak, benar membuka; layar kunci menutupi aplikasi', async () => {
    actions.setSettings({ onboarded: true });
    const lock = await makeLock('2468', 60, false);
    expect(lock.hash).not.toContain('2468');
    expect(await checkPin('2468', lock)).toBe(true);
    expect(await checkPin('1357', lock)).toBe(false);
    actions.setSettings({ lock });
    act(() => lockNow());
    render(<App />);
    expect(screen.getByRole('dialog', { name: 'Aplikasi terkunci' })).toBeTruthy();
    expect(document.querySelector('.app')?.hasAttribute('inert')).toBe(true);
    expect(await unlockWithPin('0000')).toBe('wrong');
    expect(isLocked()).toBe(true);
    await act(async () => { expect(await unlockWithPin('2468')).toBe('ok'); });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Aplikasi terkunci' })).toBeNull());
  });

  it('5 kali salah menunda percobaan', async () => {
    const lock = await makeLock('1111', 0, false);
    actions.setSettings({ lock });
    lockNow();
    const r = [];
    for (let i = 0; i < 5; i++) r.push(await unlockWithPin('9999'));
    expect(r.slice(0, 4)).toEqual(['wrong', 'wrong', 'wrong', 'wrong']);
    expect(r[4]).toBe('wait');
    expect(await unlockWithPin('1111')).toBe('wait');
  });
});

describe('pemasangan & cadangan', () => {
  it('QR berisi URL server + kode; kode manual juga dikenali', () => {
    const url = pairUrl('https://habit.contoh.id/', 'ABCD2345');
    expect(url).toBe('https://habit.contoh.id/#pasang=ABCD2345');
    expect(parsePair(url, '')).toEqual({ server: 'https://habit.contoh.id', code: 'ABCD2345' });
    expect(parsePair('abcd-2345', 'https://x.id')).toEqual({ server: 'https://x.id', code: 'ABCD2345' });
    expect(parsePair('halo', '')).toBeNull();
  });

  it('nama file cadangan dan jadwal', () => {
    const d = new Date(2026, 11, 21, 9, 30, 5);
    const n = backupName(d);
    expect(n).toBe('habit-tracker-2026-12-21_093005.json');
    expect(timeFromName(n)).toBe(d.getTime());
    const now = d.getTime();
    expect(backupDue('off', null, now)).toBe(false);
    expect(backupDue('daily', null, now)).toBe(true);
    expect(backupDue('daily', now - 3600_000, now)).toBe(false);
    expect(backupDue('daily', now - 86_400_000, now)).toBe(true);
    expect(backupDue('weekly', now - 3 * 86_400_000, now)).toBe(false);
  });

  it('ikon ditebak dari nama kebiasaan impor', () => {
    expect(guessIcon('Drink water')).toBe('water');
    expect(guessIcon('Sholat Dhuha')).toBe('pray');
    expect(guessIcon('Meditate')).toBe('meditate');
    expect(guessIcon('Sesuatu')).toBe('target');
  });
});
