import { readFileSync, globSync } from 'node:fs';
import { basename } from 'node:path';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../i18n/en.json';
// @ts-expect-error alat bangun, ditulis dalam JavaScript biasa
import { findTexts, unread } from '../i18n/transform.mjs';

const dict = en as Record<string, string>;
const SOURCES = [...globSync('src/**/*.{ts,tsx}'), ...globSync('../../packages/core/src/**/*.ts')].filter((f) => !f.endsWith('lib/i18n.ts'));
type Text = { kind: string; key: string; attr?: string };

describe('kamus bahasa Inggris', () => {
  // Kutipan asli Atomic Habits (quotes.ts) memang berbahasa Inggris.
  it('setiap teks yang tampil punya terjemahan', () => {
    const missing = SOURCES.filter((f) => !f.endsWith('quotes.ts')).flatMap((f) => unread(findTexts(readFileSync(f, 'utf8'), basename(f)), dict).map((k: string) => `${basename(f)}: ${k}`));
    expect(missing).toEqual([]);
  });

  it('isian {0} dalam terjemahan sama dengan aslinya', () => {
    const slots = (s: string) => [...new Set([...s.matchAll(/\{(\d)/g)].map((m) => m[1]))].sort().join();
    expect(Object.entries(dict).filter(([k, v]) => slots(k) !== slots(v)).map(([k]) => k)).toEqual([]);
  });

  it('tidak menyimpan kunci yang sudah tidak dipakai', () => {
    const used = new Set(SOURCES.flatMap((f) => (findTexts(readFileSync(f, 'utf8'), basename(f)) as Text[]).flatMap((x) => [x.key, `<>${x.key}`])));
    const server = globSync(['../server/src/**/*.ts', '../desktop/*.cjs', '../../packages/core/src/**/*.ts']).map((f) => readFileSync(f, 'utf8')).join('\n');
    expect(Object.keys(dict).filter((k) => !used.has(k) && !server.includes(k) && !server.includes(k.replace('5', '${MAX_LINKS}')) && k !== 'Lokasi sendiri')).toEqual([]);
  });
});

describe('aplikasi dalam bahasa Inggris', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('habit-tracker:lang', 'en');
    vi.resetModules();
  });
  afterEach(() => {
    cleanup();
    localStorage.clear();
    document.documentElement.lang = 'id';
  });

  const start = async () => {
    const i18n = await import('../src/lib/i18n');
    await i18n.loadLang();
    const store = await import('../src/lib/store');
    const core = await import('@habit/core');
    return { i18n, store, core };
  };

  it('layar utama, kategori, dan bentuk jamak', async () => {
    const { i18n, store, core } = await start();
    expect(document.documentElement.lang).toBe('en');
    store.actions.setSettings({ onboarded: true });
    store.actions.addHabit({ name: 'Read', icon: 'read', color: '#4f7a5b', kind: 'build', target: 1, unit: 'times', frequency: { kind: 'daily' }, timeOfDay: 'anytime', startDate: core.today(), category: 'Kesehatan', reminders: [] } as never);
    const { App } = await import('../src/App');
    render(<App />);
    await waitFor(() => expect(screen.getAllByText('Today').length).toBeGreaterThan(0));
    expect(screen.queryByText('Hari Ini')).toBeNull();
    expect(core.catName('Kesehatan')).toBe('Health');
    expect(core.catKey('Health')).toBe(core.catKey('Kesehatan'));
    expect(i18n._t('Sisa {0} hari', 1)).toBe('1 day left');
    expect(i18n._t('Sisa {0} hari', 3)).toBe('3 days left');
  });

  it('pesan dari server ikut diterjemahkan, yang tidak dikenal tampil apa adanya', async () => {
    const { i18n } = await start();
    expect(i18n.tr('Email atau kata sandi salah')).toBe('Wrong email or password');
    expect(i18n.tr('entah apa')).toBe('entah apa');
  });
});

it('bawaan tetap bahasa Indonesia', async () => {
  vi.resetModules();
  const i18n = await import('../src/lib/i18n');
  await i18n.loadLang();
  expect(i18n.lang).toBe('id');
  expect(i18n._t('Sisa {0} hari', 1)).toBe('Sisa 1 hari');
});
