import type { CheckIn, Habit } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;

const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h1', name: 'Meditasi', icon: '🧘', color: '#2f855a', frequency: { kind: 'daily' }, target: 10, unit: 'menit',
  timeOfDay: 'morning', reminder: '06:30', archived: false, sortOrder: 0, startDate: '2026-12-01', createdAt: 1,
  updatedAt: 1000, deleted: false, ...p,
});
const ci = (p: Partial<CheckIn> = {}): CheckIn => ({
  id: 'h1:2026-12-19', habitId: 'h1', date: '2026-12-19', value: 10, updatedAt: 1000, deleted: false, ...p,
});

async function register(email = 'a@contoh.id', password = 'rahasia123') {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password } });
  expect(r.statusCode).toBe(201);
  return r.json().token as string;
}
const sync = (token: string, payload: object) =>
  app.inject({ method: 'POST', url: '/api/sync', headers: { authorization: `Bearer ${token}` }, payload });

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

describe('auth', () => {
  it('daftar, masuk, dan /me', async () => {
    await register();
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'A@Contoh.id', password: 'rahasia123' } });
    expect(login.statusCode).toBe(200);
    const me = await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${login.json().token}` } });
    expect(me.json().email).toBe('a@contoh.id');
  });
  it('menolak email ganda, sandi pendek, dan sandi salah', async () => {
    await register();
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'a@contoh.id', password: 'rahasia123' } })).statusCode).toBe(409);
    expect((await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'b@contoh.id', password: '123' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'a@contoh.id', password: 'salahsalah' } })).statusCode).toBe(401);
  });
  it('token palsu / tanpa token ditolak', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/me' })).statusCode).toBe(401);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: 'Bearer abc.def.ghi' } })).statusCode).toBe(401);
  });
  it('kata sandi disimpan sebagai hash scrypt', async () => {
    const { hashPassword, verifyPassword } = await import('../src/auth');
    const h = await hashPassword('rahasia123');
    expect(h.startsWith('scrypt$')).toBe(true);
    expect(h).not.toContain('rahasia123');
    expect(await verifyPassword('rahasia123', h)).toBe(true);
    expect(await verifyPassword('rahasia124', h)).toBe(false);
  });
  it('rate limit login aktif', async () => {
    const strict = await buildApp({ dbPath: TEST_DB, jwtSecret: 'y'.repeat(32), authRateLimit: 3 });
    const codes: number[] = [];
    for (let i = 0; i < 5; i++)
      codes.push((await strict.inject({ method: 'POST', url: '/api/auth/login', payload: { email: 'x@y.zz', password: 'abcdefgh' } })).statusCode);
    await strict.close();
    expect(codes.slice(0, 3)).toEqual([401, 401, 401]);
    expect(codes[4]).toBe(429);
  });
});

describe('sinkronisasi', () => {
  it('push dari HP lalu pull di komputer', async () => {
    const t = await register();
    const r1 = await sync(t, { cursor: 0, habits: [habit()], checkins: [ci()] });
    expect(r1.statusCode).toBe(200);
    const desktop = await sync(t, { cursor: 0 });
    expect(desktop.json().habits[0].name).toBe('Meditasi');
    expect(desktop.json().checkins[0].value).toBe(10);
    // pull inkremental: tidak ada yang baru
    const again = await sync(t, { cursor: desktop.json().cursor });
    expect(again.json().habits).toHaveLength(0);
    expect(again.json().checkins).toHaveLength(0);
  });
  it('konflik: perubahan terbaru menang, yang kalah menerima versi server', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit({ name: 'Baca', updatedAt: 2000 })] });
    const stale = await sync(t, { cursor: 0, habits: [habit({ name: 'Lama', updatedAt: 1500 })] });
    expect(stale.json().habits.find((h: Habit) => h.id === 'h1').name).toBe('Baca');
    const cur = stale.json().cursor;
    // perangkat dengan cursor terbaru tetap diberi versi server untuk record yang ditolak
    const stale2 = await sync(t, { cursor: cur, habits: [habit({ name: 'Lama', updatedAt: 1500 })] });
    expect(stale2.json().habits).toHaveLength(1);
    expect(stale2.json().habits[0].name).toBe('Baca');
  });
  it('hapus (soft delete) ikut tersinkron', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit()], checkins: [ci()] });
    const { cursor } = (await sync(t, { cursor: 0 })).json();
    await sync(t, { cursor, habits: [habit({ deleted: true, updatedAt: 3000 })], checkins: [ci({ deleted: true, updatedAt: 3000 })] });
    const pulled = (await sync(t, { cursor })).json();
    expect(pulled.habits[0].deleted).toBe(true);
    expect(pulled.checkins[0].deleted).toBe(true);
  });
  it('data antar pengguna terisolasi', async () => {
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    await sync(a, { cursor: 0, habits: [habit()] });
    expect((await sync(b, { cursor: 0 })).json().habits).toHaveLength(0);
    // id sama milik pengguna lain tidak bentrok
    await sync(b, { cursor: 0, habits: [habit({ name: 'Punya B', updatedAt: 1 })] });
    expect((await sync(a, { cursor: 0 })).json().habits[0].name).toBe('Meditasi');
  });
  it('validasi input & timestamp masa depan dipotong', async () => {
    const t = await register();
    const bad = await sync(t, { cursor: 0, habits: [{ ...habit(), name: '' }] });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().details[0].field).toBe('name');
    expect((await sync(t, { cursor: -1 })).statusCode).toBe(400);
    const future = Date.now() + 365 * 86400000;
    await sync(t, { cursor: 0, habits: [habit({ updatedAt: future })] });
    const got = (await sync(t, { cursor: 0 })).json().habits[0];
    expect(got.updatedAt).toBeLessThan(future);
  });
  it('field asing dibuang sebelum disimpan', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [{ ...habit(), evil: '<script>' }] });
    expect((await sync(t, { cursor: 0 })).json().habits[0].evil).toBeUndefined();
  });
});

describe('v1.3.0', () => {
  it('field baru habit dan catatan/mood check-in tersinkron', async () => {
    const t = await register();
    const h = habit({ kind: 'avoid', category: 'Kesehatan', goalDays: 30, reminders: ['06:30', '20:00'], frequency: { kind: 'everyN', every: 2 } });
    const r = await sync(t, { cursor: 0, habits: [h], checkins: [ci({ note: 'Segar', mood: 4 })] });
    expect(r.statusCode).toBe(200);
    const pull = await sync(t, { cursor: 0, habits: [], checkins: [] });
    expect(pull.json().habits[0]).toMatchObject({ kind: 'avoid', category: 'Kesehatan', goalDays: 30, reminders: ['06:30', '20:00'], frequency: { kind: 'everyN', every: 2 } });
    expect(pull.json().checkins[0]).toMatchObject({ note: 'Segar', mood: 4 });
    await sync(t, { cursor: 0, checkins: [ci({ updatedAt: 2000 })] });
    const pull2 = await sync(t, { cursor: 0, habits: [], checkins: [] });
    expect(pull2.json().checkins[0].note).toBeUndefined();
  });
  it('migrasi database lama menambah kolom catatan', async () => {
    const { DatabaseSync } = await import('node:sqlite');
    const { mkdtempSync } = await import('node:fs');
    const { join } = await import('node:path');
    const { tmpdir } = await import('node:os');
    const file = join(mkdtempSync(join(tmpdir(), 'ht-')), 'old.db');
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE schema_version (v INTEGER NOT NULL); INSERT INTO schema_version VALUES (1);
      CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
      CREATE TABLE checkins (user_id TEXT, id TEXT, habit_id TEXT, date TEXT, value REAL, updated_at INTEGER, deleted INTEGER, seq INTEGER, PRIMARY KEY (user_id, id));`);
    await old.close();
    const { openDb } = await import('../src/db');
    const db = await openDb(file);
    const cols = ((await db.all('PRAGMA table_info(checkins)')) as { name: string }[]).map((c) => c.name);
    expect(cols).toContain('note');
    expect(cols).toContain('mood');
    await db.close();
  });
});

describe('akun', () => {
  it('ekspor & hapus akun', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit()] });
    const exp = await app.inject({ method: 'GET', url: '/api/export', headers: { authorization: `Bearer ${t}` } });
    expect(exp.json().habits).toHaveLength(1);
    const wrong = await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${t}` }, payload: { password: 'salah' } });
    expect(wrong.statusCode).toBe(403);
    const del = await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${t}` }, payload: { password: 'rahasia123' } });
    expect(del.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: '/api/me', headers: { authorization: `Bearer ${t}` } })).statusCode).toBe(401);
  });
  it('header keamanan terpasang', async () => {
    const r = await app.inject({ method: 'GET', url: '/api/health' });
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['content-security-policy']).toContain("default-src 'self'");
  });
});

describe('performa', () => {
  it('sinkron 5000 record < 2 detik, pull ulang < 1 detik', async () => {
    const t = await register();
    const checkins = Array.from({ length: 4990 }, (_, i) => {
      const d = new Date(2020, 0, 1 + i);
      const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return ci({ id: `h1:${date}`, date });
    });
    let t0 = performance.now();
    const r = await sync(t, { cursor: 0, habits: [habit()], checkins });
    expect(r.statusCode).toBe(200);
    expect(performance.now() - t0).toBeLessThan(2000);
    t0 = performance.now();
    const pull = await sync(t, { cursor: 0 });
    expect(pull.json().checkins).toHaveLength(4990);
    expect(performance.now() - t0).toBeLessThan(1000);
    const over = await sync(t, { cursor: 0, checkins: [...checkins, ...checkins.slice(0, 20)] });
    expect(over.statusCode).toBe(400);
  });
});

describe('pembaruan aplikasi', () => {
  it('versi server sama dengan package.json', async () => {
    const { VERSION } = await import('../src/app');
    const pkg = JSON.parse(await import('node:fs').then((fs) => fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });

  it('/api/app/latest mengembalikan versi dan hanya tautan https', async () => {
    await app.close();
    app = await buildApp({
      dbPath: TEST_DB, jwtSecret: 'x'.repeat(32),
      release: { notes: 'Desain baru', url: 'javascript:alert(1)', downloads: { android: 'https://contoh.id/app.apk', windows: 'http://tidak-aman/app.exe' } },
    });
    const r = await app.inject({ method: 'GET', url: '/api/app/latest' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['cache-control']).toBe('no-store');
    const body = r.json();
    expect(body.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(body.notes).toBe('Desain baru');
    expect(body.url).toBeNull();
    expect(body.downloads).toEqual({ android: 'https://contoh.id/app.apk' });
  });
});
