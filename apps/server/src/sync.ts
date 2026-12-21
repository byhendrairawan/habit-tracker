import { gunzipSync, gzipSync } from 'node:zlib';
import {
  type BackupData, type Category, type CheckIn, type Habit, type PrefsDoc, type SyncRequest, type SyncResponse,
  validateCategory, validateCheckIn, validateHabit, validatePrefs,
} from '@habit/core';
import { type DB, nextSeq, tx } from './db';

export const MAX_BATCH = 5000;
/** Toleransi jam klien di masa depan; lebih dari ini dipotong ke waktu server. */
const MAX_FUTURE_MS = 5 * 60 * 1000;
/** Lama titik pemulihan harian disimpan. */
export const SNAPSHOT_DAYS = 30;

export class SyncError extends Error {
  constructor(message: string, public details?: unknown) {
    super(message);
  }
}

export function parseSyncRequest(body: unknown): SyncRequest {
  if (!body || typeof body !== 'object') throw new SyncError('Body harus objek');
  const b = body as Record<string, unknown>;
  const cursor = b.cursor ?? 0;
  if (typeof cursor !== 'number' || !Number.isInteger(cursor) || cursor < 0) throw new SyncError('cursor tidak valid');
  const habits = b.habits ?? [];
  const checkins = b.checkins ?? [];
  const categories = b.categories ?? [];
  const prefs = b.prefs ?? [];
  if (![habits, checkins, categories, prefs].every(Array.isArray)) throw new SyncError('habits/checkins/categories/prefs harus array');
  const all = [habits, checkins, categories, prefs] as unknown[][];
  if (all.reduce((n, a) => n + a.length, 0) > MAX_BATCH) throw new SyncError(`Maksimal ${MAX_BATCH} record per sinkronisasi`);
  const errors: { type: string; index: number; field: string }[] = [];
  const check = (type: string, list: unknown[], fn: (x: unknown) => string | null) =>
    list.forEach((x, i) => {
      const e = fn(x);
      if (e) errors.push({ type, index: i, field: e });
    });
  check('habit', habits as unknown[], validateHabit);
  check('checkin', checkins as unknown[], validateCheckIn);
  check('category', categories as unknown[], validateCategory);
  check('prefs', prefs as unknown[], validatePrefs);
  if (errors.length) throw new SyncError('Record tidak valid', errors.slice(0, 20));
  return { cursor, habits: habits as Habit[], checkins: checkins as CheckIn[], categories: categories as Category[], prefs: prefs as PrefsDoc[] };
}

const pickHabit = (h: Habit): Habit => ({
  id: h.id, name: h.name.trim(), icon: h.icon, color: h.color, frequency: h.frequency, target: h.target, unit: h.unit,
  timeOfDay: h.timeOfDay, reminder: h.reminder, archived: h.archived, sortOrder: h.sortOrder, startDate: h.startDate,
  createdAt: h.createdAt, updatedAt: h.updatedAt, deleted: h.deleted,
  ...(h.reminders !== undefined && { reminders: h.reminders }),
  ...(h.kind !== undefined && { kind: h.kind }),
  ...(h.category !== undefined && { category: h.category }),
  ...(h.goalDays !== undefined && { goalDays: h.goalDays }),
  ...(h.health !== undefined && { health: h.health }),
});
const pickCategory = (c: Category): Category => ({
  id: c.id, name: c.name.trim(), icon: c.icon, color: c.color, sortOrder: c.sortOrder, updatedAt: c.updatedAt, deleted: c.deleted,
});
const pickPrefs = (p: PrefsDoc): PrefsDoc => ({ id: 'prefs', data: p.data, updatedAt: p.updatedAt, deleted: p.deleted });

type CRow = { id: string; habit_id: string; date: string; value: number; updated_at: number; deleted: number; note: string | null; mood: number | null };
const rowToCheckIn = (r: CRow): CheckIn => ({
  id: r.id, habitId: r.habit_id, date: r.date, value: r.value, updatedAt: r.updated_at, deleted: r.deleted === 1,
  ...(r.note != null && { note: r.note }),
  ...(r.mood != null && { mood: r.mood }),
});

/** Semua record dengan seq > cursor ditambah id yang ditolak (agar klien menerima versi server). */
function readSince(db: DB, userId: string, cursor: number, rejected: { habits: string[]; checkins: string[]; items: string[] }) {
  const hRows = db
    .prepare('SELECT data FROM habits WHERE user_id = ? AND (seq > ? OR id IN (SELECT value FROM json_each(?))) ORDER BY seq')
    .all(userId, cursor, JSON.stringify(rejected.habits)) as { data: string }[];
  const cRows = db
    .prepare(
      `SELECT id, habit_id, date, value, updated_at, deleted, note, mood FROM checkins
       WHERE user_id = ? AND (seq > ? OR id IN (SELECT value FROM json_each(?))) ORDER BY seq`,
    )
    .all(userId, cursor, JSON.stringify(rejected.checkins)) as CRow[];
  const iRows = db
    .prepare(`SELECT kind, data FROM items WHERE user_id = ? AND (seq > ? OR (kind || ':' || id) IN (SELECT value FROM json_each(?))) ORDER BY seq`)
    .all(userId, cursor, JSON.stringify(rejected.items)) as { kind: string; data: string }[];
  return {
    habits: hRows.map((r) => JSON.parse(r.data) as Habit),
    checkins: cRows.map(rowToCheckIn),
    categories: iRows.filter((r) => r.kind === 'category').map((r) => JSON.parse(r.data) as Category),
    prefs: iRows.filter((r) => r.kind === 'prefs').map((r) => JSON.parse(r.data) as PrefsDoc),
  };
}

/** Seluruh data pengguna saat ini (untuk ekspor dan titik pemulihan). */
export function exportAll(db: DB, userId: string): BackupData {
  return readSince(db, userId, 0, { habits: [], checkins: [], items: [] });
}

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Titik pemulihan harian: sebelum perubahan pertama hari ini diterapkan, simpan salinan data
 * (terkompresi) agar penghapusan yang tidak sengaja bisa dibatalkan. Disimpan 30 hari.
 */
export function ensureSnapshot(db: DB, userId: string, now = Date.now()) {
  const day = dayOf(now);
  if (db.prepare('SELECT 1 FROM snapshots WHERE user_id = ? AND day = ?').get(userId, day)) return false;
  const data = exportAll(db, userId);
  const habits = data.habits.filter((h) => !h.deleted).length;
  const checkins = data.checkins.filter((c) => !c.deleted).length;
  if (habits === 0 && checkins === 0) return false;
  db.prepare('INSERT INTO snapshots (user_id, day, created_at, habits, checkins, data) VALUES (?, ?, ?, ?, ?, ?)').run(
    userId, day, now, habits, checkins, gzipSync(JSON.stringify(data)),
  );
  db.prepare('DELETE FROM snapshots WHERE user_id = ? AND day < ?').run(userId, dayOf(now - SNAPSHOT_DAYS * 86_400_000));
  return true;
}

export function listSnapshots(db: DB, userId: string) {
  return db.prepare('SELECT day, created_at AS createdAt, habits, checkins FROM snapshots WHERE user_id = ? ORDER BY day DESC').all(userId) as {
    day: string; createdAt: number; habits: number; checkins: number;
  }[];
}

export function readSnapshot(db: DB, userId: string, day: string): (BackupData & { day: string; createdAt: number }) | null {
  const r = db.prepare('SELECT created_at, data FROM snapshots WHERE user_id = ? AND day = ?').get(userId, day) as { created_at: number; data: Uint8Array } | undefined;
  if (!r) return null;
  return { day, createdAt: r.created_at, ...(JSON.parse(gunzipSync(r.data).toString('utf8')) as BackupData) };
}

export function applySync(db: DB, userId: string, req: SyncRequest, now = Date.now()): SyncResponse {
  return tx(db, () => {
    const incoming = req.habits.length + req.checkins.length + (req.categories?.length ?? 0) + (req.prefs?.length ?? 0);
    if (incoming > 0) ensureSnapshot(db, userId, now);
    const clamp = (t: number) => (t > now + MAX_FUTURE_MS ? now : t);
    const rejected = { habits: [] as string[], checkins: [] as string[], items: [] as string[] };

    const getH = db.prepare('SELECT updated_at FROM habits WHERE user_id = ? AND id = ?');
    const putH = db.prepare(
      `INSERT INTO habits (user_id, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq`,
    );
    for (const raw of req.habits) {
      const h = pickHabit({ ...raw, updatedAt: clamp(raw.updatedAt) });
      const cur = getH.get(userId, h.id) as { updated_at: number } | undefined;
      if (cur && h.updatedAt <= cur.updated_at) {
        rejected.habits.push(h.id);
        continue;
      }
      putH.run(userId, h.id, JSON.stringify(h), h.updatedAt, h.deleted ? 1 : 0, nextSeq(db));
    }

    const getC = db.prepare('SELECT id, habit_id, date, value, updated_at, deleted, note, mood FROM checkins WHERE user_id = ? AND id = ?');
    const putC = db.prepare(
      `INSERT INTO checkins (user_id, id, habit_id, date, value, updated_at, deleted, seq, note, mood) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq,
         note = excluded.note, mood = excluded.mood`,
    );
    for (const raw of req.checkins) {
      const { base, ...rest } = raw;
      let c: CheckIn = { ...rest, updatedAt: clamp(raw.updatedAt) };
      const cur = getC.get(userId, c.id) as CRow | undefined;
      // Hitungan dari dua perangkat: terapkan selisih lokal di atas nilai server, bukan menimpa.
      if (cur && base !== undefined && c.value >= 0 && cur.value >= 0 && (cur.value !== base || c.updatedAt <= cur.updated_at)) {
        const value = Math.max(0, Math.round((cur.value + (c.value - base)) * 1000) / 1000);
        const mine = c.updatedAt > cur.updated_at;
        const note = mine ? c.note : cur.note ?? undefined;
        const mood = mine ? c.mood : cur.mood ?? undefined;
        c = {
          id: c.id, habitId: c.habitId, date: c.date, value, updatedAt: Math.max(cur.updated_at, c.updatedAt) + 1,
          deleted: value === 0 && !note && !mood, ...(note && { note }), ...(mood && { mood }),
        };
      } else if (cur && c.updatedAt <= cur.updated_at) {
        rejected.checkins.push(c.id);
        continue;
      }
      putC.run(userId, c.id, c.habitId, c.date, c.value, c.updatedAt, c.deleted ? 1 : 0, nextSeq(db), c.note ?? null, c.mood ?? null);
    }

    const getI = db.prepare('SELECT updated_at FROM items WHERE user_id = ? AND kind = ? AND id = ?');
    const putI = db.prepare(
      `INSERT INTO items (user_id, kind, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, kind, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq`,
    );
    const items: [string, Category | PrefsDoc][] = [
      ...(req.categories ?? []).map((c) => ['category', pickCategory(c)] as [string, Category]),
      ...(req.prefs ?? []).map((p) => ['prefs', pickPrefs(p)] as [string, PrefsDoc]),
    ];
    for (const [kind, raw] of items) {
      const r = { ...raw, updatedAt: clamp(raw.updatedAt) };
      const cur = getI.get(userId, kind, r.id) as { updated_at: number } | undefined;
      if (cur && r.updatedAt <= cur.updated_at) {
        rejected.items.push(`${kind}:${r.id}`);
        continue;
      }
      putI.run(userId, kind, r.id, JSON.stringify(r), r.updatedAt, r.deleted ? 1 : 0, nextSeq(db));
    }

    const out = readSince(db, userId, req.cursor, rejected);
    const maxRow = db
      .prepare(
        `SELECT MAX(m) AS m FROM (SELECT MAX(seq) AS m FROM habits WHERE user_id = ? UNION ALL SELECT MAX(seq) FROM checkins WHERE user_id = ?
         UNION ALL SELECT MAX(seq) FROM items WHERE user_id = ?)`,
      )
      .get(userId, userId, userId) as { m: number | null };
    return { cursor: Math.max(req.cursor, maxRow.m ?? 0), ...out };
  });
}
