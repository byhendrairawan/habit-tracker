import type { DateKey } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

export function toKey(d: Date): DateKey {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function fromKey(key: DateKey): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function isValidKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  return toKey(fromKey(key)) === key;
}

export function addDays(key: DateKey, n: number): DateKey {
  const d = fromKey(key);
  d.setDate(d.getDate() + n);
  return toKey(d);
}

/** 0 = Minggu ... 6 = Sabtu */
export function weekday(key: DateKey): number {
  return fromKey(key).getDay();
}

/** Senin dari minggu yang memuat tanggal ini. */
export function weekStart(key: DateKey): DateKey {
  const dow = weekday(key);
  return addDays(key, -((dow + 6) % 7));
}

export function diffDays(a: DateKey, b: DateKey): number {
  const ms = fromKey(a).getTime() - fromKey(b).getTime();
  return Math.round(ms / 86_400_000);
}

export function rangeKeys(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

export function today(): DateKey {
  return toKey(new Date());
}

/** Tanggal 1 dari bulan yang memuat tanggal ini. */
export function monthStart(key: DateKey): DateKey {
  return `${key.slice(0, 8)}01`;
}

/** Tanggal terakhir dari bulan yang memuat tanggal ini. */
export function monthEnd(key: DateKey): DateKey {
  const d = fromKey(monthStart(key));
  d.setMonth(d.getMonth() + 1);
  d.setDate(0);
  return toKey(d);
}
