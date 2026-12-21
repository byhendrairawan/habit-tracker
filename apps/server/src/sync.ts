import { type CheckIn, type Habit, type SyncRequest, type SyncResponse, validateCheckIn, validateHabit } from '@habit/core';
import { type DB, nextSeq, tx } from './db';

export const MAX_BATCH = 5000;
/** Toleransi jam klien di masa depan; lebih dari ini dipotong ke waktu server. */
const MAX_FUTURE_MS = 5 * 60 * 1000;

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
  if (!Array.isArray(habits) || !Array.isArray(checkins)) throw new SyncError('habits/checkins harus array');
  if (habits.length + checkins.length > MAX_BATCH) throw new SyncError(`Maksimal ${MAX_BATCH} record per sinkronisasi`);
  const errors: { type: string; index: number; field: string }[] = [];
  habits.forEach((h, i) => {
    const e = validateHabit(h);
    if (e) errors.push({ type: 'habit', index: i, field: e });
  });
  checkins.forEach((c, i) => {
    const e = validateCheckIn(c);
    if (e) errors.push({ type: 'checkin', index: i, field: e });
  });
  if (errors.length) throw new SyncError('Record tidak valid', errors.slice(0, 20));
  return { cursor, habits: habits as Habit[], checkins: checkins as CheckIn[] };
}

const pickHabit = (h: Habit): Habit => ({
  id: h.id, name: h.name.trim(), icon: h.icon, color: h.color, frequency: h.frequency, target: h.target, unit: h.unit,
  timeOfDay: h.timeOfDay, reminder: h.reminder, archived: h.archived, sortOrder: h.sortOrder, startDate: h.startDate,
  createdAt: h.createdAt, updatedAt: h.updatedAt, deleted: h.deleted,
  ...(h.reminders !== undefined && { reminders: h.reminders }),
  ...(h.kind !== undefined && { kind: h.kind }),
  ...(h.category !== undefined && { category: h.category }),
  ...(h.goalDays !== undefined && { goalDays: h.goalDays }),
});

export function applySync(db: DB, userId: string, req: SyncRequest, now = Date.now()): SyncResponse {
  return tx(db, () => {
    const clamp = (t: number) => (t > now + MAX_FUTURE_MS ? now : t);
    const rejectedHabits: string[] = [];
    const rejectedCheckins: string[] = [];

    const getH = db.prepare('SELECT updated_at FROM habits WHERE user_id = ? AND id = ?');
    const putH = db.prepare(
      `INSERT INTO habits (user_id, id, data, updated_at, deleted, seq) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq`,
    );
    for (const raw of req.habits) {
      const h = pickHabit({ ...raw, updatedAt: clamp(raw.updatedAt) });
      const cur = getH.get(userId, h.id) as { updated_at: number } | undefined;
      if (cur && h.updatedAt <= cur.updated_at) {
        rejectedHabits.push(h.id);
        continue;
      }
      putH.run(userId, h.id, JSON.stringify(h), h.updatedAt, h.deleted ? 1 : 0, nextSeq(db));
    }

    const getC = db.prepare('SELECT updated_at FROM checkins WHERE user_id = ? AND id = ?');
    const putC = db.prepare(
      `INSERT INTO checkins (user_id, id, habit_id, date, value, updated_at, deleted, seq, note, mood) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, deleted = excluded.deleted, seq = excluded.seq,
         note = excluded.note, mood = excluded.mood`,
    );
    for (const raw of req.checkins) {
      const c = { ...raw, updatedAt: clamp(raw.updatedAt) };
      const cur = getC.get(userId, c.id) as { updated_at: number } | undefined;
      if (cur && c.updatedAt <= cur.updated_at) {
        rejectedCheckins.push(c.id);
        continue;
      }
      putC.run(userId, c.id, c.habitId, c.date, c.value, c.updatedAt, c.deleted ? 1 : 0, nextSeq(db), c.note ?? null, c.mood ?? null);
    }

    const hRows = db
      .prepare('SELECT data FROM habits WHERE user_id = ? AND (seq > ? OR id IN (SELECT value FROM json_each(?))) ORDER BY seq')
      .all(userId, req.cursor, JSON.stringify(rejectedHabits)) as { data: string }[];
    const cRows = db
      .prepare(
        `SELECT id, habit_id, date, value, updated_at, deleted, note, mood FROM checkins
         WHERE user_id = ? AND (seq > ? OR id IN (SELECT value FROM json_each(?))) ORDER BY seq`,
      )
      .all(userId, req.cursor, JSON.stringify(rejectedCheckins)) as {
      id: string; habit_id: string; date: string; value: number; updated_at: number; deleted: number; note: string | null; mood: number | null;
    }[];
    const maxRow = db
      .prepare('SELECT MAX(m) AS m FROM (SELECT MAX(seq) AS m FROM habits WHERE user_id = ? UNION ALL SELECT MAX(seq) FROM checkins WHERE user_id = ?)')
      .get(userId, userId) as { m: number | null };

    return {
      cursor: Math.max(req.cursor, maxRow.m ?? 0),
      habits: hRows.map((r) => JSON.parse(r.data) as Habit),
      checkins: cRows.map((r) => ({
        id: r.id, habitId: r.habit_id, date: r.date, value: r.value, updatedAt: r.updated_at, deleted: r.deleted === 1,
        ...(r.note != null && { note: r.note }),
        ...(r.mood != null && { mood: r.mood }),
      })),
    };
  });
}
