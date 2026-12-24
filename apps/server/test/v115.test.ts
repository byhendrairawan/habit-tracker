import type { CheckIn, Habit } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { openDb } from '../src/db';
import { TEST_DB, resetDb } from './db';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

const habit: Habit = {
  id: 'h1', name: 'Minum air', icon: 'water', color: '#2f855a', frequency: { kind: 'daily' }, target: 8, unit: 'gelas',
  timeOfDay: 'anytime', reminder: null, archived: false, sortOrder: 0, startDate: '2026-12-01', createdAt: 1, updatedAt: 1000, deleted: false,
};
const ci = (value: number, updatedAt: number, p: Partial<CheckIn> = {}): CheckIn => ({ id: 'h1:2026-12-19', habitId: 'h1', date: '2026-12-19', value, updatedAt, deleted: false, ...p });
const post = (url: string, payload: object, token?: string) =>
  app.inject({ method: 'POST', url, payload, ...(token && { headers: { authorization: `Bearer ${token}` } }) });
const cred = { email: 'a@contoh.id', password: 'rahasia123' };
const register = async () => (await post('/api/auth/register', cred)).json().token as string;
const login = async () => (await post('/api/auth/login', cred)).json().token as string;
const sync = async (token: string, checkins: CheckIn[] = [], cursor = 0) => {
  const r = await post('/api/sync', { cursor, checkins, habits: [habit] }, token);
  expect(r.statusCode).toBe(200);
  return r.json() as { cursor: number; checkins: CheckIn[] };
};
const valueNow = async (token: string) => (await sync(token)).checkins[0]?.value;

describe('hitungan saat jawaban server hilang', () => {
  it('kiriman ulang yang sama tidak dihitung dua kali', async () => {
    const a = await register();
    const { cursor } = await sync(a, [ci(5, 2000, { base: 0 })]);
    await sync(a, [ci(6, 3000, { base: 5 })], cursor); // jawabannya hilang
    const again = await sync(a, [ci(6, 3000, { base: 5 })], cursor);
    expect(again.checkins[0]?.value).toBe(6);
    expect(await valueNow(a)).toBe(6);
  });
  it('ditambah lagi sebelum kiriman ulang: hanya selisih barunya yang masuk', async () => {
    const a = await register();
    await sync(a, [ci(1, 2000, { base: 0 })]); // jawabannya hilang, cursor perangkat tetap 0
    await sync(a, [ci(3, 3000, { base: 0 })]);
    expect(await valueNow(a)).toBe(3);
  });
  it('tetap benar bila perangkat lain menambah di antaranya', async () => {
    const a = await register();
    const b = await login();
    const { cursor } = await sync(a, [ci(5, 2000, { base: 0 })]);
    await sync(a, [ci(6, 3000, { base: 5 })], cursor);
    const seen = await sync(b);
    await sync(b, [ci(8, 4000, { base: 6 })], seen.cursor);
    await sync(a, [ci(6, 3000, { base: 5 })], cursor);
    expect(await valueNow(a)).toBe(8);
    await sync(a, [ci(7, 5000, { base: 5 })], cursor);
    expect(await valueNow(a)).toBe(9);
  });
  it('yang sudah diterima perangkat tidak dianggap kiriman ulang', async () => {
    const a = await register();
    const b = await login();
    const s1 = await sync(a, [ci(6, 2000, { base: 5 })]); // 6
    await sync(b, [ci(5, 3000)], s1.cursor); // disetel ke 5 tanpa base
    const s2 = await sync(a, [], s1.cursor);
    await sync(a, [ci(6, 4000, { base: 5 })], s2.cursor);
    expect(await valueNow(a)).toBe(6);
  });
});

it('nilai check-in yang sudah dihapus tidak ikut dijumlah', async () => {
  const a = await register();
  await sync(a, [ci(5, 2000, { deleted: true, note: 'lama' })]);
  await sync(a, [ci(1, 3000, { base: 0 })]);
  const [c] = (await sync(a)).checkins;
  expect(c).toMatchObject({ value: 1, deleted: false });
  expect(c!.note).toBeUndefined();
});

it('dua perangkat menambah tepat bersamaan: keduanya masuk', async () => {
  const a = await register();
  const tokens = [a, await login(), await login(), await login()];
  await sync(a, [ci(1, 2000, { base: 0 })]);
  await Promise.all(tokens.map((t, i) => sync(t, [ci(2, 3000 + i, { base: 1 })], 1)));
  expect(await valueNow(a)).toBe(5);
});

it('karakter NUL dan waktu pecahan tidak menggagalkan sinkron', async () => {
  const a = await register();
  await sync(a, [ci(1, 2000.5, { note: 'a\0b' })]);
  expect((await sync(a)).checkins[0]?.value).toBe(1);
});

describe('akun', () => {
  it('daftar bersamaan dengan email yang sama: satu berhasil, satu 409', async () => {
    const r = await Promise.all([post('/api/auth/register', cred), post('/api/auth/register', cred)]);
    expect(r.map((x) => x.statusCode).sort()).toEqual([201, 409]);
  });
  it('satu kode pemulihan dan satu kode pasangan hanya bisa dipakai sekali', async () => {
    const t = await register();
    const { code } = (await post('/api/pair', {}, t)).json();
    const claims = await Promise.all([1, 2, 3].map(() => post('/api/pair/claim', { code })));
    expect(claims.filter((x) => x.statusCode === 200)).toHaveLength(1);
    const { codes } = (await post('/api/account/recovery-codes', { password: cred.password }, t)).json();
    const rec = await Promise.all([1, 2, 3].map((i) => post('/api/auth/recover', { email: cred.email, code: codes[0], password: `sandibaru${i}` })));
    expect(rec.filter((x) => x.statusCode === 200)).toHaveLength(1);
  });
  it('mengeluarkan perangkat lain juga membatalkan kode pasangan', async () => {
    const t = await register();
    const { code } = (await post('/api/pair', {}, t)).json();
    await post('/api/sessions/revoke-others', {}, t);
    expect((await post('/api/pair/claim', { code })).statusCode).toBe(404);
  });
  it('pesan galat berbahasa Indonesia', async () => {
    const strict = await buildApp({ dbPath: TEST_DB, jwtSecret: 'y'.repeat(32), authRateLimit: 1 });
    const hit = () => strict.inject({ method: 'POST', url: '/api/auth/login', payload: cred });
    await hit();
    const r = await hit();
    await strict.close();
    expect(r.statusCode).toBe(429);
    expect(r.json().error).toMatch(/Terlalu banyak percobaan/);
  });
});

it.skipIf(TEST_DB !== ':memory:')('SQLite: kueri biasa menunggu transaksi yang mengantre sesudahnya', async () => {
  const db = await openDb(':memory:');
  await db.run("INSERT INTO counter VALUES ('x', 0)");
  const pause = () => new Promise((r) => setTimeout(r, 5));
  const t1 = db.tx(async () => pause());
  const read = db.run("UPDATE counter SET value = value + 1 WHERE name = 'x'");
  const t2 = db.tx(async () => { await pause(); throw new Error('batal'); }).catch(() => undefined);
  await Promise.all([t1, read, t2]);
  expect((await db.get<{ value: number }>("SELECT value FROM counter WHERE name = 'x'"))!.value).toBe(1);
  await db.close();
});
