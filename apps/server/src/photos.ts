import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isPhotoId } from '@habit/core';
import type { DB } from './db';

/** Aplikasi mengecilkan foto lebih dulu; batas ini hanya pengaman. */
const PHOTO_BYTES = 1_500_000;
/** Ruang foto per akun. */
const ACCOUNT_BYTES = Number(process.env.PHOTO_QUOTA_MB ?? 60) * 1024 * 1024;

const isJpeg = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

type Pre = { preHandler: (req: FastifyRequest, reply: FastifyReply) => Promise<unknown> };

/** Foto pada catatan. Isinya tidak pernah berubah: foto baru selalu memakai id baru. */
export function photoRoutes(app: FastifyInstance, db: DB, auth: Pre) {
  app.addContentTypeParser('image/jpeg', { parseAs: 'buffer', bodyLimit: PHOTO_BYTES }, (_req, body, done) => done(null, body));

  app.post('/api/photos/:id', auth, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = req.body;
    if (!isPhotoId(id) || !Buffer.isBuffer(body) || !isJpeg(body)) return reply.code(400).send({ error: 'Foto tidak valid' });
    if (await db.get('SELECT 1 FROM photos WHERE user_id = ? AND id = ?', req.userId!, id)) return { ok: true };
    const used = await db.get<{ n: number | null }>('SELECT SUM(size) AS n FROM photos WHERE user_id = ?', req.userId!);
    if (Number(used?.n ?? 0) + body.length > ACCOUNT_BYTES) return reply.code(507).send({ error: 'Ruang foto di akun ini sudah penuh. Hapus beberapa foto lama.' });
    await db.run('INSERT INTO photos (user_id, id, data, size, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING', req.userId!, id, body, body.length, Date.now());
    return reply.code(201).send({ ok: true });
  });

  app.get('/api/photos/:id', auth, async (req, reply) => {
    const { id } = req.params as { id: string };
    const r = isPhotoId(id) ? await db.get<{ data: Uint8Array }>('SELECT data FROM photos WHERE user_id = ? AND id = ?', req.userId!, id) : undefined;
    if (!r) return reply.code(404).send({ error: 'Foto tidak ditemukan' });
    return reply.header('cache-control', 'private, max-age=31536000, immutable').type('image/jpeg').send(Buffer.from(r.data));
  });

  app.delete('/api/photos/:id', auth, async (req) => {
    await db.run('DELETE FROM photos WHERE user_id = ? AND id = ?', req.userId!, (req.params as { id: string }).id);
    return { ok: true };
  });
}
