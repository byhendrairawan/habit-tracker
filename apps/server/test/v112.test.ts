import type { DayNote, Task } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

let app: Awaited<ReturnType<typeof buildApp>>;
const sync = (token: string, payload: object) => app.inject({ method: 'POST', url: '/api/sync', headers: { authorization: `Bearer ${token}` }, payload });
async function register() {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'a@contoh.id', password: 'rahasia123' } });
  return r.json().token as string;
}
const task = (p: Partial<Task> = {}): Task => ({ id: 't1', text: 'Bayar listrik', date: '2026-12-24', time: '09:00', createdAt: 1, updatedAt: 1000, deleted: false, ...p });
const day = (p: Partial<DayNote> = {}): DayNote => ({ id: '2026-12-24', note: 'Hari yang baik', mood: 4, updatedAt: 1000, deleted: false, ...p });

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

describe('v1.12', () => {
  it('tugas dan catatan hari tersinkron, LWW, field asing dibuang', async () => {
    const t = await register();
    const a = (await sync(t, { cursor: 0, tasks: [{ ...task(), asing: 1 }], days: [{ ...day(), asing: 1 }] })).json();
    expect([a.tasks, a.days]).toEqual([[task()], [day()]]);
    const done = task({ doneOn: '2026-12-25', updatedAt: 2000 });
    const b = (await sync(t, { cursor: a.cursor, tasks: [done], days: [day({ note: 'lama', updatedAt: 500 })] })).json();
    expect([b.tasks, b.days]).toEqual([[done], [day()]]);
    expect((await sync(t, { cursor: 0 })).json()).toMatchObject({ tasks: [done], days: [day()], reviews: [], scores: [] });
  });
  it('mengosongkan jam dan suasana hati ikut tersimpan', async () => {
    const t = await register();
    await sync(t, { cursor: 0, tasks: [task()], days: [day()] });
    const { time: _t, ...plain } = task({ updatedAt: 2000 });
    const { mood: _m, ...calm } = day({ updatedAt: 2000 });
    await sync(t, { cursor: 0, tasks: [plain], days: [calm] });
    const r = (await sync(t, { cursor: 0 })).json();
    expect([r.tasks, r.days]).toEqual([[plain], [calm]]);
  });
  it('menolak bentuk yang salah', async () => {
    const t = await register();
    expect((await sync(t, { cursor: 0, tasks: [task({ date: 'besok' })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, days: [day({ mood: 9 })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, days: 'x' })).statusCode).toBe(400);
  });
});
