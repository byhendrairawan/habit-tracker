import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { type BuddyHabit, type BuddyList, type BuddyShare, isValidKey } from '@habit/core';
import type { DB } from './db';

const MAX_LINKS = 5;
const MAX_HABITS = 12;
const INVITE_MS = 7 * 86_400_000;
const CHEER_MAX = 120;
/** Penyemangat per teman per 24 jam, dan lama disimpan. */
const CHEERS_A_DAY = 10;
const CHEER_KEEP_MS = 30 * 86_400_000;

type Pre = { preHandler: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> };
type Row = {
  id: string; owner_id: string; viewer_id: string | null; code: string | null; code_expires: number | null; habits: string; share: string | null;
  owner_name: string; viewer_name: string | null; updated_at: number;
};

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replaceAll('\0', '').trim().slice(0, max) : '');
const idList = (v: unknown): string[] | null =>
  Array.isArray(v) && v.length >= 1 && v.length <= MAX_HABITS && v.every((x) => typeof x === 'string' && x.length >= 1 && x.length <= 64) ? [...new Set(v as string[])] : null;

/** Hanya kolom yang dikenal yang disimpan, supaya teman tidak pernah menerima lebih dari yang dijanjikan di layar. */
function pickShare(v: unknown, allowed: string[]): BuddyShare | null {
  const o = v as { date?: unknown; habits?: unknown } | null;
  if (!o || typeof o.date !== 'string' || !isValidKey(o.date) || !Array.isArray(o.habits) || o.habits.length > MAX_HABITS) return null;
  const habits: BuddyHabit[] = [];
  for (const h of o.habits as Record<string, unknown>[]) {
    if (!h || typeof h !== 'object' || !allowed.includes(h.id as string)) continue;
    const week = typeof h.week === 'string' && /^[dpmsox]{7}$/.test(h.week) ? h.week : null;
    const streak = Number.isInteger(h.streak) && (h.streak as number) >= 0 ? (h.streak as number) : 0;
    const name = text(h.name, 80);
    if (!week || !name) return null;
    habits.push({ id: h.id as string, name, icon: text(h.icon, 16), color: /^#[0-9a-f]{6}$/i.test(String(h.color)) ? String(h.color) : '#56657a', week, streak, unit: h.unit === 'weeks' || h.unit === 'months' ? h.unit : 'days' });
  }
  return { date: o.date, habits };
}

/** Teman penyemangat: satu arah. Pemilik memilih kebiasaan dan mengundang satu orang; orang itu melihat ringkasannya dan bisa mengirim semangat. */
export function buddyRoutes(app: FastifyInstance, db: DB, auth: Pre, limited: object, makeCode: (n: number) => string, normCode: (s: unknown) => string) {
  const owned = (id: string, userId: string) => db.get<Row>('SELECT * FROM buddies WHERE id = ? AND owner_id = ?', id, userId);

  app.get('/api/buddies', auth, async (req): Promise<BuddyList> => {
    const me = req.userId!;
    const t = Date.now();
    await db.run('DELETE FROM buddies WHERE owner_id = ? AND viewer_id IS NULL AND code_expires < ?', me, t);
    const rows = await db.all<Row>('SELECT * FROM buddies WHERE owner_id = ? OR viewer_id = ? ORDER BY created_at', me, me);
    const cheers = await db.all<{ id: string; buddy_id: string; text: string; created_at: number; seen: number }>(
      'SELECT c.id, c.buddy_id, c.text, c.created_at, c.seen FROM cheers c JOIN buddies b ON b.id = c.buddy_id WHERE b.owner_id = ? AND c.created_at > ? ORDER BY c.created_at DESC', me, t - CHEER_KEEP_MS);
    const mineLast = await db.all<{ buddy_id: string; at: number }>(
      'SELECT c.buddy_id, MAX(c.created_at) AS at FROM cheers c JOIN buddies b ON b.id = c.buddy_id WHERE b.viewer_id = ? GROUP BY c.buddy_id', me);
    return {
      mine: rows.filter((r) => r.owner_id === me).map((r) => ({
        id: r.id, habits: JSON.parse(r.habits) as string[], joined: !!r.viewer_id, name: r.viewer_name ?? '',
        ...(!r.viewer_id && r.code && { code: r.code, expiresAt: Number(r.code_expires) }),
        cheers: cheers.filter((c) => c.buddy_id === r.id).map((c) => ({ id: c.id, text: c.text, at: Number(c.created_at), seen: Number(c.seen) === 1 })),
      })),
      watching: rows.filter((r) => r.viewer_id === me).map((r) => ({
        id: r.id, name: r.owner_name, share: r.share ? (JSON.parse(r.share) as BuddyShare) : null, updatedAt: Number(r.updated_at),
        cheeredAt: Number(mineLast.find((c) => c.buddy_id === r.id)?.at ?? 0) || null,
      })),
    };
  });

  app.post('/api/buddies', auth, async (req, reply) => {
    const b = (req.body ?? {}) as { habits?: unknown; name?: unknown; share?: unknown };
    const habits = idList(b.habits);
    if (!habits) return reply.code(400).send({ error: 'Pilih 1 sampai 12 kebiasaan' });
    const t = Date.now();
    // Balasan dikirim setelah transaksi tersimpan. Bila dikirim dari dalamnya, kode bisa dipakai sebelum barisnya terlihat di Postgres.
    const made = await db.tx(async (tx) => {
      if (tx.dialect === 'pg') await tx.get('SELECT 1 FROM users WHERE id = ? FOR NO KEY UPDATE', req.userId!);
      await tx.run('DELETE FROM buddies WHERE owner_id = ? AND viewer_id IS NULL AND code_expires < ?', req.userId!, t);
      const n = await tx.get<{ n: number }>('SELECT COUNT(*) AS n FROM buddies WHERE owner_id = ?', req.userId!);
      if (Number(n!.n) >= MAX_LINKS) return null;
      const id = randomUUID();
      const code = makeCode(8);
      const share = pickShare(b.share, habits);
      await tx.run('INSERT INTO buddies (id, owner_id, code, code_expires, habits, share, owner_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id, req.userId!, code, t + INVITE_MS, JSON.stringify(habits), share && JSON.stringify(share), text(b.name, 40), t, t);
      return { id, code, expiresAt: t + INVITE_MS };
    });
    if (!made) return reply.code(409).send({ error: `Paling banyak ${MAX_LINKS} teman` });
    return reply.code(201).send(made);
  });

  app.post('/api/buddies/join', { ...auth, ...limited }, async (req, reply) => {
    const b = (req.body ?? {}) as { code?: unknown; name?: unknown };
    const code = normCode(b.code);
    const row = code ? await db.get<Row>('SELECT * FROM buddies WHERE code = ? AND viewer_id IS NULL', code) : undefined;
    if (!row || Number(row.code_expires) < Date.now()) return reply.code(404).send({ error: 'Kode undangan tidak valid atau sudah kedaluwarsa' });
    if (row.owner_id === req.userId) return reply.code(400).send({ error: 'Ini kode undanganmu sendiri. Kirimkan ke temanmu.' });
    const r = await db.run('UPDATE buddies SET viewer_id = ?, viewer_name = ?, code = NULL, code_expires = NULL WHERE id = ? AND viewer_id IS NULL', req.userId!, text(b.name, 40), row.id);
    if (!r.changes) return reply.code(404).send({ error: 'Kode undangan tidak valid atau sudah kedaluwarsa' });
    return { id: row.id, name: row.owner_name };
  });

  // Perangkat pemilik mengirim ringkasan terbaru, atau mengganti kebiasaan yang dibagikan.
  app.post('/api/buddies/:id', auth, async (req, reply) => {
    const { id } = req.params as { id: string };
    const row = await owned(id, req.userId!);
    if (!row) return reply.code(404).send({ error: 'Teman tidak ditemukan' });
    const b = (req.body ?? {}) as { habits?: unknown; share?: unknown; name?: unknown };
    const habits = b.habits === undefined ? (JSON.parse(row.habits) as string[]) : idList(b.habits);
    if (!habits) return reply.code(400).send({ error: 'Pilih 1 sampai 12 kebiasaan' });
    const share = pickShare(b.share, habits);
    if (!share) return reply.code(400).send({ error: 'Permintaan tidak valid' });
    await db.run('UPDATE buddies SET habits = ?, share = ?, owner_name = ?, updated_at = ? WHERE id = ?',
      JSON.stringify(habits), JSON.stringify(share), b.name === undefined ? row.owner_name : text(b.name, 40), Date.now(), id);
    return { ok: true };
  });

  app.post('/api/buddies/:id/cheer', auth, async (req, reply) => {
    const { id } = req.params as { id: string };
    const msg = text((req.body as { text?: unknown } | undefined)?.text, CHEER_MAX);
    if (!msg) return reply.code(400).send({ error: 'Tulis pesannya dulu' });
    if (!(await db.get('SELECT 1 FROM buddies WHERE id = ? AND viewer_id = ?', id, req.userId!))) return reply.code(404).send({ error: 'Teman tidak ditemukan' });
    const t = Date.now();
    await db.run('DELETE FROM cheers WHERE buddy_id = ? AND created_at < ?', id, t - CHEER_KEEP_MS);
    const n = await db.get<{ n: number }>('SELECT COUNT(*) AS n FROM cheers WHERE buddy_id = ? AND created_at > ?', id, t - 86_400_000);
    if (Number(n!.n) >= CHEERS_A_DAY) return reply.code(429).send({ error: 'Cukup untuk hari ini. Kirim lagi besok.' });
    await db.run('INSERT INTO cheers (id, buddy_id, text, created_at) VALUES (?, ?, ?, ?)', randomUUID(), id, msg, t);
    return reply.code(201).send({ ok: true });
  });

  app.post('/api/buddies/seen', auth, async (req) => {
    await db.run('UPDATE cheers SET seen = 1 WHERE seen = 0 AND buddy_id IN (SELECT id FROM buddies WHERE owner_id = ?)', req.userId!);
    return { ok: true };
  });

  // Pemilik atau temannya bisa memutus kapan saja; ringkasan dan pesannya langsung terhapus.
  app.delete('/api/buddies/:id', auth, async (req, reply) => {
    const r = await db.run('DELETE FROM buddies WHERE id = ? AND (owner_id = ? OR viewer_id = ?)', (req.params as { id: string }).id, req.userId!, req.userId!);
    if (!r.changes) return reply.code(404).send({ error: 'Teman tidak ditemukan' });
    return { ok: true };
  });
}
