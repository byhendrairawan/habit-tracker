import type { SyncFields } from './types';

/**
 * Last-write-wins: record dengan updatedAt lebih baru menang. Bila sama persis,
 * versi yang sudah ada (incumbent) dipertahankan agar hasil deterministik.
 */
export function shouldReplace(incumbent: SyncFields | undefined, incoming: SyncFields): boolean {
  if (!incumbent) return true;
  return incoming.updatedAt > incumbent.updatedAt;
}

/** Gabungkan daftar record remote ke map lokal; kembalikan id yang berubah. */
export function mergeInto<T extends SyncFields>(local: Record<string, T>, remote: T[]): string[] {
  const changed: string[] = [];
  for (const r of remote) {
    if (shouldReplace(local[r.id], r)) {
      local[r.id] = r;
      changed.push(r.id);
    }
  }
  return changed;
}
