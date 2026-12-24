import type { Habit, Task } from '@habit/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app';
import { TEST_DB, resetDb } from './db';

let app: Awaited<ReturnType<typeof buildApp>>;
const sync = (token: string, payload: object) => app.inject({ method: 'POST', url: '/api/sync', headers: { authorization: `Bearer ${token}` }, payload });
async function register() {
  const r = await app.inject({ method: 'POST', url: '/api/auth/register', payload: { email: 'a@contoh.id', password: 'rahasia123' } });
  return r.json().token as string;
}
const habit = (p: Partial<Habit> = {}): Habit => ({ id: 'h1', name: 'Jalan kaki', icon: 'walk', color: '#14857a', frequency: { kind: 'daily' }, target: 8000, unit: 'langkah', timeOfDay: 'anytime', reminder: null, startDate: '2026-12-01', archived: false, sortOrder: 0, createdAt: 1, updatedAt: 1000, deleted: false, ...p });
const task = (p: Partial<Task> = {}): Task => ({ id: 't1', text: 'Bersihkan kamar', date: '2026-12-24', createdAt: 1, updatedAt: 1000, deleted: false, ...p });

beforeEach(async () => {
  await resetDb();
  app = await buildApp({ dbPath: TEST_DB, jwtSecret: 'x'.repeat(32), authRateLimit: 1000 });
});
afterEach(() => app.close());

describe('v1.13', () => {
  it('langkah, pengulangan, jumlah sekali ketuk, dan sasaran tersinkron; field asing dibuang', async () => {
    const t = await register();
    const h = habit({ step: 1000, aim: { total: 500_000, from: '2026-12-01', by: '2027-02-01' } });
    const x = task({ repeat: { every: 'week', from: '2026-12-24' }, steps: [{ text: 'Sapu', done: true }, { text: 'Pel', done: false }] });
    await sync(t, { cursor: 0, habits: [{ ...h, aim: { ...h.aim, asing: 1 } }], tasks: [{ ...x, repeat: { ...x.repeat, asing: 1 }, steps: x.steps!.map((s) => ({ ...s, asing: 1 })) }] });
    const r = (await sync(t, { cursor: 0 })).json();
    expect(r.habits[0]).toMatchObject({ step: 1000, aim: h.aim });
    expect(r.habits[0].aim).toEqual(h.aim);
    expect(r.tasks).toEqual([x]);
  });
  it('melepas sasaran dan pengulangan ikut tersimpan', async () => {
    const t = await register();
    await sync(t, { cursor: 0, habits: [habit({ step: 5, aim: { total: 10, from: '2026-12-01' } })], tasks: [task({ repeat: { every: 'day', from: '2026-12-24' } })] });
    await sync(t, { cursor: 0, habits: [habit({ updatedAt: 2000 })], tasks: [task({ updatedAt: 2000 })] });
    const r = (await sync(t, { cursor: 0 })).json();
    expect(r.habits[0].aim ?? null).toBeNull();
    expect(r.habits[0].step ?? null).toBeNull();
    expect(r.tasks).toEqual([task({ updatedAt: 2000 })]);
  });
  it('menolak bentuk yang salah', async () => {
    const t = await register();
    expect((await sync(t, { cursor: 0, habits: [habit({ step: -1 })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, habits: [habit({ aim: { total: 0, from: '2026-12-01' } })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, tasks: [task({ steps: 'x' as never })] })).statusCode).toBe(400);
    expect((await sync(t, { cursor: 0, tasks: [task({ repeat: { every: 'jam' as never, from: '2026-12-24' } })] })).statusCode).toBe(400);
  });
});
