import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type AppOptions, buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

type App = Awaited<ReturnType<typeof buildApp>>;
let app: App;
const start = async (o: Partial<AppOptions> = {}) => { app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000, ...o }); };
beforeEach(resetDb);
afterEach(async () => {
  vi.useRealTimers();
  await app.close();
});

const DAY = 86_400_000;
const cred = { email: 'a@contoh.id', password: 'rahasia123' };
const post = (url: string, payload: object, token?: string, headers: Record<string, string> = {}, remoteAddress?: string) =>
  app.inject({ method: 'POST', url, payload, remoteAddress, headers: { ...headers, ...(token && { authorization: `Bearer ${token}` }) } });
const later = (days: number, from = Date.now()) => vi.useFakeTimers({ toFake: ['Date'], now: from + days * DAY });

describe('sesi diperpanjang selama dipakai', () => {
  it('token lebih dari sehari diganti saat sinkron, dan tetap berlaku setelah 30 hari', async () => {
    await start();
    const token = (await post('/api/auth/register', cred)).json().token as string;
    expect((await post('/api/sync', { cursor: 0 }, token)).json().token).toBeUndefined();
    const t0 = Date.now();
    later(25, t0);
    const fresh = (await post('/api/sync', { cursor: 0 }, token)).json().token as string;
    expect(fresh).toBeTruthy();
    later(40, t0);
    expect((await post('/api/sync', { cursor: 0 }, token)).statusCode).toBe(401);
    expect((await post('/api/sync', { cursor: 0 }, fresh)).statusCode).toBe(200);
  });
  it('token pengganti ikut mati saat perangkatnya dikeluarkan', async () => {
    await start();
    const token = (await post('/api/auth/register', cred)).json().token as string;
    const other = (await post('/api/auth/login', cred)).json().token as string;
    later(2);
    const fresh = (await post('/api/sync', { cursor: 0 }, token)).json().token as string;
    await post('/api/sessions/revoke-others', {}, other);
    expect((await post('/api/sync', { cursor: 0 }, fresh)).statusCode).toBe(401);
  });
});

describe('batas percobaan masuk', () => {
  const wrong = { ...cred, password: 'salahsalah' };
  const run = async (n: number, headers: (i: number) => Record<string, string>, ip?: string) => {
    const codes: number[] = [];
    for (let i = 0; i < n; i++) codes.push((await post('/api/auth/login', wrong, undefined, headers(i), ip)).statusCode);
    return codes;
  };
  it('mengarang X-Forwarded-For tidak mengakali batas per alamat', async () => {
    await start({ authRateLimit: 3 });
    expect((await run(4, (i) => ({ 'x-forwarded-for': `9.9.9.${i}` }), '8.8.8.8')).at(-1)).toBe(429);
    // Di belakang proksi sendiri: alamat palsu ada di kiri, alamat asli ditambahkan proksi di kanan.
    expect((await run(4, (i) => ({ 'x-forwarded-for': `9.9.9.${i}, 7.7.7.7` }), '172.18.0.2')).at(-1)).toBe(429);
    // Pengirim yang berbeda di belakang proksi yang sama tidak saling menghabiskan jatah.
    expect(await run(4, (i) => ({ 'x-forwarded-for': `6.6.6.${i}` }), '172.18.0.2')).toEqual([401, 401, 401, 401]);
  });
  it('memakai header alamat dari hosting bila diatur', async () => {
    await start({ authRateLimit: 3, clientIpHeader: 'fly-client-ip' });
    expect((await run(4, (i) => ({ 'x-forwarded-for': `9.9.9.${i}`, 'fly-client-ip': '7.7.7.7' }))).at(-1)).toBe(429);
    expect(await run(4, (i) => ({ 'x-forwarded-for': '9.9.9.9', 'fly-client-ip': `6.6.6.${i}` }))).toEqual([401, 401, 401, 401]);
  });
  it('per akun: dari alamat mana pun, lalu terbuka lagi setelah 15 menit', async () => {
    await start();
    await post('/api/auth/register', cred);
    await post('/api/auth/register', { ...cred, email: 'b@contoh.id' });
    const codes = await run(21, (i) => ({ 'x-forwarded-for': `9.9.9.${i}` }));
    expect(codes.slice(0, 20).every((c) => c === 401)).toBe(true);
    expect(codes[20]).toBe(429);
    const blocked = await post('/api/auth/login', { ...cred, email: 'A@contoh.id' });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error).toContain('15 menit');
    expect((await post('/api/auth/login', { ...cred, email: 'b@contoh.id' })).statusCode).toBe(200);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 16 * 60_000 });
    expect((await post('/api/auth/login', cred)).statusCode).toBe(200);
  });
  it('masuk dengan benar mengosongkan hitungannya', async () => {
    await start();
    await post('/api/auth/register', cred);
    await run(19, () => ({}));
    expect((await post('/api/auth/login', cred)).statusCode).toBe(200);
    expect((await run(5, () => ({}))).every((c) => c === 401)).toBe(true);
  });
});

describe('halaman untuk QR yang dibuka kamera HP', () => {
  it('tanpa versi web: petunjuk memindai dari aplikasi', async () => {
    await start({ release: { url: 'https://contoh.id/unduh' } });
    const r = await app.inject({ method: 'GET', url: '/' });
    expect(r.statusCode).toBe(200);
    expect(r.headers['content-type']).toContain('text/html');
    expect(r.body).toContain('Pindai QR');
    expect(r.body).toContain('href="https://contoh.id/unduh"');
  });
  it('alamat unduhan yang tidak wajar tidak ditulis ke halaman', async () => {
    await start({ release: { url: 'https://contoh.id/"><script>' } });
    expect((await app.inject({ method: 'GET', url: '/' })).body).not.toContain('<script');
  });
});
