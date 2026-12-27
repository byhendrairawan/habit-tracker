import type { BuddyList, CheckIn, Habit, SyncResponse } from '@habit/core';
import postgres from 'postgres';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

const post = async (url: string, token: string, payload: object = {}) => app.inject({ method: 'POST', url, headers: { authorization: `Bearer ${token}` }, payload });
const get = async (url: string, token: string) => app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${token}` } });
const del = async (url: string, token: string) => app.inject({ method: 'DELETE', url, headers: { authorization: `Bearer ${token}` } });
async function register(email: string) {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email, password: 'rahasia123' } });
  return r.json().token as string;
}
const login = async (email: string) => (await app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password: 'rahasia123' } })).json().token as string;
const sync = async (token: string, payload: object): Promise<SyncResponse> => {
  const r = await post('/api/sync', token, payload);
  expect(r.statusCode, r.body).toBe(200);
  return r.json();
};

const salat: Habit = {
  id: 's1', name: 'Salat lima waktu', icon: 'pray', color: '#1e6b47', frequency: { kind: 'daily' }, target: 5, unit: 'waktu', timeOfDay: 'anytime', reminder: null,
  archived: false, sortOrder: 0, startDate: '2026-12-01', createdAt: 1, updatedAt: 1000, deleted: false,
  salat: true, steps: ['Subuh', 'Dzuhur', 'Asar', 'Magrib', 'Isya'].map((text, k) => ({ k, text })), endDate: '2027-12-01', role: 'tarawih', timeAskedAt: '2026-12-20',
};
const ci = (ticks: number, value: number, p: Partial<CheckIn> = {}): CheckIn => ({ id: 's1:2026-12-26', habitId: 's1', date: '2026-12-26', value, ticks, updatedAt: 2000, deleted: false, ...p });

describe('v1.21.0: langkah', () => {
  it('kolom kebiasaan baru dan centang per langkah kembali utuh', async () => {
    const t = await register('a@contoh.id');
    await sync(t, { cursor: 0, habits: [salat], checkins: [ci(0b10001, 2, { photo: 'foto-0001' })] });
    const r = await sync(t, { cursor: 0 });
    expect(r.habits[0]).toEqual(salat);
    expect(r.checkins[0]).toMatchObject({ ticks: 0b10001, value: 2, photo: 'foto-0001' });
  });

  it('dua perangkat mencentang waktu yang berbeda: keduanya bertahan, dan kiriman ulang tidak menambah', async () => {
    const a = await register('a@contoh.id');
    const b = await login('a@contoh.id');
    await sync(a, { cursor: 0, habits: [salat], checkins: [ci(0b1, 1)] });
    const cursor = (await sync(b, { cursor: 0 })).cursor;
    await sync(a, { cursor, checkins: [ci(0b11, 2, { updatedAt: 3000, baseTicks: 0b1 })] });
    const mine = { cursor, checkins: [ci(0b101, 2, { updatedAt: 2900, baseTicks: 0b1 })] };
    expect((await sync(b, mine)).checkins[0]).toMatchObject({ ticks: 0b111, value: 3 });
    expect((await sync(b, mine)).checkins[0]).toMatchObject({ ticks: 0b111, value: 3 });
  });

  it('melepas centang di satu perangkat tidak menghidupkannya lagi dari perangkat lain', async () => {
    const a = await register('a@contoh.id');
    const b = await login('a@contoh.id');
    await sync(a, { cursor: 0, habits: [salat], checkins: [ci(0b11, 2)] });
    await sync(a, { cursor: 0, checkins: [ci(0b10, 1, { updatedAt: 3000, baseTicks: 0b11 })] });
    const r = await sync(b, { cursor: 0, checkins: [ci(0b111, 3, { updatedAt: 3100, baseTicks: 0b11 })] });
    expect(r.checkins[0]).toMatchObject({ ticks: 0b110, value: 2 });
  });

  it('angka yang dipantau tersinkron, dan titik pemulihan dibuat walau tanpa kebiasaan', async () => {
    const t = await register('a@contoh.id');
    const metric = { id: 'm1', name: 'Berat badan', unit: 'kg', icon: 'scale', color: '#2f6fb0', goal: 60, sortOrder: 0, updatedAt: 1, deleted: false };
    const point = { id: 'm1:2026-12-26', metricId: 'm1', date: '2026-12-26', value: 63.4, updatedAt: 1, deleted: false };
    await sync(t, { cursor: 0, metrics: [metric], points: [point] });
    const r = await sync(t, { cursor: 0, points: [{ ...point, value: 63.1, updatedAt: 2 }] });
    expect(r.metrics).toEqual([metric]);
    expect(r.points![0]!.value).toBe(63.1);
    expect((await get('/api/snapshots', t)).json().snapshots).toHaveLength(1);
    expect((await post('/api/sync', t, { cursor: 0, points: [{ ...point, id: 'salah' }] })).statusCode).toBe(400);
  });
});

describe('v1.21.0: foto', () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(500, 7)]);
  const send = (id: string, token: string, body: Buffer = jpeg) =>
    app.inject({ method: 'POST', url: `/api/photos/${id}`, headers: { authorization: `Bearer ${token}`, 'content-type': 'image/jpeg' }, payload: body });

  it('hanya pemilik yang bisa membaca dan menghapus fotonya', async () => {
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    expect((await send('foto-0001', a)).statusCode).toBe(201);
    expect((await send('foto-0001', a)).statusCode).toBe(200);
    const r = await get('/api/photos/foto-0001', a);
    expect(r.headers['content-type']).toBe('image/jpeg');
    expect(r.rawPayload.equals(jpeg)).toBe(true);
    expect((await get('/api/photos/foto-0001', b)).statusCode).toBe(404);
    await del('/api/photos/foto-0001', b);
    expect((await get('/api/photos/foto-0001', a)).statusCode).toBe(200);
    await del('/api/photos/foto-0001', a);
    expect((await get('/api/photos/foto-0001', a)).statusCode).toBe(404);
  });

  it('menolak yang bukan foto, id aneh, terlalu besar, dan tanpa masuk', async () => {
    const a = await register('a@contoh.id');
    expect((await send('foto-0001', a, Buffer.from('<html>'))).statusCode).toBe(400);
    expect((await send('a%2Fb%2Fc%2Fd', a)).statusCode).toBe(400);
    expect((await send('foto-0001', a, Buffer.concat([jpeg, Buffer.alloc(1_600_000)]))).statusCode).toBe(413);
    expect((await app.inject({ method: 'GET', url: '/api/photos/foto-0001' })).statusCode).toBe(401);
  });
});

describe('v1.21.0: teman penyemangat', () => {
  const share = { date: '2026-12-26', habits: [
    { id: 'h1', name: 'Lari', icon: 'run', color: '#14857a', week: 'ddmddox', streak: 3, unit: 'days', note: 'rahasia' },
    { id: 'h2', name: 'Tidak dipilih', icon: 'x', color: '#14857a', week: 'ddmddox', streak: 3, unit: 'days' },
  ] };
  const list = async (t: string) => (await get('/api/buddies', t)).json() as BuddyList;

  // COMMIT diperlambat supaya balasan yang terkirim sebelum transaksi tersimpan selalu ketahuan.
  it.runIf(TEST_DB !== ':memory:')('kode undangan bisa dipakai begitu balasannya diterima', async () => {
    const sql = postgres(TEST_DB, { onnotice: () => {}, max: 1 });
    await sql.unsafe(`CREATE FUNCTION lambat() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN PERFORM pg_sleep(0.3); RETURN NULL; END';
      CREATE CONSTRAINT TRIGGER lambat AFTER INSERT ON buddies DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION lambat();`);
    await sql.end();
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    const r = await post('/api/buddies', a, { habits: ['h1'], name: 'Hendra', share });
    expect(r.statusCode).toBe(201);
    expect((await post('/api/buddies/join', b, { code: r.json().code })).statusCode).toBe(200);
  });

  it('undang, gabung, lihat, semangati, putus', async () => {
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    const c = await register('c@contoh.id');
    const inv = (await post('/api/buddies', a, { habits: ['h1'], name: 'Hendra', share })).json();
    expect((await post('/api/buddies/join', a, { code: inv.code })).statusCode).toBe(400);
    expect((await post('/api/buddies/join', b, { code: inv.code.toLowerCase(), name: 'Rani' })).json()).toMatchObject({ name: 'Hendra' });
    // Kode hanya untuk satu orang.
    expect((await post('/api/buddies/join', c, { code: inv.code })).statusCode).toBe(404);

    const seen = (await list(b)).watching[0]!;
    expect(seen.share!.habits).toEqual([{ id: 'h1', name: 'Lari', icon: 'run', color: '#14857a', week: 'ddmddox', streak: 3, unit: 'days' }]);
    expect(JSON.stringify(await list(b))).not.toMatch(/rahasia|contoh\.id|Tidak dipilih/);
    // Orang lain tidak bisa melihat, menyemangati, mengubah, atau memutus.
    expect(await list(c)).toEqual({ mine: [], watching: [] });
    expect((await post(`/api/buddies/${inv.id}/cheer`, c, { text: 'x' })).statusCode).toBe(404);
    expect((await post(`/api/buddies/${inv.id}`, b, { share })).statusCode).toBe(404);
    expect((await del(`/api/buddies/${inv.id}`, c)).statusCode).toBe(404);

    expect((await post(`/api/buddies/${inv.id}/cheer`, b, { text: 'Lanjutkan' })).statusCode).toBe(201);
    expect((await list(a)).mine[0]).toMatchObject({ joined: true, name: 'Rani', cheers: [{ text: 'Lanjutkan', seen: false }] });
    await post('/api/buddies/seen', a);
    expect((await list(a)).mine[0]!.cheers[0]!.seen).toBe(true);
    for (let i = 0; i < 9; i++) await post(`/api/buddies/${inv.id}/cheer`, b, { text: `${i}` });
    expect((await post(`/api/buddies/${inv.id}/cheer`, b, { text: 'lagi' })).statusCode).toBe(429);

    expect((await post(`/api/buddies/${inv.id}`, a, { habits: ['h2'], share })).statusCode).toBe(200);
    expect((await list(b)).watching[0]!.share!.habits.map((h) => h.id)).toEqual(['h2']);
    expect((await del(`/api/buddies/${inv.id}`, b)).statusCode).toBe(200);
    expect((await list(a)).mine).toEqual([]);
  });

  it('paling banyak lima undangan, dan akun yang dihapus ikut memutus', async () => {
    const a = await register('a@contoh.id');
    const b = await register('b@contoh.id');
    const first = (await post('/api/buddies', a, { habits: ['h1'], share })).json();
    for (let i = 0; i < 4; i++) expect((await post('/api/buddies', a, { habits: ['h1'], share })).statusCode).toBe(201);
    expect((await post('/api/buddies', a, { habits: ['h1'], share })).statusCode).toBe(409);
    expect((await post('/api/buddies', a, { habits: [] })).statusCode).toBe(400);
    await post('/api/buddies/join', b, { code: first.code });
    await app.inject({ method: 'DELETE', url: '/api/account', headers: { authorization: `Bearer ${a}` }, payload: { password: 'rahasia123' } });
    expect((await list(b)).watching).toEqual([]);
  });
});
