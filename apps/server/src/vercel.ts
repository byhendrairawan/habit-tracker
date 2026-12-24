import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildApp } from './app';
import { type DB, openDb } from './db';
import { releaseFromEnv } from './env';

/**
 * Fungsi Vercel: satu instance Fastify dipakai ulang selama fungsi masih hangat.
 * Butuh env DATABASE_URL (Postgres, mis. Supabase pooler port 6543) dan JWT_SECRET (>= 32 karakter).
 */
let ready: Promise<Awaited<ReturnType<typeof buildApp>>> | undefined;

async function init() {
  const url = process.env.DATABASE_URL;
  const secret = process.env.JWT_SECRET;
  if (!url) throw new Error('DATABASE_URL belum diset');
  if (!secret || secret.length < 32) throw new Error('JWT_SECRET wajib diisi (minimal 32 karakter)');
  const db: DB = await openDb(url);
  const app = await buildApp({ dbPath: url, db, jwtSecret: secret, release: releaseFromEnv(), clientIpHeader: 'x-real-ip' });
  await app.ready();
  return app;
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  ready ??= init().catch((e) => {
    ready = undefined; // coba lagi pada permintaan berikutnya
    throw e;
  });
  try {
    const app = await ready;
    app.server.emit('request', req, res);
  } catch (e) {
    console.error(e);
    res.statusCode = 503;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ error: 'Server belum siap' }));
  }
}
