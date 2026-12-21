import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { Tokens, hashPassword, verifyPassword } from './auth';
import { openDb } from './db';
import { SyncError, applySync, parseSyncRequest } from './sync';

export interface AppOptions {
  dbPath: string;
  jwtSecret: string;
  staticDir?: string;
  logger?: boolean;
  /** Batas percobaan login/daftar per IP per menit. */
  authRateLimit?: number;
  /** Info rilis untuk pemeriksa pembaruan di aplikasi. */
  release?: ReleaseInfo;
}

export interface ReleaseInfo {
  notes?: string;
  url?: string;
  downloads?: Partial<Record<'android' | 'windows' | 'linux' | 'web', string>>;
}

/** Harus sama dengan versi di package.json (dicek oleh tes). */
export const VERSION = '1.4.0';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
  }
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 5 * 1024 * 1024, trustProxy: true });
  const db = openDb(opts.dbPath);
  const tokens = new Tokens(opts.jwtSecret);
  app.addHook('onClose', async () => db.close());

  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
      },
    },
  });
  // Auth memakai header Bearer (tanpa cookie), jadi origin lintas platform
  // (Electron file://, Capacitor https://localhost) aman untuk diizinkan.
  await app.register(cors, { origin: true, credentials: false, methods: ['GET', 'POST', 'DELETE'] });
  await app.register(rateLimit, { global: false });

  const requireAuth = async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const userId = h?.startsWith('Bearer ') ? await tokens.verify(h.slice(7)) : null;
    if (!userId || !db.prepare('SELECT 1 FROM users WHERE id = ?').get(userId)) {
      return reply.code(401).send({ error: 'Sesi tidak valid, silakan masuk lagi' });
    }
    req.userId = userId;
  };

  const authLimit = { config: { rateLimit: { max: opts.authRateLimit ?? 10, timeWindow: '1 minute' } } };

  app.get('/api/health', async () => ({ ok: true, version: VERSION, time: Date.now() }));

  // Versi terbaru untuk aplikasi: server di-deploy bersama setiap rilis, jadi versinya = rilis terbaru.
  app.get('/api/app/latest', async (_req, reply) => {
    reply.header('cache-control', 'no-store');
    const r = opts.release ?? {};
    const downloads = Object.fromEntries(Object.entries(r.downloads ?? {}).filter(([, v]) => typeof v === 'string' && /^https:\/\//.test(v)));
    return { version: VERSION, notes: r.notes ?? null, url: r.url && /^https:\/\//.test(r.url) ? r.url : null, downloads };
  });

  app.post('/api/auth/register', authLimit, async (req, reply) => {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== 'string' || !EMAIL.test(email)) return reply.code(400).send({ error: 'Email tidak valid' });
    if (typeof password !== 'string' || password.length < 8 || password.length > 128)
      return reply.code(400).send({ error: 'Kata sandi 8–128 karakter' });
    if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email))
      return reply.code(409).send({ error: 'Email sudah terdaftar' });
    const id = randomUUID();
    db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').run(
      id, email.toLowerCase(), await hashPassword(password), Date.now(),
    );
    return reply.code(201).send({ token: await tokens.sign(id), user: { id, email: email.toLowerCase() } });
  });

  app.post('/api/auth/login', authLimit, async (req, reply) => {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string') return reply.code(400).send({ error: 'Email dan kata sandi wajib' });
    const u = db.prepare('SELECT id, email, password_hash FROM users WHERE email = ?').get(email) as
      | { id: string; email: string; password_hash: string }
      | undefined;
    // Tetap jalankan scrypt walau user tidak ada agar waktu respons seragam.
    const ok = await verifyPassword(password, u?.password_hash ?? 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!u || !ok) return reply.code(401).send({ error: 'Email atau kata sandi salah' });
    return { token: await tokens.sign(u.id), user: { id: u.id, email: u.email } };
  });

  app.get('/api/me', { preHandler: requireAuth }, async (req) => {
    return db.prepare('SELECT id, email, created_at AS createdAt FROM users WHERE id = ?').get(req.userId!);
  });

  app.post('/api/sync', { preHandler: requireAuth }, async (req, reply) => {
    try {
      return applySync(db, req.userId!, parseSyncRequest(req.body));
    } catch (e) {
      if (e instanceof SyncError) return reply.code(400).send({ error: e.message, details: e.details });
      throw e;
    }
  });

  app.get('/api/export', { preHandler: requireAuth }, async (req) => {
    return { exportedAt: Date.now(), ...applySync(db, req.userId!, { cursor: 0, habits: [], checkins: [] }) };
  });

  app.delete('/api/account', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    const { password } = (req.body ?? {}) as { password?: unknown };
    const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.userId!) as { password_hash: string };
    if (typeof password !== 'string' || !(await verifyPassword(password, u.password_hash)))
      return reply.code(403).send({ error: 'Kata sandi salah' });
    db.prepare('DELETE FROM users WHERE id = ?').run(req.userId!);
    return { ok: true };
  });

  if (opts.staticDir && existsSync(opts.staticDir)) {
    await app.register(fastifyStatic, { root: opts.staticDir });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0] ?? '';
      if (req.method === 'GET' && !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path)) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Tidak ditemukan' });
    });
  }

  return app;
}
