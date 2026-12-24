import type { Habit, Review, ScoreItem } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

let app: Awaited<ReturnType<typeof buildApp>>;
const auth = (t: string) => ({ authorization: `Bearer ${t}` });
const sync = (token: string, payload: object) => app.inject({ method: 'POST', url: '/api/sync', headers: auth(token), payload });
async function register() {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'a@contoh.id', password: 'rahasia123' } });
  return r.json().token as string;
}
const review = (p: Partial<Review> = {}): Review => ({ id: '2026-12', good: 'Membaca', hard: '', change: 'Olahraga pagi', updatedAt: 1000, deleted: false, ...p });
const score = (p: Partial<ScoreItem> = {}): ScoreItem => ({ id: 's1', text: 'Minum kopi', rating: 'neutral', sortOrder: 0, updatedAt: 1000, deleted: false, ...p });
const habit = (p: Partial<Habit> = {}): Habit => ({
  id: 'h1', name: 'Baca', icon: 'read', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 12, unit: 'menit', timeOfDay: 'anytime', reminder: null,
  archived: false, sortOrder: 0, startDate: '2026-12-01', createdAt: 1, updatedAt: 1000, deleted: false, ...p,
});

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

describe('v1.11', () => {
  it('tinjauan dan kartu skor tersinkron, LWW, field asing dibuang', async () => {
    const t = await register();
    const a = (await sync(t, { cursor: 0, reviews: [{ ...review(), asing: 1 }], scores: [score({ text: ' Minum kopi ' })] })).json();
    expect([a.reviews, a.scores]).toEqual([[review()], [score()]]);
    const b = (await sync(t, { cursor: a.cursor, reviews: [review({ good: 'lama', updatedAt: 500 })], scores: [score({ rating: 'bad', updatedAt: 2000 })] })).json();
    expect(b.reviews).toEqual([review()]); // kalah: versi server dikirim balik
    expect((await sync(t, { cursor: 0 })).json()).toMatchObject({ reviews: [review()], scores: [{ rating: 'bad' }], categories: [], prefs: [] });
  });
  it('rencana, pasangan, dan riwayat target ikut tersimpan', async () => {
    const t = await register();
    const h = habit({ place: 'teras', pair: 'minum teh', tunedAt: '2026-12-20', past: [{ until: '2026-12-19', target: 10 }, { until: '2026-12-20', target: 11, times: 3 }] });
    await sync(t, { cursor: 0, habits: [h] });
    expect((await sync(t, { cursor: 0 })).json().habits).toEqual([h]);
  });
  it('menolak bentuk yang salah dan bukan array', async () => {
    const t = await register();
    expect((await sync(t, { cursor: 0, reviews: [review({ id: 'x' })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, scores: 'x' })).statusCode).toBe(400);
  });
});
