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

/*
 * Aritmetika tanggal memakai nomor hari sejak 1970 (UTC) dan cache kecil. Streak, kebun, dan kalender
 * memanggilnya puluhan ribu kali per layar; membuat objek Date tiap kali membuat centang terasa berat di HP.
 */
const MAX_CACHE = 20_000;
const numCache = new Map<DateKey, number>();
const keyCache = new Map<number, DateKey>();

function dayNumber(key: DateKey): number {
  let n = numCache.get(key);
  if (n === undefined) {
    const [y, m, d] = key.split('-').map(Number);
    n = Math.round(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1) / 86_400_000);
    if (numCache.size >= MAX_CACHE) numCache.clear();
    numCache.set(key, n);
  }
  return n;
}

function keyOfDay(n: number): DateKey {
  let k = keyCache.get(n);
  if (k === undefined) {
    const d = new Date(n * 86_400_000);
    k = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    if (keyCache.size >= MAX_CACHE) keyCache.clear();
    keyCache.set(n, k);
  }
  return k;
}

export function addDays(key: DateKey, n: number): DateKey {
  return keyOfDay(dayNumber(key) + n);
}

/** 0 = Minggu ... 6 = Sabtu */
export function weekday(key: DateKey): number {
  return (((dayNumber(key) + 4) % 7) + 7) % 7;
}

/** Senin dari minggu yang memuat tanggal ini. */
export function weekStart(key: DateKey): DateKey {
  const dow = weekday(key);
  return addDays(key, -((dow + 6) % 7));
}

export function diffDays(a: DateKey, b: DateKey): number {
  return dayNumber(a) - dayNumber(b);
}

export function rangeKeys(from: DateKey, to: DateKey): DateKey[] {
  const out: DateKey[] = [];
  for (let k = from; k <= to; k = addDays(k, 1)) out.push(k);
  return out;
}

/** Jam pergantian hari terbesar: sampai jam ini pengguna boleh menganggap malam belum berakhir. */
export const DAY_START_MAX = 6;
let dayStart = 0;

/** Atur jam pergantian hari (0..6). Pada jam 3, centang pukul 00.30 masuk ke hari sebelumnya. */
export function setDayStart(hour: number) {
  dayStart = Number.isInteger(hour) && hour >= 0 && hour <= DAY_START_MAX ? hour : 0;
}

export const getDayStart = () => dayStart;

/** Tanggal yang sedang berjalan pada saat `d`, menurut jam pergantian hari. */
export function dayOf(d: Date): DateKey {
  const k = toKey(d);
  return d.getHours() < dayStart ? addDays(k, -1) : k;
}

export function today(): DateKey {
  return dayOf(new Date());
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
