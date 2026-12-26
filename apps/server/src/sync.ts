import { gunzipSync, gzipSync } from 'node:zlib';
import {
  type BackupData, type Category, type CheckIn, type DayNote, type Habit, type Metric, type Point, type PrefsDoc, type Review, type ScoreItem, type SyncRequest, type SyncResponse, type Task,
  countTicks, mergeTicks, validateCategory, validateCheckIn, validateDayNote, validateHabit, validateMetric, validatePoint, validatePrefs, validateReview, validateScore, validateTask,
} from '@habit/core';
import { type DB, jsonList } from './db';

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
  const reviews = b.reviews ?? [];
  const scores = b.scores ?? [];
  const tasks = b.tasks ?? [];
  const days = b.days ?? [];
  const metrics = b.metrics ?? [];
  const points = b.points ?? [];
  const all = [habits, checkins, categories, prefs, reviews, scores, tasks, days, metrics, points] as unknown[][];
  if (!all.every(Array.isArray)) throw new SyncError('habits/checkins/categories/prefs/reviews/scores/tasks/days/metrics/points harus array');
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
  check('review', reviews as unknown[], validateReview);
  check('score', scores as unknown[], validateScore);
  check('task', tasks as unknown[], validateTask);
  check('day', days as unknown[], validateDayNote);
  check('metric', metrics as unknown[], validateMetric);
  check('point', points as unknown[], validatePoint);
  if (errors.length) throw new SyncError('Record tidak valid', errors.slice(0, 20));
  return {
    cursor, habits: habits as Habit[], checkins: checkins as CheckIn[], categories: categories as Category[], prefs: prefs as PrefsDoc[],
    reviews: reviews as Review[], scores: scores as ScoreItem[], tasks: tasks as Task[], days: days as DayNote[],
    metrics: metrics as Metric[], points: points as Point[],
  };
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
  ...(h.cue !== undefined && { cue: h.cue }),
  ...(h.mini !== undefined && { mini: h.mini }),
  ...(h.identity !== undefined && { identity: h.identity }),
  ...(h.place !== undefined && { place: h.place }),
  ...(h.pair !== undefined && { pair: h.pair }),
  ...(h.past !== undefined && { past: h.past.map((p) => ({ until: p.until, target: p.target, ...(p.times !== undefined && { times: p.times }) })) }),
  ...(h.tunedAt !== undefined && { tunedAt: h.tunedAt }),
  ...(h.pausedUntil !== undefined && { pausedUntil: h.pausedUntil }),
  ...(h.step !== undefined && { step: h.step }),
  ...(h.aim !== undefined && { aim: { total: h.aim.total, from: h.aim.from, ...(h.aim.by !== undefined && { by: h.aim.by }) } }),
  ...(h.steps !== undefined && { steps: h.steps.map((x) => ({ k: x.k, text: x.text.trim() })) }),
  ...(h.salat !== undefined && { salat: h.salat }),
  ...(h.endDate !== undefined && { endDate: h.endDate }),
  ...(h.role !== undefined && { role: h.role }),
  ...(h.timeAskedAt !== undefined && { timeAskedAt: h.timeAskedAt }),
});
const pickCategory = (c: Category): Category => ({
  id: c.id, name: c.name.trim(), icon: c.icon, color: c.color, sortOrder: c.sortOrder, updatedAt: c.updatedAt, deleted: c.deleted,
});
const pickPrefs = (p: PrefsDoc): PrefsDoc => ({ id: 'prefs', data: p.data, updatedAt: p.updatedAt, deleted: p.deleted });
const pickReview = (r: Review): Review => ({ id: r.id, good: r.good, hard: r.hard, change: r.change, updatedAt: r.updatedAt, deleted: r.deleted });
const pickScore = (r: ScoreItem): ScoreItem => ({ id: r.id, text: r.text.trim(), rating: r.rating, sortOrder: r.sortOrder, updatedAt: r.updatedAt, deleted: r.deleted });
const pickTask = (r: Task): Task => ({
  id: r.id, text: r.text.trim(), date: r.date, ...(r.time !== undefined && { time: r.time }), ...(r.doneOn !== undefined && { doneOn: r.doneOn }),
  ...(r.repeat !== undefined && { repeat: { every: r.repeat.every, from: r.repeat.from } }),
  ...(r.steps !== undefined && { steps: r.steps.map((s) => ({ text: s.text.trim(), done: s.done })) }),
  createdAt: r.createdAt, updatedAt: r.updatedAt, deleted: r.deleted,
});
const pickDay = (r: DayNote): DayNote => ({ id: r.id, note: r.note, ...(r.mood !== undefined && { mood: r.mood }), ...(r.photo !== undefined && { photo: r.photo }), updatedAt: r.updatedAt, deleted: r.deleted });
const pickMetric = (r: Metric): Metric => ({
  id: r.id, name: r.name.trim(), unit: r.unit, icon: r.icon, color: r.color, ...(r.goal !== undefined && { goal: r.goal }), sortOrder: r.sortOrder, updatedAt: r.updatedAt, deleted: r.deleted,
});
const pickPoint = (r: Point): Point => ({ id: r.id, metricId: r.metricId, date: r.date, value: r.value, updatedAt: r.updatedAt, deleted: r.deleted });

/** Hitungan terakhir yang diterima dari satu perangkat: [waktu di perangkat, base, nilai, seq]. */
type Op = [at: number, base: number, value: number, seq: number];
type Ops = Record<string, Op>;
/** Perangkat yang diingat per check-in; lebih dari ini yang terlama dibuang. */
const MAX_OPS = 6;
const parseOps = (s: string | null | undefined): Ops => (s ? (JSON.parse(s) as Ops) : {});

type CRow = { id: string; habit_id: string; date: string; value: number; updated_at: number; deleted: number; note: string | null; mood: number | null; mini: number | null; ticks: number | null; photo: string | null };
const rowToCheckIn = (r: CRow): CheckIn => ({
  id: r.id, habitId: r.habit_id, date: r.date, value: r.value, updatedAt: r.updated_at, deleted: r.deleted === 1,
  ...(r.note != null && { note: r.note }),
  ...(r.mood != null && { mood: r.mood }),
  ...(r.mini === 1 && { mini: true }),
  ...(r.ticks != null && { ticks: Number(r.ticks) }),
  ...(r.photo != null && { photo: r.photo }),
});

/** Semua record dengan seq > cursor ditambah id yang ditolak (agar klien menerima versi server). */
async function readSince(db: DB, userId: string, cursor: number, rejected: { habits: string[]; checkins: string[]; items: string[] }) {
  const list = jsonList(db);
  const hRows = await db.all<{ data: string }>(
    `SELECT data FROM habits WHERE user_id = ? AND (seq > ? OR id IN (${list})) ORDER BY seq`,
    userId, cursor, JSON.stringify(rejected.habits),
  );
  const cRows = await db.all<CRow>(
    `SELECT id, habit_id, date, value, updated_at, deleted, note, mood, mini, ticks, photo FROM checkins
     WHERE user_id = ? AND (seq > ? OR id IN (${list})) ORDER BY seq`,
    userId, cursor, JSON.stringify(rejected.checkins),
  );
  const iRows = await db.all<{ kind: string; data: string }>(
    `SELECT kind, data FROM items WHERE user_id = ? AND (seq > ? OR (kind || ':' || id) IN (${list})) ORDER BY seq`,
    userId, cursor, JSON.stringify(rejected.items),
  );
  const items = <T>(kind: string) => iRows.filter((r) => r.kind === kind).map((r) => JSON.parse(r.data) as T);
  return {
    habits: hRows.map((r) => JSON.parse(r.data) as Habit),
    checkins: cRows.map(rowToCheckIn),
    categories: items<Category>('category'),
    prefs: items<PrefsDoc>('prefs'),
    reviews: items<Review>('review'),
    scores: items<ScoreItem>('score'),
    tasks: items<Task>('task'),
    days: items<DayNote>('day'),
    metrics: items<Metric>('metric'),
    points: items<Point>('point'),
  };
}

/** Seluruh data pengguna saat ini (untuk ekspor dan titik pemulihan). */
export function exportAll(db: DB, userId: string): Promise<BackupData> {
  return readSince(db, userId, 0, { habits: [], checkins: [], items: [] });
}

type Item = Category | PrefsDoc | Review | ScoreItem | Task | DayNote | Metric | Point;

const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Titik pemulihan harian: sebelum perubahan pertama hari ini diterapkan, simpan salinan data
 * (terkompresi) agar penghapusan yang tidak sengaja bisa dibatalkan. Disimpan 30 hari.
 */
export async function ensureSnapshot(db: DB, userId: string, now = Date.now()) {
  const day = dayOf(now);
  if (await db.get('SELECT 1 FROM snapshots WHERE user_id = ? AND day = ?', userId, day)) return false;
  const data = await exportAll(db, userId);
  const habits = data.habits.filter((h) => !h.deleted).length;
  const checkins = data.checkins.filter((c) => !c.deleted).length;
  const others = [data.tasks, data.days, data.reviews, data.scores, data.metrics, data.points].some((l) => l?.some((r) => !r.deleted));
  if (habits === 0 && checkins === 0 && !others) return false;
  await db.run(
    'INSERT INTO snapshots (user_id, day, created_at, habits, checkins, data) VALUES (?, ?, ?, ?, ?, ?)',
    userId, day, now, habits, checkins, gzipSync(JSON.stringify(data)),
  );
  await db.run('DELETE FROM snapshots WHERE user_id = ? AND day < ?', userId, dayOf(now - SNAPSHOT_DAYS * 86_400_000));
  return true;
}

export function listSnapshots(db: DB, userId: string) {
  // Alias dikutip agar Postgres mempertahankan huruf besar.
  return db.all<{ day: string; createdAt: number; habits: number; checkins: number }>(
    'SELECT day, created_at AS "createdAt", habits, checkins FROM snapshots WHERE user_id = ? ORDER BY day DESC', userId,
  );
}

export async function readSnapshot(db: DB, userId: string, day: string): Promise<(BackupData & { day: string; createdAt: number }) | null> {
  const r = await db.get<{ created_at: number; data: Uint8Array }>('SELECT created_at, data FROM snapshots WHERE user_id = ? AND day = ?', userId, day);
  if (!r) return null;
  return { day, createdAt: r.created_at, ...(JSON.parse(gunzipSync(r.data).toString('utf8')) as BackupData) };
}

/** Baca baris yang ada untuk sekumpulan id sekaligus (dipecah agar parameter tetap kecil). */
async function fetchByIds<T>(db: DB, sqlHead: string, keyExpr: string, userId: string, ids: string[]): Promise<T[]> {
  const out: T[] = [];
  const uniq = [...new Set(ids)];
  for (let i = 0; i < uniq.length; i += 1000)
    out.push(...(await db.all<T>(`${sqlHead} WHERE user_id = ? AND ${keyExpr} IN (${jsonList(db)})`, userId, JSON.stringify(uniq.slice(i, i + 1000)))));
  return out;
}

/** Sisipkan/perbarui banyak baris sekaligus dengan VALUES multi-baris. */
async function upsertMany(db: DB, table: string, cols: string[], conflict: string[], rows: unknown[][]) {
  if (!rows.length) return;
  const set = cols.filter((c) => !conflict.includes(c)).map((c) => `${c} = excluded.${c}`).join(', ');
  const one = `(${cols.map(() => '?').join(', ')})`;
  const per = Math.max(1, Math.floor(4000 / cols.length));
  for (let i = 0; i < rows.length; i += per) {
    const chunk = rows.slice(i, i + per);
    await db.run(
      `INSERT INTO ${table} (${cols.join(', ')}) VALUES ${chunk.map(() => one).join(', ')} ON CONFLICT(${conflict.join(', ')}) DO UPDATE SET ${set}`,
      ...chunk.flat(),
    );
  }
}

/** Pesan n nomor urut sekaligus; dikembalikan nomor pertama. */
async function reserveSeq(db: DB, n: number): Promise<number> {
  const r = await db.get<{ value: number }>("UPDATE counter SET value = value + ? WHERE name = 'seq' RETURNING value", n);
  return Number(r!.value) - n + 1;
}

export function applySync(pool: DB, userId: string, req: SyncRequest, now = Date.now(), sessionId: string | null = null): Promise<SyncResponse> {
  return pool.tx(async (db) => {
    // Dua perangkat bisa sinkron bersamaan. Di Postgres satu akun diproses bergiliran, supaya hitungan yang dibaca di bawah
    // tidak berubah sebelum ditulis (SQLite sudah bergiliran).
    if (db.dialect === 'pg') await db.get('SELECT 1 FROM users WHERE id = ? FOR NO KEY UPDATE', userId);
    const incoming = req.habits.length + req.checkins.length + (req.categories?.length ?? 0) + (req.prefs?.length ?? 0) + (req.reviews?.length ?? 0) + (req.scores?.length ?? 0) +
      (req.tasks?.length ?? 0) + (req.days?.length ?? 0) + (req.metrics?.length ?? 0) + (req.points?.length ?? 0);
    if (incoming > 0) await ensureSnapshot(db, userId, now);
    const clamp = (t: number) => (t > now + MAX_FUTURE_MS ? now : Math.max(0, Math.trunc(t)));
    const rejected = { habits: [] as string[], checkins: [] as string[], items: [] as string[] };

    // Habit: last-write-wins per id. Peta `cur` diperbarui berjalan agar duplikat dalam satu batch tetap benar.
    const curH = new Map(
      (await fetchByIds<{ id: string; updated_at: number }>(db, 'SELECT id, updated_at FROM habits', 'id', userId, req.habits.map((h) => h.id)))
        .map((r) => [r.id, Number(r.updated_at)]),
    );
    const outH = new Map<string, Habit>();
    for (const raw of req.habits) {
      const h = pickHabit({ ...raw, updatedAt: clamp(raw.updatedAt) });
      const cur = curH.get(h.id);
      if (cur !== undefined && h.updatedAt <= cur) {
        rejected.habits.push(h.id);
        continue;
      }
      curH.set(h.id, h.updatedAt);
      outH.delete(h.id);
      outH.set(h.id, h);
    }

    // Check-in: LWW, kecuali hitungan dengan `base` yang digabung (selisih lokal ditambahkan ke nilai server).
    const curC = new Map(
      (await fetchByIds<CRow & { op: string | null }>(db, 'SELECT id, habit_id, date, value, updated_at, deleted, note, mood, mini, ticks, photo, op FROM checkins', 'id', userId, req.checkins.map((c) => c.id)))
        // Baris terhapus tidak lagi punya progres, walau nilai lamanya masih tercatat.
        .map((r) => [r.id, {
          ...r, updated_at: Number(r.updated_at), deleted: Number(r.deleted),
          ...(Number(r.deleted) ? { value: 0, note: null, mood: null, mini: null, ticks: null, photo: null } : { value: Number(r.value) }),
        }]),
    );
    const outC = new Map<string, CheckIn>();
    const ops = new Map([...curC].map(([id, r]) => [id, parseOps(r.op)]));
    /** Hitungan yang diterima di permintaan ini; seq-nya baru diketahui saat ditulis. */
    const counted = new Set<string>();
    for (const raw of req.checkins) {
      const { base, baseTicks, ...rest } = raw;
      let c: CheckIn = { ...rest, updatedAt: clamp(raw.updatedAt) };
      const cur = curC.get(c.id);
      const count = base !== undefined && c.value >= 0;
      // Jawaban atas kiriman sebelumnya tidak sampai ke perangkat ini (seq-nya melewati cursor): selisihnya sudah masuk hitungan.
      const op = count && sessionId ? ops.get(c.id)?.[sessionId] : undefined;
      const unseen = op && op[3] > req.cursor && op[1] === base ? op : undefined;
      if (unseen && unseen[0] === raw.updatedAt) {
        rejected.checkins.push(c.id);
        continue;
      }
      const from = unseen ? unseen[2] : base ?? 0;
      if (count && sessionId) {
        ops.set(c.id, { ...ops.get(c.id), [sessionId]: [raw.updatedAt, base, c.value, 0] });
        counted.add(c.id);
      }
      if (cur && count && cur.value >= 0 && (cur.value !== from || c.updatedAt <= cur.updated_at)) {
        const value = Math.min(1_000_000, Math.max(0, Math.round((cur.value + (c.value - from)) * 1e6) / 1e6));
        const ticks = c.ticks ?? cur.ticks ?? undefined;
        const mine = c.updatedAt > cur.updated_at;
        const note = mine ? c.note : cur.note ?? undefined;
        const mood = mine ? c.mood : cur.mood ?? undefined;
        const photo = mine ? c.photo : cur.photo ?? undefined;
        const mini = !!c.mini || cur.mini === 1; // dua perangkat bersamaan: versi kecil di salah satunya tetap dihitung
        c = {
          id: c.id, habitId: c.habitId, date: c.date, value, updatedAt: Math.max(cur.updated_at, c.updatedAt) + 1,
          deleted: value === 0 && !note && !mood && !mini && !photo, ...(note && { note }), ...(mood && { mood }), ...(mini && { mini }), ...(photo && { photo }), ...(ticks !== undefined && { ticks: Number(ticks) }),
        };
      } else if (cur && baseTicks !== undefined && c.ticks !== undefined && c.value >= 0 && cur.value >= 0 && (cur.ticks !== null || cur.value === 0) && (Number(cur.ticks ?? 0) !== baseTicks || c.updatedAt <= cur.updated_at)) {
        // Langkah yang dicentang di dua perangkat digabung per langkah; kiriman ulang tidak mengubah apa pun lagi.
        const ticks = mergeTicks(Number(cur.ticks ?? 0), c.ticks, baseTicks);
        const mine = c.updatedAt > cur.updated_at;
        const note = mine ? c.note : cur.note ?? undefined;
        const mood = mine ? c.mood : cur.mood ?? undefined;
        const photo = mine ? c.photo : cur.photo ?? undefined;
        const mini = !!c.mini || cur.mini === 1;
        const value = countTicks(ticks);
        c = {
          id: c.id, habitId: c.habitId, date: c.date, value, ticks, updatedAt: Math.max(cur.updated_at, c.updatedAt) + 1,
          deleted: value === 0 && !note && !mood && !mini && !photo, ...(note && { note }), ...(mood && { mood }), ...(mini && { mini }), ...(photo && { photo }),
        };
      } else if (cur && c.updatedAt <= cur.updated_at) {
        rejected.checkins.push(c.id);
        continue;
      }
      curC.set(c.id, {
        id: c.id, habit_id: c.habitId, date: c.date, value: c.deleted ? 0 : c.value, updated_at: c.updatedAt, deleted: c.deleted ? 1 : 0,
        note: c.note ?? null, mood: c.mood ?? null, mini: c.mini ? 1 : null, ticks: c.deleted ? null : c.ticks ?? null, photo: c.photo ?? null, op: null,
      });
      outC.delete(c.id);
      outC.set(c.id, c);
    }
    const opsJson = (id: string, seq: number) => {
      const o = ops.get(id) ?? {};
      if (sessionId && counted.has(id)) o[sessionId] = [o[sessionId]![0], o[sessionId]![1], o[sessionId]![2], seq];
      const list = Object.entries(o).sort((x, y) => y[1][3] - x[1][3]).slice(0, MAX_OPS);
      return list.length ? JSON.stringify(Object.fromEntries(list)) : null;
    };

    // Kategori, preferensi, tinjauan, kartu skor, tugas, catatan hari, dan angka: LWW per (jenis, id).
    const items: [string, Item][] = [
      ...(req.categories ?? []).map((c) => ['category', pickCategory(c)] as [string, Category]),
      ...(req.prefs ?? []).map((p) => ['prefs', pickPrefs(p)] as [string, PrefsDoc]),
      ...(req.reviews ?? []).map((r) => ['review', pickReview(r)] as [string, Review]),
      ...(req.scores ?? []).map((r) => ['score', pickScore(r)] as [string, ScoreItem]),
      ...(req.tasks ?? []).map((r) => ['task', pickTask(r)] as [string, Task]),
      ...(req.days ?? []).map((r) => ['day', pickDay(r)] as [string, DayNote]),
      ...(req.metrics ?? []).map((r) => ['metric', pickMetric(r)] as [string, Metric]),
      ...(req.points ?? []).map((r) => ['point', pickPoint(r)] as [string, Point]),
    ];
    const key = (kind: string, id: string) => `${kind}:${id}`;
    const curI = new Map(
      (await fetchByIds<{ kind: string; id: string; updated_at: number }>(
        db, 'SELECT kind, id, updated_at FROM items', "(kind || ':' || id)", userId, items.map(([k, r]) => key(k, r.id)),
      )).map((r) => [key(r.kind, r.id), Number(r.updated_at)]),
    );
    const outI = new Map<string, [string, Item]>();
    for (const [kind, raw] of items) {
      const r = { ...raw, updatedAt: clamp(raw.updatedAt) };
      const k = key(kind, r.id);
      const cur = curI.get(k);
      if (cur !== undefined && r.updatedAt <= cur) {
        rejected.items.push(k);
        continue;
      }
      curI.set(k, r.updatedAt);
      outI.delete(k);
      outI.set(k, [kind, r]);
    }

    // Tulis semua perubahan sekaligus dengan nomor urut baru.
    let seq = await reserveSeq(db, outH.size + outC.size + outI.size);
    await upsertMany(db, 'habits', ['user_id', 'id', 'data', 'updated_at', 'deleted', 'seq'], ['user_id', 'id'],
      [...outH.values()].map((h) => [userId, h.id, JSON.stringify(h), h.updatedAt, h.deleted ? 1 : 0, seq++]));
    await upsertMany(db, 'checkins', ['user_id', 'id', 'habit_id', 'date', 'value', 'updated_at', 'deleted', 'seq', 'note', 'mood', 'mini', 'ticks', 'photo', 'op'], ['user_id', 'id'],
      [...outC.values()].map((c) => [userId, c.id, c.habitId, c.date, c.value, c.updatedAt, c.deleted ? 1 : 0, seq, c.note ?? null, c.mood ?? null, c.mini ? 1 : null, c.ticks ?? null, c.photo ?? null, opsJson(c.id, seq++)]));
    await upsertMany(db, 'items', ['user_id', 'kind', 'id', 'data', 'updated_at', 'deleted', 'seq'], ['user_id', 'kind', 'id'],
      [...outI.values()].map(([kind, r]) => [userId, kind, r.id, JSON.stringify(r), r.updatedAt, r.deleted ? 1 : 0, seq++]));

    const out = await readSince(db, userId, req.cursor, rejected);
    const maxRow = (await db.get<{ m: number | null }>(
      `SELECT MAX(m) AS m FROM (SELECT MAX(seq) AS m FROM habits WHERE user_id = ? UNION ALL SELECT MAX(seq) FROM checkins WHERE user_id = ?
       UNION ALL SELECT MAX(seq) FROM items WHERE user_id = ?) AS t`,
      userId, userId, userId,
    ))!;
    return { cursor: Math.max(req.cursor, Number(maxRow.m ?? 0)), ...out };
  });
}
