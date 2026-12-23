import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HABIT_GLYPHS, habitGlyphKey } from '../src/components/Glyph';
import { celebrate, type DesktopUpdateState, isBusy } from '../src/lib/platform';
import { actions, getState, resetStore } from '../src/lib/store';
import { APP_VERSION, checkForUpdate, newer } from '../src/lib/update';
import { today } from '@habit/core';

beforeEach(() => {
  resetStore();
  actions.setSettings({ onboarded: true });
  location.hash = '';
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

describe('ikon', () => {
  it('emoji versi 1.0 dipetakan ke ikon SVG baru', () => {
    expect(habitGlyphKey('💧')).toBe('water');
    expect(habitGlyphKey('🏋️')).toBe('strength');
    expect(habitGlyphKey('meditate')).toBe('meditate');
    expect(habitGlyphKey('🦄')).toBeNull();
    expect(Object.keys(HABIT_GLYPHS).length).toBeGreaterThanOrEqual(28);
  });
});

describe('pembaruan', () => {
  it('membandingkan versi', () => {
    expect(newer('1.2.0', '1.1.9')).toBe(true);
    expect(newer('1.10.0', '1.9.0')).toBe(true);
    expect(newer('1.1.0', '1.1.0')).toBe(false);
    expect(newer('1.0.9', '1.1.0')).toBe(false);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('versi baru di server memunculkan notifikasi di aplikasi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: '99.0.0', notes: 'Baru' }) }));
    render(<App />);
    await act(async () => { await checkForUpdate(); });
    expect(screen.getAllByText('Versi 99.0.0 tersedia').length).toBeGreaterThan(0);
  });

  it('versi sama: tidak ada notifikasi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, json: async () => ({ version: APP_VERSION }) }));
    const s = await checkForUpdate();
    expect(s.status).toBe('current');
  });
});

describe('pembaruan otomatis desktop', () => {
  afterEach(() => { delete (window as unknown as { habitDesktop?: unknown }).habitDesktop; });

  it('mengunduh sendiri lalu memasang lewat proses utama', async () => {
    let push: (s: DesktopUpdateState) => void = () => undefined;
    const install = vi.fn().mockResolvedValue(true);
    (window as unknown as { habitDesktop: unknown }).habitDesktop = {
      update: {
        get: async () => ({ supported: true, mode: 'auto', status: 'idle' }),
        check: async () => ({ supported: true, mode: 'auto', status: 'checking' }),
        install, setAuto: vi.fn(), onState: (fn: typeof push) => { push = fn; },
      },
    };
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Windows Electron/45');
    render(<App />);
    await act(async () => { await checkForUpdate(); });
    act(() => push({ supported: true, mode: 'auto', status: 'downloading', version: '98.0.0', progress: 40 }));
    expect(screen.queryByText('Pasang versi 98.0.0')).toBeNull();
    act(() => push({ supported: true, mode: 'auto', status: 'ready', version: '98.0.0' }));
    expect(screen.getByText('Dipasang sendiri saat aplikasi tidak dipakai.')).toBeTruthy();
    await act(async () => { screen.getByText('Pasang versi 98.0.0').click(); });
    expect(install).toHaveBeenCalledOnce();
    act(() => push({ supported: true, status: 'current' }));
    vi.restoreAllMocks();
  });

  it('tidak dimulai ulang saat ada dialog atau tulisan yang belum disimpan', () => {
    document.body.innerHTML = '<div role="dialog" class="lock-screen"></div>';
    expect(isBusy()).toBe(false);
    document.body.innerHTML = '<div role="dialog"></div>';
    expect(isBusy()).toBe(true);
    document.body.innerHTML = '<input value="Minum">';
    expect(isBusy()).toBe(false);
    document.querySelector('input')!.focus();
    expect(isBusy()).toBe(true);
    document.body.innerHTML = '';
  });
});

describe('capaian', () => {
  it('hari sempurna dirayakan sekali', () => {
    render(<App />);
    act(() => {
      actions.addHabit({ name: 'Baca', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay: 'anytime', reminder: null, startDate: today() });
    });
    const id = Object.keys(getState().habits)[0]!;
    act(() => { actions.toggle(id, today()); celebrate(id, today()); celebrate(id, today()); });
    expect(screen.getAllByText('Hari sempurna').filter((e) => !e.classList.contains('hero-title'))).toHaveLength(1);
  });
});
