import type { Category, CheckIn, Habit } from '@habit/core';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';
import { openDb } from '../src/db';
import { applySync, ensureSnapshot, listSnapshots, readSnapshot } from '../src/sync';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;

const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h1', name: 'Minum air', icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 8, unit: 'gelas',
  timeOfDay: 'anytime', reminder: null, archived: false, sortOrder: 0, startDate: '2026-12-01', createdAt: 1,
  updatedAt: 1000, deleted: false, ...p,
});
const ci = (p: Partial<CheckIn> = {}): CheckIn => ({ id: 'h1:2026-12-19', habitId: 'h1', date: '2026-12-19', value: 3, updatedAt: 1000, deleted: false, ...p });
const cat = (p: Partial<Category> = {}): Category => ({ id: 'cat-kesehatan', name: 'Sehat', icon: 'vitamin', color: '#c2415d', sortOrder: 0, updatedAt: 1000, deleted: false, ...p });

const auth = (t: string) => ({ authorization: `Bearer ${t}` });
async function register(email = 'a@contoh.id', password = 'rahasia123', device?: object) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password, device } });
  expect(r.statusCode).toBe(201);
  return r.json().token as string;
}
async function login(email = 'a@contoh.id', password = 'rahasia123', device?: object) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password, device } });
  return r;
}
const sync = (token: string, payload: object) => app.inject({ method: 'POST', url: '/api/sync', headers: auth(token), payload });
const me = (t: string) => app.inject({ method: 'GET', url: '/api/me', headers: auth(t) });

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

describe('kategori & preferensi tersinkron', () => {
  it('push lalu pull, LWW, field asing dibuang', async () => {
    const t = await register();
    const r = await sync(t, { cursor: 0, categories: [{ ...cat(), evil: 1 }], prefs: [{ id: 'prefs', updatedAt: 1000, deleted: false, data: { theme: 'dark' } }] });
    expect(r.statusCode).toBe(200);
    const pull = (await sync(t, { cursor: 0 })).json();
    expect(pull.categories).toEqual([cat()]);
    expect(pull.prefs[0].data).toEqual({ theme: 'dark' });
    const stale = (await sync(t, { cursor: pull.cursor, categories: [cat({ name: 'Lama', updatedAt: 500 })] })).json();
    expect(stale.categories[0].name).toBe('Sehat');
    const bad = await sync(t, { cursor: 0, prefs: [{ id: 'prefs', updatedAt: 1, deleted: false, data: { x: [1] } }] });
    expect(bad.statusCode).toBe(400);
    // klien lama (tanpa field baru) tetap diterima
    expect((await sync(t, { cursor: 0, habits: [], checkins: [] })).statusCode).toBe(200);
  });
  it('versi kecil (v1.10) tersimpan, bisa dibatalkan, dan tidak hilang saat dua perangkat bentrok', async () => {
    const t = await register();
    const pull = async () => (await sync(t, { cursor: 0 })).json().checkins[0];
    await sync(t, { cursor: 0, habits: [habit()], checkins: [ci({ value: 0, mini: true })] });
    expect(await pull()).toMatchObject({ value: 0, mini: true, deleted: false });
    // Perangkat lain menambah hitungan dari nilai lama tanpa tahu versi kecilnya.
    await sync(t, { cursor: 0, checkins: [{ ...ci({ value: 2, updatedAt: 900 }), base: 0 }] });
    expect(await pull()).toMatchObject({ value: 2, mini: true });
    await sync(t, { cursor: 0, checkins: [ci({ value: 0, updatedAt: 5000, deleted: true })] });
    expect(await pull()).not.toHaveProperty('mini');
  });
  it('pemicu dan jeda (v1.9) ikut tersimpan, dan hilang saat dilepas', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit({ cue: 'sarapan', pausedUntil: '2026-12-31' })] });
    expect((await sync(t, { cursor: 0 })).json().habits[0]).toMatchObject({ cue: 'sarapan', pausedUntil: '2026-12-31' });
    await sync(t, { cursor: 0, habits: [habit({ mini: 'baca 1 halaman', identity: 'orang yang rajin membaca', updatedAt: 1500 })] });
    expect((await sync(t, { cursor: 0 })).json().habits[0]).toMatchObject({ mini: 'baca 1 halaman', identity: 'orang yang rajin membaca' });
    await sync(t, { cursor: 0, habits: [habit({ cue: 'sarapan', updatedAt: 2000 })] });
    expect((await sync(t, { cursor: 0 })).json().habits[0]).not.toHaveProperty('pausedUntil');
  });
  it('health ikut tersimpan di habit', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit({ health: 'steps' })] });
    expect((await sync(t, { cursor: 0 })).json().habits[0].health).toBe('steps');
  });
});

describe('gabung hitungan dari dua perangkat', () => {
  it('dua perangkat menambah offline: kedua tambahan tersimpan', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit()], checkins: [ci({ value: 3, updatedAt: 1000 })] });
    // HP: 3 -> 5 (base 3), laptop: 3 -> 4 (base 3), laptop sinkron duluan dengan waktu lebih baru
    const laptop = (await login('a@contoh.id', 'rahasia123')).json().token as string;
    await sync(laptop, { cursor: 0, checkins: [{ ...ci({ value: 4, updatedAt: 3000 }), base: 3 }] });
    const r = (await sync(t, { cursor: 0, checkins: [{ ...ci({ value: 5, updatedAt: 2000 }), base: 3 }] })).json();
    const got = r.checkins.find((c: CheckIn) => c.id === 'h1:2026-12-19');
    expect(got.value).toBe(6);
    expect(got.updatedAt).toBeGreaterThan(3000);
    expect(got.base).toBeUndefined();
  });
  it('tanpa base (klien lama) tetap last-write-wins', async () => {
    const t = await register();
    await sync(t, { cursor: 0, checkins: [ci({ value: 3, updatedAt: 1000 })] });
    await sync(t, { cursor: 0, checkins: [ci({ value: 4, updatedAt: 3000 })] });
    const r = (await sync(t, { cursor: 0, checkins: [ci({ value: 5, updatedAt: 2000 })] })).json();
    expect(r.checkins[0].value).toBe(4);
  });
  it('base sama dengan nilai server dan lebih baru: nilai langsung dipakai; tidak pernah negatif', async () => {
    const t = await register();
    await sync(t, { cursor: 0, checkins: [ci({ value: 3 })] });
    let r = (await sync(t, { cursor: 0, checkins: [{ ...ci({ value: 7, updatedAt: 2000 }), base: 3 }] })).json();
    expect(r.checkins[0].value).toBe(7);
    await sync(t, { cursor: 0, checkins: [{ ...ci({ value: 0, updatedAt: 3000, deleted: true }), base: 7 }] });
    r = (await sync(t, { cursor: 0, checkins: [{ ...ci({ value: 0, updatedAt: 2500, deleted: true }), base: 7 }] })).json();
    expect(r.checkins[0]).toMatchObject({ value: 0, deleted: true });
  });
});

describe('sesi perangkat', () => {
  it('daftar perangkat, cabut satu, cabut lainnya', async () => {
    const a = await register('a@contoh.id', 'rahasia123', { name: 'Android', platform: 'android' });
    const b = (await login('a@contoh.id', 'rahasia123', { name: 'Windows', platform: 'windows' })).json().token as string;
    const c = (await login('a@contoh.id', 'rahasia123', { name: '<b>x</b>'.repeat(20), platform: 'evil' })).json().token as string;
    const list = (await app.inject({ method: 'GET', url: '/api/sessions', headers: auth(a) })).json().sessions as { id: string; name: string; platform: string; current: boolean }[];
    expect(list).toHaveLength(3);
    expect(list.filter((s) => s.current)).toHaveLength(1);
    expect(list.find((s) => s.current)!.name).toBe('Android');
    expect(list.find((s) => s.platform === 'web')!.name.length).toBeLessThanOrEqual(60);
    const win = list.find((s) => s.name === 'Windows')!;
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${win.id}`, headers: auth(a) })).statusCode).toBe(200);
    expect((await me(b)).statusCode).toBe(401);
    expect((await me(c)).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/sessions/revoke-others', headers: auth(a) })).statusCode).toBe(200);
    expect((await me(c)).statusCode).toBe(401);
    expect((await me(a)).statusCode).toBe(200);
  });
  it('token lama tanpa sesi dicabut oleh "keluar dari perangkat lain"', async () => {
    const { Tokens } = await import('../src/auth');
    const a = await register();
    const uid = (await me(a)).json().id as string;
    const legacy = await new Tokens('x'.repeat(32)).sign(uid);
    expect((await me(legacy)).statusCode).toBe(200);
    await new Promise((r) => setTimeout(r, 1100));
    await app.inject({ method: 'POST', url: '/api/sessions/revoke-others', headers: auth(a) });
    expect((await me(legacy)).statusCode).toBe(401);
  });
  it('tidak bisa mencabut sesi milik pengguna lain', async () => {
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    const bs = (await app.inject({ method: 'GET', url: '/api/sessions', headers: auth(b) })).json().sessions[0].id;
    expect((await app.inject({ method: 'DELETE', url: `/api/sessions/${bs}`, headers: auth(a) })).statusCode).toBe(404);
    expect((await me(b)).statusCode).toBe(200);
  });
});

describe('pasangkan lewat kode QR', () => {
  it('kode sekali pakai memberi token akun yang sama', async () => {
    const a = await register();
    const { code, expiresAt } = (await app.inject({ method: 'POST', url: '/api/pair', headers: auth(a) })).json();
    expect(code).toMatch(/^[A-Z2-9]{8}$/);
    expect(expiresAt).toBeGreaterThan(Date.now());
    const pretty = `${code.slice(0, 4)}-${code.slice(4).toLowerCase()}`;
    const r = await app.inject({ method: 'POST', url: '/api/pair/claim', payload: { code: pretty, device: { name: 'Pixel', platform: 'android' } } });
    expect(r.statusCode).toBe(200);
    expect((await me(r.json().token)).json().email).toBe('a@contoh.id');
    expect((await app.inject({ method: 'POST', url: '/api/pair/claim', payload: { code } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/pair/claim', payload: { code: 'AAAAAAAA' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/api/pair' })).statusCode).toBe(401);
  });
});

describe('kata sandi & kode pemulihan', () => {
  it('ganti sandi mengeluarkan perangkat lain', async () => {
    const a = await register();
    const b = (await login()).json().token as string;
    expect((await app.inject({ method: 'POST', url: '/api/account/password', headers: auth(a), payload: { current: 'salah123', next: 'barubaru1' } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/account/password', headers: auth(a), payload: { current: 'rahasia123', next: 'pendek' } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/api/account/password', headers: auth(a), payload: { current: 'rahasia123', next: 'barubaru1' } })).statusCode).toBe(200);
    expect((await me(a)).statusCode).toBe(200);
    expect((await me(b)).statusCode).toBe(401);
    expect((await login('a@contoh.id', 'barubaru1')).statusCode).toBe(200);
  });
  it('kode pemulihan: dibuat, dipakai sekali, sandi baru berlaku', async () => {
    const a = await register();
    expect((await app.inject({ method: 'POST', url: '/api/account/recovery-codes', headers: auth(a), payload: { password: 'x' } })).statusCode).toBe(403);
    const { codes } = (await app.inject({ method: 'POST', url: '/api/account/recovery-codes', headers: auth(a), payload: { password: 'rahasia123' } })).json();
    expect(codes).toHaveLength(8);
    expect((await app.inject({ method: 'GET', url: '/api/account/recovery-codes', headers: auth(a) })).json().remaining).toBe(8);
    const rec = await app.inject({ method: 'POST', url: '/api/auth/recover', payload: { email: 'a@contoh.id', code: codes[0].toLowerCase(), password: 'pulih1234' } });
    expect(rec.statusCode).toBe(200);
    expect(rec.json().codesLeft).toBe(7);
    expect((await me(a)).statusCode).toBe(401);
    expect((await me(rec.json().token)).statusCode).toBe(200);
    expect((await login('a@contoh.id', 'pulih1234')).statusCode).toBe(200);
    expect((await app.inject({ method: 'POST', url: '/api/auth/recover', payload: { email: 'a@contoh.id', code: codes[0], password: 'lagilagi1' } })).statusCode).toBe(401);
    expect((await app.inject({ method: 'POST', url: '/api/auth/recover', payload: { email: 'b@contoh.id', code: codes[1], password: 'lagilagi1' } })).statusCode).toBe(401);
  });
});

describe('titik pemulihan', () => {
  it('dibuat sebelum perubahan pertama hari itu, bisa dibaca, dipangkas 30 hari', async () => {
    const db = await openDb(TEST_DB);
    await db.run("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@x.id', 'x', 0)");
    const day = (d: string) => new Date(`${d}T10:00:00Z`).getTime();
    await applySync(db, 'u', { cursor: 0, habits: [habit()], checkins: [ci()] }, day('2026-11-01'));
    expect(await listSnapshots(db, 'u')).toHaveLength(0); // belum ada data sebelum perubahan pertama
    await applySync(db, 'u', { cursor: 0, habits: [habit({ name: 'Ganti', updatedAt: 2000 })], checkins: [] }, day('2026-11-02'));
    await applySync(db, 'u', { cursor: 0, habits: [habit({ name: 'Ganti lagi', updatedAt: 3000 })], checkins: [] }, day('2026-11-02'));
    const list = await listSnapshots(db, 'u');
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ day: '2026-11-02', habits: 1, checkins: 1 });
    expect((await readSnapshot(db, 'u', '2026-11-02'))!.habits[0]!.name).toBe('Minum air');
    // tarik data saja tidak membuat titik pemulihan
    await applySync(db, 'u', { cursor: 0, habits: [], checkins: [] }, day('2026-11-03'));
    expect(await listSnapshots(db, 'u')).toHaveLength(1);
    expect(await ensureSnapshot(db, 'u', day('2026-12-10'))).toBe(true);
    expect((await listSnapshots(db, 'u')).map((s) => s.day)).toEqual(['2026-12-10']);
    await db.close();
  });
  it('endpoint daftar & isi', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit()] });
    await sync(t, { cursor: 0, habits: [habit({ name: 'B', updatedAt: 5000 })] });
    const list = (await app.inject({ method: 'GET', url: '/api/snapshots', headers: auth(t) })).json().snapshots;
    expect(list).toHaveLength(1);
    const snap = (await app.inject({ method: 'GET', url: `/api/snapshots/${list[0].day}`, headers: auth(t) })).json();
    expect(snap.habits[0].name).toBe('Minum air');
    expect((await app.inject({ method: 'GET', url: '/api/snapshots/../x', headers: auth(t) })).statusCode).toBe(404);
  });
});

describe('migrasi', () => {
  it('database v1.4 naik ke v1.5 tanpa kehilangan data', async () => {
    const path = `/tmp/habit-mig-${Date.now()}.db`;
    const old = await openDb(path);
    await old.run("INSERT INTO users (id, email, password_hash, created_at) VALUES ('u', 'u@x.id', 'x', 0)");
    await old.close();
    // turunkan versi skema seolah dibuat v1.4 (2 migrasi) lalu buang tabel baru
    const raw = new DatabaseSync(path);
    raw.exec('DROP TABLE items; DROP TABLE sessions; DROP TABLE pair_codes; DROP TABLE snapshots; DROP TABLE recovery_codes; DROP TABLE login_tries; DROP TABLE photos; DROP TABLE cheers; DROP TABLE buddies; ALTER TABLE users DROP COLUMN tokens_valid_after; ALTER TABLE checkins DROP COLUMN mini; ALTER TABLE checkins DROP COLUMN op; ALTER TABLE checkins DROP COLUMN ticks; ALTER TABLE checkins DROP COLUMN photo; UPDATE schema_version SET v = 2;');
    raw.close();
    const db = await openDb(path);
    expect(((await db.get('SELECT v FROM schema_version')) as { v: number }).v).toBe(7);
    expect(((await db.get('SELECT email FROM users')) as { email: string }).email).toBe('u@x.id');
    await db.close();
  });
});
