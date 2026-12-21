import { createHash, randomInt, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fastifyStatic from '@fastify/static';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { Tokens, hashPassword, verifyPassword } from './auth';
import { openDb, tx } from './db';
import { SyncError, applySync, exportAll, listSnapshots, parseSyncRequest, readSnapshot } from './sync';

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
export const VERSION = '1.5.0';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
    sessionId?: string | null;
  }
}

/** Huruf kode tanpa yang mirip (0/O, 1/I/L). */
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const makeCode = (n: number) => Array.from({ length: n }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('');
const normCode = (s: unknown) => (typeof s === 'string' ? s.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const PAIR_TTL_MS = 5 * 60_000;

/** Info perangkat dari body permintaan masuk (nama dipotong, platform dibatasi). */
function deviceOf(body: unknown) {
  const d = (body as { device?: { name?: unknown; platform?: unknown } } | undefined)?.device;
  const platform = ['android', 'windows', 'linux', 'web'].includes(d?.platform as string) ? (d!.platform as string) : 'web';
  const name = typeof d?.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 60) : platform;
  return { name, platform };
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

  /** Buat sesi perangkat baru dan token yang terikat padanya. */
  const startSession = async (userId: string, body: unknown) => {
    const dev = deviceOf(body);
    const sid = randomUUID();
    const t = Date.now();
    db.prepare('INSERT INTO sessions (id, user_id, name, platform, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)').run(sid, userId, dev.name, dev.platform, t, t);
    return tokens.sign(userId, sid);
  };
  /** Cabut semua sesi (kecuali `keep`) dan token lama tanpa sesi. */
  const revokeSessions = (userId: string, keep: string | null) => {
    const t = Date.now();
    db.prepare('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS NOT ?').run(t, userId, keep);
    db.prepare('UPDATE users SET tokens_valid_after = ? WHERE id = ?').run(t, userId);
  };
  await app.register(rateLimit, { global: false });

  const requireAuth = async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const tok = h?.startsWith('Bearer ') ? await tokens.verify(h.slice(7)) : null;
    const deny = () => reply.code(401).send({ error: 'Sesi tidak valid, silakan masuk lagi' });
    if (!tok) return deny();
    const u = db.prepare('SELECT tokens_valid_after FROM users WHERE id = ?').get(tok.userId) as { tokens_valid_after: number } | undefined;
    if (!u) return deny();
    if (tok.sid) {
      const s = db.prepare('SELECT last_seen, revoked_at FROM sessions WHERE id = ? AND user_id = ?').get(tok.sid, tok.userId) as
        | { last_seen: number; revoked_at: number | null } | undefined;
      if (!s || s.revoked_at) return deny();
      if (Date.now() - s.last_seen > 60_000) db.prepare('UPDATE sessions SET last_seen = ? WHERE id = ?').run(Date.now(), tok.sid);
    } else if (tok.iat < u.tokens_valid_after) return deny();
    req.userId = tok.userId;
    req.sessionId = tok.sid;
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
    return reply.code(201).send({ token: await startSession(id, req.body), user: { id, email: email.toLowerCase() } });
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
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email } };
  });

  // Lupa kata sandi: pakai satu kode pemulihan, atur sandi baru, keluarkan semua perangkat.
  app.post('/api/auth/recover', authLimit, async (req, reply) => {
    const { email, code, password } = (req.body ?? {}) as { email?: unknown; code?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string') return reply.code(400).send({ error: 'Data tidak lengkap' });
    if (password.length < 8 || password.length > 128) return reply.code(400).send({ error: 'Kata sandi 8–128 karakter' });
    const u = db.prepare('SELECT id, email FROM users WHERE email = ?').get(email) as { id: string; email: string } | undefined;
    const hash = sha(normCode(code));
    const row = u && (db.prepare('SELECT 1 FROM recovery_codes WHERE user_id = ? AND hash = ? AND used_at IS NULL').get(u.id, hash));
    if (!u || !row) return reply.code(401).send({ error: 'Email atau kode pemulihan salah' });
    db.prepare('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND hash = ?').run(Date.now(), u.id, hash);
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(password), u.id);
    revokeSessions(u.id, null);
    const left = (db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(u.id) as { n: number }).n;
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email }, codesLeft: left };
  });

  // Pasangkan perangkat: perangkat yang sudah masuk membuat kode sekali pakai (QR), perangkat baru menukarnya.
  app.post('/api/pair', { preHandler: requireAuth }, async (req) => {
    db.prepare('DELETE FROM pair_codes WHERE expires_at < ? OR user_id = ?').run(Date.now(), req.userId!);
    const code = makeCode(8);
    const expiresAt = Date.now() + PAIR_TTL_MS;
    db.prepare('INSERT INTO pair_codes (code, user_id, expires_at) VALUES (?, ?, ?)').run(code, req.userId!, expiresAt);
    return { code, expiresAt };
  });
  app.post('/api/pair/claim', authLimit, async (req, reply) => {
    const code = normCode((req.body as { code?: unknown } | undefined)?.code);
    const row = db.prepare('SELECT user_id, expires_at FROM pair_codes WHERE code = ?').get(code) as { user_id: string; expires_at: number } | undefined;
    if (!row || row.expires_at < Date.now()) return reply.code(404).send({ error: 'Kode tidak valid atau sudah kedaluwarsa' });
    db.prepare('DELETE FROM pair_codes WHERE code = ?').run(code);
    const u = db.prepare('SELECT id, email FROM users WHERE id = ?').get(row.user_id) as { id: string; email: string };
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email } };
  });

  // Perangkat yang tersambung ke akun.
  app.get('/api/sessions', { preHandler: requireAuth }, async (req) => {
    const rows = db
      .prepare('SELECT id, name, platform, created_at AS createdAt, last_seen AS lastSeen FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen DESC')
      .all(req.userId!) as { id: string }[];
    return { sessions: rows.map((r) => ({ ...r, current: r.id === req.sessionId })) };
  });
  app.delete('/api/sessions/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = db.prepare('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL').run(Date.now(), id, req.userId!);
    if (!r.changes) return reply.code(404).send({ error: 'Perangkat tidak ditemukan' });
    return { ok: true };
  });
  app.post('/api/sessions/revoke-others', { preHandler: requireAuth }, async (req) => {
    revokeSessions(req.userId!, req.sessionId ?? null);
    // Token lama tanpa sesi ikut dicabut: beri token baru bila perangkat ini memakai token lama.
    return { ok: true, ...(!req.sessionId && { token: await startSession(req.userId!, req.body) }) };
  });

  // Akun: ganti kata sandi dan kode pemulihan.
  const checkPassword = async (userId: string, pw: unknown) => {
    const u = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId) as { password_hash: string };
    return typeof pw === 'string' && (await verifyPassword(pw, u.password_hash));
  };
  app.post('/api/account/password', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    const { current, next } = (req.body ?? {}) as { current?: unknown; next?: unknown };
    if (!(await checkPassword(req.userId!, current))) return reply.code(403).send({ error: 'Kata sandi lama salah' });
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) return reply.code(400).send({ error: 'Kata sandi baru 8–128 karakter' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(await hashPassword(next), req.userId!);
    revokeSessions(req.userId!, req.sessionId ?? null);
    return { ok: true, ...(!req.sessionId && { token: await startSession(req.userId!, req.body) }) };
  });
  app.get('/api/account/recovery-codes', { preHandler: requireAuth }, async (req) => {
    const n = (db.prepare('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL').get(req.userId!) as { n: number }).n;
    return { remaining: n };
  });
  app.post('/api/account/recovery-codes', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    if (!(await checkPassword(req.userId!, (req.body as { password?: unknown } | undefined)?.password))) return reply.code(403).send({ error: 'Kata sandi salah' });
    const codes = Array.from({ length: 8 }, () => `${makeCode(5)}-${makeCode(5)}`);
    tx(db, () => {
      db.prepare('DELETE FROM recovery_codes WHERE user_id = ?').run(req.userId!);
      const put = db.prepare('INSERT INTO recovery_codes (user_id, hash) VALUES (?, ?)');
      for (const c of codes) put.run(req.userId!, sha(normCode(c)));
    });
    return { codes };
  });

  // Titik pemulihan harian di server.
  app.get('/api/snapshots', { preHandler: requireAuth }, async (req) => ({ snapshots: listSnapshots(db, req.userId!) }));
  app.get('/api/snapshots/:day', { preHandler: requireAuth }, async (req, reply) => {
    const { day } = req.params as { day: string };
    const s = /^\d{4}-\d{2}-\d{2}$/.test(day) ? readSnapshot(db, req.userId!, day) : null;
    if (!s) return reply.code(404).send({ error: 'Titik pemulihan tidak ditemukan' });
    return s;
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
    return { exportedAt: Date.now(), ...exportAll(db, req.userId!) };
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
