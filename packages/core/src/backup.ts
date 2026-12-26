import type { BackupData, Category, CheckIn, DayNote, Habit, Metric, Point, PrefsDoc, Review, ScoreItem, SyncFields, Task } from './types';
import { validateCategory, validateCheckIn, validateDayNote, validateHabit, validateMetric, validatePoint, validatePrefs, validateReview, validateScore, validateTask } from './validate';

export const BACKUP_VERSION = 2;

export interface BackupFile extends BackupData {
  app: 'habit-tracker';
  version: number;
  exportedAt: string;
}

export function makeBackup(d: BackupData, at = new Date()): BackupFile {
  return {
    app: 'habit-tracker', version: BACKUP_VERSION, exportedAt: at.toISOString(),
    habits: d.habits, checkins: d.checkins, categories: d.categories ?? [], prefs: d.prefs ?? [], reviews: d.reviews ?? [], scores: d.scores ?? [],
    tasks: d.tasks ?? [], days: d.days ?? [], metrics: d.metrics ?? [], points: d.points ?? [],
  };
}

/** Baca cadangan (versi 1 atau 2); record yang tidak valid dibuang dan dihitung. */
export function parseBackup(raw: unknown): { data: BackupData; skipped: number } {
  if (!raw || typeof raw !== 'object') throw new Error('Bukan file cadangan');
  const o = raw as Record<string, unknown>;
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  if (!Array.isArray(o.habits) && !Array.isArray(o.checkins)) throw new Error('Bukan file cadangan');
  const habits = arr(o.habits).filter((h) => validateHabit(h) === null) as Habit[];
  const checkins = arr(o.checkins).filter((c) => validateCheckIn(c) === null) as CheckIn[];
  const categories = arr(o.categories).filter((c) => validateCategory(c) === null) as Category[];
  const prefs = arr(o.prefs).filter((p) => validatePrefs(p) === null) as PrefsDoc[];
  const reviews = arr(o.reviews).filter((r) => validateReview(r) === null) as Review[];
  const scores = arr(o.scores).filter((r) => validateScore(r) === null) as ScoreItem[];
  const tasks = arr(o.tasks).filter((r) => validateTask(r) === null) as Task[];
  const days = arr(o.days).filter((r) => validateDayNote(r) === null) as DayNote[];
  const metrics = arr(o.metrics).filter((r) => validateMetric(r) === null) as Metric[];
  const points = arr(o.points).filter((r) => validatePoint(r) === null) as Point[];
  const kinds = ['habits', 'checkins', 'categories', 'prefs', 'reviews', 'scores', 'tasks', 'days', 'metrics', 'points'];
  const total = kinds.reduce((n, k) => n + arr(o[k]).length, 0);
  return {
    data: {
      habits: habits.map(stripBase), checkins: checkins.map(stripBase), categories, prefs,
      ...(Array.isArray(o.reviews) && { reviews }), ...(Array.isArray(o.scores) && { scores }), ...(Array.isArray(o.tasks) && { tasks }), ...(Array.isArray(o.days) && { days }),
      ...(Array.isArray(o.metrics) && { metrics }), ...(Array.isArray(o.points) && { points }),
    },
    skipped: total - habits.length - checkins.length - categories.length - prefs.length - reviews.length - scores.length - tasks.length - days.length - metrics.length - points.length,
  };
}

function stripBase<T extends object>(r: T): T {
  if (!('base' in r) && !('baseTicks' in r)) return r;
  const { base: _b, baseTicks: _t, ...rest } = r as T & { base?: number; baseTicks?: number };
  return rest as T;
}

/** JSON dengan urutan kunci tetap di semua tingkat, tanpa nilai undefined. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (!v || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(',')}}`;
}

const sameContent = (a: SyncFields, b: SyncFields) => {
  const strip = (r: SyncFields) => stable({ ...r, updatedAt: undefined, base: undefined, baseTicks: undefined });
  return strip(a) === strip(b);
};

/**
 * Rencana "kembalikan ke titik ini": record di cadangan ditulis ulang dengan waktu baru,
 * record yang tidak ada di cadangan dihapus (soft delete). Hanya yang berbeda yang diubah,
 * dan karena updatedAt = now, hasilnya ikut tersinkron ke perangkat lain.
 */
export function planRestore<T extends SyncFields>(current: Record<string, T>, backup: T[], now: number): T[] {
  const out: T[] = [];
  const keep = new Map(backup.map((r) => [r.id, r]));
  for (const r of backup) {
    const cur = current[r.id];
    if (cur && sameContent(cur, r)) continue;
    if (!cur && r.deleted) continue;
    out.push({ ...r, updatedAt: Math.max(now, (cur?.updatedAt ?? 0) + 1) });
  }
  for (const cur of Object.values(current)) {
    if (keep.has(cur.id) || cur.deleted) continue;
    out.push({ ...cur, deleted: true, updatedAt: Math.max(now, cur.updatedAt + 1) });
  }
  return out;
}

/** Ringkasan isi cadangan untuk ditampilkan sebelum dipulihkan. */
export function backupSummary(d: BackupData) {
  return {
    habits: d.habits.filter((h) => !h.deleted).length,
    checkins: d.checkins.filter((c) => !c.deleted).length,
  };
}
