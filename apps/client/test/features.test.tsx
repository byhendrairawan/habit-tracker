import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { HABIT_GLYPHS, habitGlyphKey } from '../src/components/Glyph';
import { celebrate } from '../src/lib/platform';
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
