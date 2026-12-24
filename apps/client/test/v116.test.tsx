import { addDays, today } from '@habit/core';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LockScreen, LockSettingsDialog } from '../src/components/Lock';
import { backupNow, listBackups, parseBackupText, readBackup, restoreFrom } from '../src/lib/backup';
import { eraseDevice, isLocked, lockNow, makeLock, openSealed, unlockWithPin, verifyCode } from '../src/lib/lock';
import { isSealed, newCode, seal, unseal } from '../src/lib/seal';
import { actions, getState, resetStore, setState } from '../src/lib/store';

const T = today();
const files = new Map<string, string>();
const water = { icon: 'water', color: '#2f855a', frequency: { kind: 'daily' as const }, unit: 'gelas', timeOfDay: 'anytime' as const, reminder: null, startDate: addDays(T, -9), target: 8, name: 'Rahasia' };

beforeEach(() => {
  resetStore();
  localStorage.clear();
  files.clear();
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  (window as unknown as { habitDesktop: object }).habitDesktop = {
    backup: {
      list: async () => [...files].map(([name, d]) => ({ name, size: d.length, mtime: 0 })),
      read: async (n: string) => { if (!files.has(n)) throw new Error('tidak ada'); return files.get(n)!; },
      write: async (n: string, d: string) => void files.set(n, d),
      remove: async (n: string) => void files.delete(n),
    },
  };
});
afterEach(async () => {
  await act(async () => { await unlockWithPin('2468').catch(() => undefined); });
  delete (window as unknown as { habitDesktop?: object }).habitDesktop;
  vi.unstubAllGlobals();
});

async function lockedApp() {
  const h = actions.addHabit(water);
  actions.setValue(h.id, T, 3);
  const code = await newCode();
  actions.setSettings({ lock: await makeLock('2468', 60, false, code.saved) });
  lockNow();
  return { h, code };
}
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('cadangan terkunci', () => {
  it('hanya terbuka dengan PIN lama atau kode, dan isinya tidak terbaca', async () => {
    const code = await newCode();
    expect(code.text).toMatch(/^[A-HJKMNP-Z2-9]{5}-[A-HJKMNP-Z2-9]{5}$/);
    const lock = await makeLock('2468', 0, false, code.saved);
    const text = `{"catatan":"rahasia ${'é😀'.repeat(50_000)}"}`;
    const s = await seal(text, lock);
    expect(isSealed(s)).toBe(true);
    for (const secret of ['rahasia', lock.hash, code.saved.hash]) expect(s).not.toContain(secret);
    expect(await unseal(s, '2468')).toBe(text);
    expect(await unseal(s, code.text.toLowerCase().replace('-', ' '))).toBe(text);
    expect(await unseal(s, '1357')).toBeNull();
    expect(await unseal(s, 'AAAAA-AAAAA')).toBeNull();
    expect(() => parseBackupText(s)).toThrow(/terkunci/);
  });

  it('Kosongkan perangkat: tidak ada cadangan yang bisa dibaca, pemilik masih bisa memulihkan yang terbaru', async () => {
    const { h, code } = await lockedApp();
    await backupNow();
    files.set('habit-tracker-2026-01-01_070000.json', files.values().next().value!);
    actions.setValue(h.id, T, 7); // belum ada di cadangan mana pun
    await act(() => eraseDevice());
    expect(isLocked()).toBe(false);
    expect(getState().habits).toEqual({});
    expect(getState().settings.lock).toBeNull();
    expect(files.size).toBeGreaterThanOrEqual(2);
    for (const f of files.values()) {
      expect(isSealed(f)).toBe(true);
      expect(f).not.toContain('Rahasia');
    }
    const newest = await readBackup((await listBackups())[0]!.name);
    expect((await openSealed(newest, '1111')).json).toBeNull();
    const { json } = await openSealed(newest, code.text);
    await restoreFrom(parseBackupText(json!).data);
    expect(actions.valueOf(h.id, T)).toBe(7);
  });

  it('kunci lama tanpa kode tetap bisa dibuka dengan PIN lama', async () => {
    actions.addHabit(water);
    actions.setSettings({ lock: await makeLock('2468', 60, false) });
    lockNow();
    await act(() => eraseDevice());
    const f = [...files.values()][0]!;
    expect(parseBackupText((await openSealed(f, '2468')).json!).data.habits).toHaveLength(1);
  });

  it('cadangan yang tidak bisa dikunci membatalkan pengosongan; aplikasi tetap terkunci dan data utuh', async () => {
    await lockedApp();
    const d = (window as unknown as { habitDesktop: { backup: { write: unknown; remove: unknown } } }).habitDesktop.backup;
    await backupNow();
    d.write = async (n: string, x: string) => { if (isSealed(x)) throw new Error('ditolak'); files.set(n, x); };
    d.remove = async () => undefined;
    await expect(eraseDevice()).rejects.toThrow();
    expect(isLocked()).toBe(true);
    expect(Object.keys(getState().habits)).toHaveLength(1);
  });

  it('percobaan PIN pada cadangan terkunci dibatasi', async () => {
    const s = await seal('{}', await makeLock('2468', 0, false));
    const r = [];
    for (let i = 0; i < 5; i++) r.push((await openSealed(s, '1111')).r);
    expect(r[4]).toBe('wait');
    expect((await openSealed(s, '2468')).json).toBeNull();
    vi.setSystemTime(Date.now() + 31_000);
    expect((await openSealed(s, '2468')).json).toBe('{}');
    vi.useRealTimers();
  });
});

describe('Lupa PIN di layar kunci', () => {
  it('kode pemulihan membuat PIN baru tanpa menghapus data', async () => {
    const { h, code } = await lockedApp();
    render(<LockScreen />);
    fireEvent.click(screen.getByText('Lupa PIN?'));
    expect(screen.queryByText('Kata sandi akun')).toBeNull();
    fireEvent.click(screen.getByText('Kode pemulihan PIN'));
    type('Kode pemulihan PIN', 'AAAAA-BBBBB');
    fireEvent.click(screen.getByText('Lanjut'));
    expect((await screen.findByText('Kode tidak cocok'))).toBeTruthy();
    type('Kode pemulihan PIN', code.text);
    fireEvent.click(screen.getByText('Lanjut'));
    await screen.findByText('Buat PIN baru');
    type(/^PIN baru/, '1357');
    type('Ulangi PIN', '1357');
    fireEvent.click(screen.getByText('Simpan PIN'));
    await screen.findByText('Buka aplikasi');
    expect(isLocked()).toBe(true);
    expect(await verifyCode(code.text)).toBe(false); // kode yang sudah dipakai diganti
    fireEvent.click(screen.getByText('Buka aplikasi'));
    expect(isLocked()).toBe(false);
    expect(actions.valueOf(h.id, T)).toBe(3);
    act(() => lockNow());
    expect(await unlockWithPin('2468')).toBe('wrong');
    await act(async () => { expect(await unlockWithPin('1357')).toBe('ok'); });
  });

  it('kata sandi akun diperiksa server; salah atau tanpa internet tidak membuka apa pun', async () => {
    await lockedApp();
    setState({ auth: { token: 'lama', email: 'a@b.cd', server: 'https://srv.test' } });
    let mode: 'putus' | 'salah' | 'benar' = 'putus';
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (u: string, init: RequestInit) => {
      calls.push(`${init.method ?? 'GET'} ${new URL(u).pathname}`);
      if (mode === 'putus') throw new TypeError('offline');
      if (u.endsWith('/login')) return mode === 'salah' ? new Response('{"error":"x"}', { status: 401 }) : new Response('{"token":"baru","user":{"id":"1","email":"a@b.cd"}}');
      return new Response(u.endsWith('/sessions') ? '{"sessions":[{"id":"s2","current":true}]}' : '{"ok":true}');
    }));
    render(<LockScreen />);
    fireEvent.click(screen.getByText('Lupa PIN?'));
    fireEvent.click(screen.getByText('Kata sandi akun'));
    type(/Kata sandi untuk/, 'coba-coba');
    fireEvent.click(screen.getByText('Lanjut'));
    await screen.findByText('Tidak dapat terhubung ke server');
    mode = 'salah';
    fireEvent.click(screen.getByText('Lanjut'));
    await screen.findByText('Kata sandi salah');
    mode = 'benar';
    fireEvent.click(screen.getByText('Lanjut'));
    await screen.findByText('Buat PIN baru');
    expect(isLocked()).toBe(true);
    expect(getState().auth?.token).toBe('lama');
    await waitFor(() => expect(calls).toContain('DELETE /api/sessions/s2'));
  });

  it('mengaktifkan kunci memberi kode; mengganti PIN tidak mengubahnya', async () => {
    const onClose = vi.fn();
    const first = render(<LockSettingsDialog onClose={onClose} />);
    type(/PIN \(4/, '2468');
    type('Ulangi PIN', '2468');
    fireEvent.click(screen.getByText('Simpan'));
    await screen.findByText('Sudah saya catat');
    const code = document.querySelector('.codes code')!.textContent!;
    expect(await verifyCode(code)).toBe(true);
    first.unmount();
    render(<LockSettingsDialog onClose={onClose} />);
    type(/PIN baru/, '8642');
    type('Ulangi PIN', '8642');
    fireEvent.click(screen.getByText('Simpan'));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await verifyCode(code)).toBe(true);
    actions.setSettings({ lock: null });
  });
});
