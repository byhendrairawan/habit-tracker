import { useSyncExternalStore } from 'react';

export interface Toast {
  id: number;
  title: string;
  body?: string;
  icon?: string;
  tone?: 'green' | 'gold' | 'red';
  action?: { label: string; run: () => void };
  /** ms sampai hilang otomatis; 0 = tetap sampai ditutup. */
  ttl?: number;
}

let list: Toast[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function toast(t: Omit<Toast, 'id'>) {
  const id = ++seq;
  // Paling banyak tiga sekaligus. Yang harus ditutup sendiri (ttl 0) tidak boleh terdesak pesan biasa.
  const cur = [...list];
  while (cur.length > 2) cur.splice(Math.max(0, cur.findIndex((x) => x.ttl !== 0)), 1);
  list = [...cur, { ttl: 5000, ...t, id }];
  emit();
  const ttl = t.ttl ?? 5000;
  if (ttl > 0) setTimeout(() => dismiss(id), ttl);
  return id;
}

export function dismiss(id: number) {
  list = list.filter((t) => t.id !== id);
  emit();
}

export const useToasts = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => subs.delete(f);
    },
    () => list,
  );
