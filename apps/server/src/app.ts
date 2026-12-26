import { createHash, randomInt, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import { Tokens, hashPassword, verifyPassword } from './auth';
import { buddyRoutes } from './buddies';
import { type DB, openDb } from './db';
import { photoRoutes } from './photos';
import { SyncError, applySync, exportAll, listSnapshots, parseSyncRequest, readSnapshot } from './sync';

export interface AppOptions {
  /** Path file SQLite, ':memory:', atau URL postgres://... */
  dbPath: string;
  /** Database yang sudah dibuka (dipakai ulang antar pemanggilan serverless). */
  db?: DB;
  jwtSecret: string;
  staticDir?: string;
  logger?: boolean;
  /** Batas percobaan login/daftar per IP per menit. */
  authRateLimit?: number;
  /** Header berisi alamat pengirim yang selalu ditimpa oleh proksi hosting (mis. 'fly-client-ip'), jadi tidak bisa dipalsukan. */
  clientIpHeader?: string;
  /** Info rilis untuk pemeriksa pembaruan di aplikasi. */
  release?: ReleaseInfo;
}

export interface ReleaseInfo {
  notes?: string;
  url?: string;
  downloads?: Partial<Record<'android' | 'windows' | 'linux' | 'web', string>>;
}

/** Harus sama dengan versi di package.json (dicek oleh tes). */
export const VERSION = '1.21.0';
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,63}$/;

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
    sessionId?: string | null;
    tokenAge?: number;
  }
}

/** Huruf kode tanpa yang mirip (0/O, 1/I/L). */
const CODE_ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const makeCode = (n: number) => Array.from({ length: n }, () => CODE_ABC[randomInt(CODE_ABC.length)]).join('');
const normCode = (s: unknown) => (typeof s === 'string' ? s.toUpperCase().replace(/[^A-Z0-9]/g, '') : '');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const PAIR_TTL_MS = 5 * 60_000;
/** Token diganti yang baru bila umurnya sudah sekian, supaya perangkat yang dipakai tidak pernah keluar sendiri. */
const RENEW_AFTER_MS = 24 * 60 * 60_000;
/** Batas kata sandi salah per akun, dari alamat mana pun. */
const LOGIN_TRIES = 20;
const LOGIN_WINDOW_MS = 15 * 60_000;
/** Proksi di jaringan sendiri (Caddy, cloudflared). Alamat kiriman pihak lain di X-Forwarded-For tidak dipercaya. */
const OWN_PROXIES = 'loopback, linklocal, uniquelocal';

/** Halaman petunjuk untuk QR yang dibuka dengan kamera HP. */
function landing(url?: string) {
  const link = url && /^https:\/\/[^\s"'<>]+$/.test(url) ? `<p>Belum punya aplikasinya? <a href="${url}">Unduh Habitku</a>.</p>` : '';
  return `<!doctype html>
<html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Habitku</title>
<style>:root{color-scheme:light dark}body{font:17px/1.6 system-ui,sans-serif;max-width:32rem;margin:0 auto;padding:3rem 1.5rem}h1{font-size:1.4rem;line-height:1.3}li{margin:.4rem 0}</style></head>
<body><h1>Pindai kode ini dari aplikasi Habitku</h1>
<ol><li>Buka Habitku di HP ini.</li><li>Buka Pengaturan, lalu Akun, lalu pilih Kode / QR.</li><li>Tekan Pindai QR dan arahkan ke kode yang sama.</li></ol>
${link}</body></html>`;
}

/** Info perangkat dari body permintaan masuk (nama dipotong, platform dibatasi). */
function deviceOf(body: unknown) {
  const d = (body as { device?: { name?: unknown; platform?: unknown } } | undefined)?.device;
  const platform = ['android', 'windows', 'linux', 'web'].includes(d?.platform as string) ? (d!.platform as string) : 'web';
  const name = typeof d?.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 60) : platform;
  return { name, platform };
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({ logger: opts.logger ?? false, bodyLimit: 5 * 1024 * 1024, trustProxy: OWN_PROXIES });
  const db = opts.db ?? (await openDb(opts.dbPath));
  const tokens = new Tokens(opts.jwtSecret);
  if (!opts.db) app.addHook('onClose', async () => db.close());

  // Pesan bawaan Fastify berbahasa Inggris dan tampil apa adanya di aplikasi.
  app.setErrorHandler((e: { statusCode?: number }, req, reply) => {
    const code = e.statusCode && e.statusCode >= 400 ? e.statusCode : 500;
    if (code >= 500) req.log.error(e);
    const error = code === 429 ? 'Terlalu banyak percobaan. Coba lagi satu menit lagi.' : code === 413 ? 'Data yang dikirim terlalu besar'
      : code >= 500 ? 'Server sedang bermasalah. Coba lagi nanti.' : 'Permintaan tidak valid';
    return reply.code(code).send({ error });
  });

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
    await db.run('INSERT INTO sessions (id, user_id, name, platform, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?)', sid, userId, dev.name, dev.platform, t, t);
    return tokens.sign(userId, sid);
  };
  /** Cabut semua sesi (kecuali `keep`) dan token lama tanpa sesi. */
  const revokeSessions = async (userId: string, keep: string | null) => {
    const t = Date.now();
    await db.run('UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND id IS DISTINCT FROM ?', t, userId, keep);
    await db.run('UPDATE users SET tokens_valid_after = ? WHERE id = ?', t, userId);
    // Kode pasangan yang belum dipakai juga jalan masuk ke akun.
    await db.run('DELETE FROM pair_codes WHERE user_id = ?', userId);
  };
  const ipHeader = opts.clientIpHeader;
  await app.register(rateLimit, {
    global: false,
    keyGenerator: (req) => {
      const v = ipHeader ? req.headers[ipHeader] : undefined;
      return typeof v === 'string' && v ? v : req.ip;
    },
  });

  /** Catat satu percobaan masuk ke akun ini; false bila sudah melewati batas. Dicatat sebelum sandi diperiksa agar percobaan serentak ikut terhitung. */
  const mayTry = async (key: string) => {
    const t = Date.now();
    await db.run('DELETE FROM login_tries WHERE reset_at < ?', t);
    const r = await db.get<{ n: number }>(
      'INSERT INTO login_tries (key, n, reset_at) VALUES (?, 1, ?) ON CONFLICT (key) DO UPDATE SET n = login_tries.n + 1 RETURNING n', key, t + LOGIN_WINDOW_MS);
    return r!.n <= LOGIN_TRIES;
  };

  const requireAuth = async (req: FastifyRequest, reply: FastifyReply) => {
    const h = req.headers.authorization;
    const tok = h?.startsWith('Bearer ') ? await tokens.verify(h.slice(7)) : null;
    const deny = () => reply.code(401).send({ error: 'Sesi tidak valid, silakan masuk lagi' });
    if (!tok) return deny();
    const u = await db.get('SELECT tokens_valid_after FROM users WHERE id = ?', tok.userId) as { tokens_valid_after: number } | undefined;
    if (!u) return deny();
    if (tok.sid) {
      const s = await db.get('SELECT last_seen, revoked_at FROM sessions WHERE id = ? AND user_id = ?', tok.sid, tok.userId) as
        | { last_seen: number; revoked_at: number | null } | undefined;
      if (!s || s.revoked_at) return deny();
      if (Date.now() - s.last_seen > 60_000) await db.run('UPDATE sessions SET last_seen = ? WHERE id = ?', Date.now(), tok.sid);
    } else if (tok.iat < u.tokens_valid_after) return deny();
    req.userId = tok.userId;
    req.sessionId = tok.sid;
    req.tokenAge = Date.now() - tok.iat;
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
    if (await db.get('SELECT 1 FROM users WHERE email = ?', email.toLowerCase()))
      return reply.code(409).send({ error: 'Email sudah terdaftar' });
    const id = randomUUID();
    // Dua pendaftaran bersamaan bisa sama-sama lolos pemeriksaan di atas; yang kedua tidak menyisipkan apa pun.
    const added = await db.run('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING',
      id, email.toLowerCase(), await hashPassword(password), Date.now(),
    );
    if (!added.changes) return reply.code(409).send({ error: 'Email sudah terdaftar' });
    return reply.code(201).send({ token: await startSession(id, req.body), user: { id, email: email.toLowerCase() } });
  });

  app.post('/api/auth/login', authLimit, async (req, reply) => {
    const { email, password } = (req.body ?? {}) as { email?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string') return reply.code(400).send({ error: 'Email dan kata sandi wajib' });
    const u = await db.get('SELECT id, email, password_hash FROM users WHERE email = ?', email.toLowerCase()) as
      | { id: string; email: string; password_hash: string }
      | undefined;
    const key = sha(email.toLowerCase());
    if (!(await mayTry(key))) return reply.code(429).send({ error: 'Terlalu banyak percobaan untuk akun ini. Coba lagi 15 menit lagi, atau masuk dengan kode dari perangkat lain.' });
    // Tetap jalankan scrypt walau user tidak ada agar waktu respons seragam.
    const ok = await verifyPassword(password, u?.password_hash ?? 'scrypt$16384$AAAAAAAAAAAAAAAAAAAAAA==$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=');
    if (!u || !ok) return reply.code(401).send({ error: 'Email atau kata sandi salah' });
    await db.run('DELETE FROM login_tries WHERE key = ?', key);
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email } };
  });

  // Lupa kata sandi: pakai satu kode pemulihan, atur sandi baru, keluarkan semua perangkat.
  app.post('/api/auth/recover', authLimit, async (req, reply) => {
    const { email, code, password } = (req.body ?? {}) as { email?: unknown; code?: unknown; password?: unknown };
    if (typeof email !== 'string' || typeof password !== 'string') return reply.code(400).send({ error: 'Data tidak lengkap' });
    if (password.length < 8 || password.length > 128) return reply.code(400).send({ error: 'Kata sandi 8–128 karakter' });
    const u = await db.get('SELECT id, email FROM users WHERE email = ?', email.toLowerCase()) as { id: string; email: string } | undefined;
    const hash = sha(normCode(code));
    // Ditandai terpakai dan diperiksa dalam satu perintah, supaya satu kode tidak bisa dipakai dua kali bersamaan.
    const used = u && (await db.run('UPDATE recovery_codes SET used_at = ? WHERE user_id = ? AND hash = ? AND used_at IS NULL', Date.now(), u.id, hash));
    if (!u || !used?.changes) return reply.code(401).send({ error: 'Email atau kode pemulihan salah' });
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(password), u.id);
    await revokeSessions(u.id, null);
    const left = (await db.get('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', u.id) as { n: number }).n;
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email }, codesLeft: left };
  });

  // Pasangkan perangkat: perangkat yang sudah masuk membuat kode sekali pakai (QR), perangkat baru menukarnya.
  app.post('/api/pair', { preHandler: requireAuth }, async (req) => {
    await db.run('DELETE FROM pair_codes WHERE expires_at < ? OR user_id = ?', Date.now(), req.userId!);
    const code = makeCode(8);
    const expiresAt = Date.now() + PAIR_TTL_MS;
    await db.run('INSERT INTO pair_codes (code, user_id, expires_at) VALUES (?, ?, ?)', code, req.userId!, expiresAt);
    return { code, expiresAt };
  });
  app.post('/api/pair/claim', authLimit, async (req, reply) => {
    const code = normCode((req.body as { code?: unknown } | undefined)?.code);
    const row = await db.get('SELECT user_id, expires_at FROM pair_codes WHERE code = ?', code) as { user_id: string; expires_at: number } | undefined;
    if (!row || row.expires_at < Date.now() || !(await db.run('DELETE FROM pair_codes WHERE code = ?', code)).changes)
      return reply.code(404).send({ error: 'Kode tidak valid atau sudah kedaluwarsa' });
    const u = await db.get('SELECT id, email FROM users WHERE id = ?', row.user_id) as { id: string; email: string };
    return { token: await startSession(u.id, req.body), user: { id: u.id, email: u.email } };
  });

  // Perangkat yang tersambung ke akun.
  app.get('/api/sessions', { preHandler: requireAuth }, async (req) => {
    const rows = await db.all<{ id: string }>(
      'SELECT id, name, platform, created_at AS "createdAt", last_seen AS "lastSeen" FROM sessions WHERE user_id = ? AND revoked_at IS NULL ORDER BY last_seen DESC',
      req.userId!,
    );
    return { sessions: rows.map((r) => ({ ...r, current: r.id === req.sessionId })) };
  });
  app.delete('/api/sessions/:id', { preHandler: requireAuth }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = await db.run('UPDATE sessions SET revoked_at = ? WHERE id = ? AND user_id = ? AND revoked_at IS NULL', Date.now(), id, req.userId!);
    if (!r.changes) return reply.code(404).send({ error: 'Perangkat tidak ditemukan' });
    return { ok: true };
  });
  app.post('/api/sessions/revoke-others', { preHandler: requireAuth }, async (req) => {
    await revokeSessions(req.userId!, req.sessionId ?? null);
    // Token lama tanpa sesi ikut dicabut: beri token baru bila perangkat ini memakai token lama.
    return { ok: true, ...(!req.sessionId && { token: await startSession(req.userId!, req.body) }) };
  });

  // Akun: ganti kata sandi dan kode pemulihan.
  const checkPassword = async (userId: string, pw: unknown) => {
    const u = await db.get('SELECT password_hash FROM users WHERE id = ?', userId) as { password_hash: string };
    return typeof pw === 'string' && (await verifyPassword(pw, u.password_hash));
  };
  app.post('/api/account/password', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    const { current, next } = (req.body ?? {}) as { current?: unknown; next?: unknown };
    if (!(await checkPassword(req.userId!, current))) return reply.code(403).send({ error: 'Kata sandi lama salah' });
    if (typeof next !== 'string' || next.length < 8 || next.length > 128) return reply.code(400).send({ error: 'Kata sandi baru 8–128 karakter' });
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', await hashPassword(next), req.userId!);
    await revokeSessions(req.userId!, req.sessionId ?? null);
    return { ok: true, ...(!req.sessionId && { token: await startSession(req.userId!, req.body) }) };
  });
  app.get('/api/account/recovery-codes', { preHandler: requireAuth }, async (req) => {
    const n = (await db.get('SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ? AND used_at IS NULL', req.userId!) as { n: number }).n;
    return { remaining: n };
  });
  app.post('/api/account/recovery-codes', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    if (!(await checkPassword(req.userId!, (req.body as { password?: unknown } | undefined)?.password))) return reply.code(403).send({ error: 'Kata sandi salah' });
    const codes = Array.from({ length: 8 }, () => `${makeCode(5)}-${makeCode(5)}`);
    await db.tx(async (t) => {
      await t.run('DELETE FROM recovery_codes WHERE user_id = ?', req.userId!);
      for (const c of codes) await t.run('INSERT INTO recovery_codes (user_id, hash) VALUES (?, ?)', req.userId!, sha(normCode(c)));
    });
    return { codes };
  });

  // Titik pemulihan harian di server.
  app.get('/api/snapshots', { preHandler: requireAuth }, async (req) => ({ snapshots: await listSnapshots(db, req.userId!) }));
  app.get('/api/snapshots/:day', { preHandler: requireAuth }, async (req, reply) => {
    const { day } = req.params as { day: string };
    const s = /^\d{4}-\d{2}-\d{2}$/.test(day) ? await readSnapshot(db, req.userId!, day) : null;
    if (!s) return reply.code(404).send({ error: 'Titik pemulihan tidak ditemukan' });
    return s;
  });

  app.get('/api/me', { preHandler: requireAuth }, async (req) => {
    return await db.get('SELECT id, email, created_at AS "createdAt" FROM users WHERE id = ?', req.userId!);
  });

  app.post('/api/sync', { preHandler: requireAuth }, async (req, reply) => {
    try {
      const out = await applySync(db, req.userId!, parseSyncRequest(req.body), Date.now(), req.sessionId);
      return { ...out, ...(req.tokenAge! > RENEW_AFTER_MS && { token: await tokens.sign(req.userId!, req.sessionId ?? undefined) }) };
    } catch (e) {
      if (e instanceof SyncError) return reply.code(400).send({ error: e.message, details: e.details });
      throw e;
    }
  });

  photoRoutes(app, db, { preHandler: requireAuth });
  buddyRoutes(app, db, { preHandler: requireAuth }, authLimit, makeCode, normCode);

  app.get('/api/export', { preHandler: requireAuth }, async (req) => {
    return { exportedAt: Date.now(), ...(await exportAll(db, req.userId!)) };
  });

  app.delete('/api/account', { preHandler: requireAuth, ...authLimit }, async (req, reply) => {
    const { password } = (req.body ?? {}) as { password?: unknown };
    const u = await db.get('SELECT password_hash FROM users WHERE id = ?', req.userId!) as { password_hash: string };
    if (typeof password !== 'string' || !(await verifyPassword(password, u.password_hash)))
      return reply.code(403).send({ error: 'Kata sandi salah' });
    await db.run('DELETE FROM users WHERE id = ?', req.userId!);
    return { ok: true };
  });

  if (opts.staticDir && existsSync(opts.staticDir)) {
    // Dimuat hanya bila perlu: di Vercel web disajikan CDN, dan dependensinya tidak cocok dengan loader fungsi.
    const { default: fastifyStatic } = await import('@fastify/static');
    await app.register(fastifyStatic, { root: opts.staticDir });
    app.setNotFoundHandler((req, reply) => {
      const path = req.url.split('?')[0] ?? '';
      if (req.method === 'GET' && !path.startsWith('/api/') && !/\.[a-z0-9]+$/i.test(path)) return reply.sendFile('index.html');
      return reply.code(404).send({ error: 'Tidak ditemukan' });
    });
  } else {
    // Tanpa versi web, QR pemasangan yang dibuka dengan kamera HP berakhir di sini.
    app.get('/', async (_req, reply) => reply.type('text/html; charset=utf-8').send(landing(opts.release?.url)));
  }

  return app;
}
