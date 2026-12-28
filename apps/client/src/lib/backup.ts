import { type BackupData, makeBackup, parseBackup } from '@habit/core';
import { desktopBridge, isNative } from './platform';
import { isSealed, seal } from './seal';
import { type LockSettings, type Settings, SYNCED_PREFS, actions, getState, setState } from './store';

/**
 * Cadangan otomatis lokal (F1).
 * - Windows/Linux: Dokumen/Habit Tracker/Cadangan (lewat preload Electron).
 * - Android: Documents/HabitTracker (bila diizinkan sistem), selain itu folder data aplikasi.
 * - Web: IndexedDB browser ini.
 * Menyimpan maksimal KEEP file terbaru.
 */
export const KEEP = 14;
const PREFIX = 'habit-tracker-';
const ANDROID_DIR = 'HabitTracker/Cadangan';

export interface BackupEntry {
  name: string;
  at: number;
  size: number;
}

/** Nama file stabil per waktu, mis. habit-tracker-2026-12-21_0930.json */
export function backupName(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${PREFIX}${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.json`;
}

/** Waktu dari nama file (cadangan web/Android tidak selalu punya mtime yang andal). */
export function timeFromName(name: string): number | null {
  const m = /(\d{4})-(\d{2})-(\d{2})_(\d{2})(\d{2})(\d{2})?/.exec(name);
  if (!m) return null;
  return new Date(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0)).getTime();
}

/** Ada yang layak dicadangkan, termasuk bila hanya memakai tugas, catatan hari, tinjauan, atau kartu skor. */
const hasData = () => {
  const s = getState();
  return [s.habits, s.tasks, s.days, s.reviews, s.scores, s.metrics].some((m) => Object.keys(m).length > 0);
};

export function currentData(): BackupData {
  const s = getState();
  return {
    habits: Object.values(s.habits),
    checkins: Object.values(s.checkins),
    categories: Object.values(s.categories),
    reviews: Object.values(s.reviews),
    scores: Object.values(s.scores),
    tasks: Object.values(s.tasks),
    days: Object.values(s.days),
    metrics: Object.values(s.metrics),
    points: Object.values(s.points),
    prefs: [actions.prefsDoc()],
  };
}

export function backupJson(d: BackupData = currentData()) {
  return JSON.stringify(makeBackup(d));
}

/* ---------- Web: IndexedDB ---------- */
function idb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open('habit-backups', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idbDo<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await idb();
  try {
    return await new Promise<T>((res, rej) => {
      const req = fn(db.transaction('files', mode).objectStore('files'));
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  } finally {
    db.close();
  }
}

/* ---------- Android: Filesystem ---------- */
async function fsApi() {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
  return { Filesystem, Directory, Encoding };
}
type Where = 'DOCUMENTS' | 'DATA';
async function androidDir(): Promise<Where> {
  const { Filesystem, Directory } = await fsApi();
  try {
    await Filesystem.mkdir({ path: ANDROID_DIR, directory: Directory.Documents, recursive: true }).catch((e: Error) => {
      if (!/exist/i.test(e.message)) throw e;
    });
    return 'DOCUMENTS';
  } catch {
    await Filesystem.mkdir({ path: ANDROID_DIR, directory: Directory.Data, recursive: true }).catch(() => undefined);
    return 'DATA';
  }
}
const dirOf = async (w: Where) => {
  const { Directory } = await fsApi();
  return w === 'DOCUMENTS' ? Directory.Documents : Directory.Data;
};

/* ---------- API gabungan ---------- */
export async function listBackups(): Promise<BackupEntry[]> {
  const desk = desktopBridge()?.backup;
  let list: BackupEntry[] = [];
  if (desk) {
    list = (await desk.list()).map((f) => ({ name: f.name, size: f.size, at: timeFromName(f.name) ?? f.mtime }));
  } else if (isNative()) {
    const { Filesystem } = await fsApi();
    for (const w of ['DOCUMENTS', 'DATA'] as Where[]) {
      try {
        const r = await Filesystem.readdir({ path: ANDROID_DIR, directory: await dirOf(w) });
        for (const f of r.files) if (f.name.startsWith(PREFIX) && f.name.endsWith('.json')) list.push({ name: f.name, size: f.size ?? 0, at: timeFromName(f.name) ?? f.mtime ?? 0 });
      } catch {
        /* folder belum ada */
      }
    }
  } else if (typeof indexedDB !== 'undefined') {
    const keys = (await idbDo('readonly', (s) => s.getAllKeys())) as string[];
    const vals = (await idbDo('readonly', (s) => s.getAll())) as string[];
    list = keys.map((k, i) => ({ name: String(k), size: vals[i]?.length ?? 0, at: timeFromName(String(k)) ?? 0 }));
  }
  const seen = new Set<string>();
  return list.filter((f) => !seen.has(f.name) && seen.add(f.name)).sort((a, b) => b.at - a.at);
}

async function writeRaw(name: string, json: string) {
  const desk = desktopBridge()?.backup;
  if (desk) return void (await desk.write(name, json));
  if (isNative()) {
    const { Filesystem, Encoding } = await fsApi();
    const w = await androidDir();
    try {
      await Filesystem.writeFile({ path: `${ANDROID_DIR}/${name}`, data: json, directory: await dirOf(w), encoding: Encoding.UTF8, recursive: true });
    } catch (e) {
      if (w === 'DATA') throw e;
      await Filesystem.writeFile({ path: `${ANDROID_DIR}/${name}`, data: json, directory: await dirOf('DATA'), encoding: Encoding.UTF8, recursive: true });
    }
    return;
  }
  await idbDo('readwrite', (s) => s.put(json, name));
}

export async function readBackup(name: string): Promise<string> {
  const desk = desktopBridge()?.backup;
  if (desk) return desk.read(name);
  if (isNative()) {
    const { Filesystem, Encoding } = await fsApi();
    for (const w of ['DOCUMENTS', 'DATA'] as Where[]) {
      try {
        const r = await Filesystem.readFile({ path: `${ANDROID_DIR}/${name}`, directory: await dirOf(w), encoding: Encoding.UTF8 });
        return typeof r.data === 'string' ? r.data : await r.data.text();
      } catch {
        /* coba lokasi lain */
      }
    }
    throw new Error('File cadangan tidak ditemukan');
  }
  const v = (await idbDo('readonly', (s) => s.get(name))) as string | undefined;
  if (v == null) throw new Error('File cadangan tidak ditemukan');
  return v;
}

export async function deleteBackup(name: string) {
  const desk = desktopBridge()?.backup;
  if (desk) return void (await desk.remove(name));
  if (isNative()) {
    const { Filesystem } = await fsApi();
    for (const w of ['DOCUMENTS', 'DATA'] as Where[]) await Filesystem.deleteFile({ path: `${ANDROID_DIR}/${name}`, directory: await dirOf(w) }).catch(() => undefined);
    return;
  }
  await idbDo('readwrite', (s) => s.delete(name));
}

/** Hapus satu cadangan; hasilnya fungsi untuk mengembalikannya. Berkas yang tidak terbaca tidak bisa dikembalikan. */
export async function removeBackup(name: string): Promise<(() => Promise<void>) | null> {
  const text = await readBackup(name).catch(() => null);
  await deleteBackup(name);
  return text === null ? null : () => writeRaw(name, text);
}

/** Tulis cadangan sekarang lalu buang yang terlama (lebih dari KEEP). */
export async function backupNow(): Promise<BackupEntry> {
  const name = backupName();
  const json = backupJson();
  await writeRaw(name, json);
  const at = Date.now();
  setState({ lastBackupAt: at });
  const all = await listBackups().catch(() => []);
  for (const old of all.slice(KEEP)) await deleteBackup(old.name).catch(() => undefined);
  return { name, at, size: json.length };
}

/**
 * Kunci semua cadangan di perangkat ini (lihat seal.ts). `withCurrent`: simpan dulu keadaan sekarang sebagai cadangan.
 * Yang tidak bisa dikunci dihapus. Melempar bila masih ada yang terbaca, supaya aplikasi tidak dibuka dengan cadangan terbuka.
 */
export async function sealBackups(lock: LockSettings, withCurrent: boolean) {
  if (withCurrent && hasData()) await backupNow();
  for (const { name } of await listBackups()) {
    // Berkas yang tidak bisa dibaca aplikasi juga tidak bisa dipulihkan dari sini.
    const text = await readBackup(name).catch(() => null);
    if (text === null || isSealed(text)) continue;
    const locked = await seal(text, lock);
    try {
      await writeRaw(name, locked);
    } catch {
      /* diperiksa di bawah */
    }
    // Android bisa menulis ke folder lain bila berkas lamanya milik pemasangan sebelumnya: pastikan yang terbaca sudah terkunci.
    if (isSealed(await readBackup(name).catch(() => ''))) continue;
    await deleteBackup(name);
    await writeRaw(name, locked);
    if (!isSealed(await readBackup(name))) throw new Error('Cadangan di perangkat ini tidak bisa dikunci');
  }
}

/** Parse isi file cadangan; melempar Error dengan pesan berbahasa Indonesia. */
export function parseBackupText(text: string) {
  if (isSealed(text)) throw new Error('Cadangan ini terkunci dengan PIN lama.');
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error('File tidak bisa dibaca. Pastikan file JSON hasil ekspor aplikasi ini.');
  }
  return parseBackup(raw);
}

/** Pulihkan: buat cadangan keadaan sekarang dulu agar bisa dibatalkan, lalu terapkan. */
export async function restoreFrom(data: BackupData) {
  if (hasData()) await backupNow().catch(() => undefined);
  const r = actions.restore(data);
  const prefs = data.prefs?.[0];
  if (prefs) {
    const cur = getState().settings as unknown as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    for (const k of SYNCED_PREFS) if (prefs.data[k] !== undefined && typeof prefs.data[k] === typeof cur[k]) patch[k] = prefs.data[k];
    actions.setSettings(patch as Partial<Settings>);
  }
  return r;
}

export function locationLabel() {
  if (desktopBridge()?.backup) return 'folder Dokumen › Habit Tracker › Cadangan';
  if (isNative()) return 'folder Documents › HabitTracker di HP';
  return 'penyimpanan browser ini';
}

export const openBackupFolder = () => desktopBridge()?.backup?.open();

const DAY = 86_400_000;
/** Apakah cadangan otomatis sudah jatuh tempo. */
export function backupDue(freq: 'off' | 'daily' | 'weekly', last: number | null, nowMs = Date.now()) {
  if (freq === 'off') return false;
  if (!last) return true;
  // Jam perangkat pernah maju lalu dibetulkan: catatan "terakhir" di masa depan tidak boleh menahan cadangan.
  return last > nowMs + DAY || nowMs - last >= (freq === 'weekly' ? 7 * DAY : DAY) - 60_000;
}

/** Penjadwal: cek saat dibuka, saat kembali ke aplikasi, dan tiap jam. */
export function startAutoBackup() {
  let busy = false;
  const tick = async () => {
    const s = getState();
    if (busy || !hasData() || !backupDue(s.settings.backup, s.lastBackupAt)) return;
    busy = true;
    try {
      await backupNow();
    } catch {
      /* dicoba lagi pada pemeriksaan berikutnya */
    } finally {
      busy = false;
    }
  };
  const first = setTimeout(() => void tick(), 5000);
  const iv = setInterval(() => void tick(), 60 * 60_000);
  const vis = () => document.visibilityState === 'visible' && void tick();
  document.addEventListener('visibilitychange', vis);
  return () => {
    clearTimeout(first);
    clearInterval(iv);
    document.removeEventListener('visibilitychange', vis);
  };
}
