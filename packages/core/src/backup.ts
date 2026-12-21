import type { BackupData, Category, CheckIn, Habit, PrefsDoc, SyncFields } from './types';
import { validateCategory, validateCheckIn, validateHabit, validatePrefs } from './validate';

export const BACKUP_VERSION = 2;

export interface BackupFile extends BackupData {
  app: 'habit-tracker';
  version: number;
  exportedAt: string;
}

export function makeBackup(d: BackupData, at = new Date()): BackupFile {
  return {
    app: 'habit-tracker', version: BACKUP_VERSION, exportedAt: at.toISOString(),
    habits: d.habits, checkins: d.checkins, categories: d.categories ?? [], prefs: d.prefs ?? [],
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
  const total = arr(o.habits).length + arr(o.checkins).length + arr(o.categories).length + arr(o.prefs).length;
  return {
    data: { habits: habits.map(stripBase), checkins: checkins.map(stripBase), categories, prefs },
    skipped: total - habits.length - checkins.length - categories.length - prefs.length,
  };
}

function stripBase<T extends object>(r: T): T {
  if (!('base' in r)) return r;
  const { base: _b, ...rest } = r as T & { base?: number };
  return rest as T;
}

const sameContent = (a: SyncFields, b: SyncFields) => {
  const strip = ({ updatedAt: _u, ...r }: SyncFields & Record<string, unknown>) => JSON.stringify(r, Object.keys(r).sort());
  return strip(a as SyncFields & Record<string, unknown>) === strip(b as SyncFields & Record<string, unknown>);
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
    out.push({ ...r, updatedAt: now });
  }
  for (const cur of Object.values(current)) {
    if (keep.has(cur.id) || cur.deleted) continue;
    out.push({ ...cur, deleted: true, updatedAt: now });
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
