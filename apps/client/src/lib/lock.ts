import { useSyncExternalStore } from 'react';
import { isNative } from './platform';
import { ApiError, api } from './api';
import { sealBackups } from './backup';
import { checkHash, cleanCode, makeHash, unseal } from './seal';
import { signOut } from './sync';
import { type LockSettings, actions, getState } from './store';

/**
 * Kunci aplikasi (F8): PIN 4–8 digit, disimpan sebagai hash PBKDF2-SHA256 (lokal per perangkat,
 * tidak ikut sinkron). Android bisa membuka dengan sidik jari/wajah.
 */
const MAX_TRIES = 5;
const WAIT_MS = 30_000;

export async function makeLock(pin: string, after: number, biometric: boolean, code?: LockSettings['code']): Promise<LockSettings> {
  return { ...(await makeHash(pin)), after, biometric, ...(code && { code }) };
}

export const checkPin = (pin: string, lock: LockSettings) => checkHash(pin, lock);

export const validPin = (pin: string) => /^\d{4,8}$/.test(pin);

/* ---------- Status terkunci ---------- */
let locked = !!getState().settings.lock;
/** Percobaan salah disimpan di perangkat, supaya menutup dan membuka aplikasi tidak menghapus jeda tunggunya. */
const TRIES_KEY = 'habit-tracker:pin-tries';
let { tries, waitUntil } = (() => {
  try {
    const o = JSON.parse(localStorage.getItem(TRIES_KEY) ?? '{}') as { tries?: number; until?: number };
    // Tidak pernah lebih lama dari jeda normal, walau jam perangkat diubah.
    return { tries: Number(o.tries) || 0, waitUntil: Math.min(Number(o.until) || 0, Date.now() + WAIT_MS) };
  } catch {
    return { tries: 0, waitUntil: 0 };
  }
})();
const saveTries = () => {
  try {
    if (tries || waitUntil > Date.now()) localStorage.setItem(TRIES_KEY, JSON.stringify({ tries, until: waitUntil }));
    else localStorage.removeItem(TRIES_KEY);
  } catch {
    /* penyimpanan diblokir: hitungan hanya di memori */
  }
};
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
export const useLocked = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => locked);
export const lockNow = () => {
  if (!getState().settings.lock) return;
  locked = true;
  emit();
};
export const isLocked = () => locked;
export const waitLeft = () => Math.max(0, waitUntil - Date.now());

/** Satu percobaan yang dibatasi: 5 kali salah berarti menunggu 30 detik. */
async function attempt(check: () => Promise<boolean>): Promise<'ok' | 'wrong' | 'wait'> {
  if (waitLeft() > 0) return 'wait';
  if (await check()) {
    clearTries();
    return 'ok';
  }
  tries++;
  if (tries >= MAX_TRIES) {
    tries = 0;
    waitUntil = Date.now() + WAIT_MS;
    saveTries();
    return 'wait';
  }
  saveTries();
  return 'wrong';
}

/** Coba buka dengan PIN. Hasil: 'ok' | 'wrong' | 'wait'. */
export async function unlockWithPin(pin: string): Promise<'ok' | 'wrong' | 'wait'> {
  const lock = getState().settings.lock;
  const r = lock ? await attempt(() => checkPin(pin, lock)) : 'ok';
  if (r === 'ok') unlock();
  return r;
}

/** Buka cadangan terkunci dengan PIN lama atau kode, dengan batas percobaan yang sama. */
export async function openSealed(text: string, secret: string) {
  let json: string | null = null;
  const r = await attempt(async () => (json = await unseal(text, secret)) !== null);
  return { r, json: json as string | null };
}

function clearTries() {
  tries = 0;
  waitUntil = 0;
  saveTries();
}

function unlock() {
  locked = false;
  clearTries();
  emit();
}

/* ---------- Biometrik (Android) ---------- */
export async function biometricAvailable() {
  if (!isNative()) return false;
  try {
    const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');
    return (await NativeBiometric.isAvailable()).isAvailable;
  } catch {
    return false;
  }
}

/** Dialog sidik jari/wajah sistem, tanpa membuka kunci. */
export async function verifyBiometric() {
  try {
    const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');
    await NativeBiometric.verifyIdentity({ title: 'Buka Habit Tracker', subtitle: 'Gunakan sidik jari atau wajah', negativeButtonText: 'Pakai PIN', reason: 'Buka Habit Tracker' });
    return true;
  } catch {
    return false;
  }
}

export async function unlockWithBiometric() {
  const ok = await verifyBiometric();
  if (ok) unlock();
  return ok;
}

/* ---------- Lupa PIN ---------- */
/** Bukti pemilik: kode pemulihan PIN. Kodenya acak 10 huruf, jadi tidak perlu dibatasi percobaannya. */
export async function verifyCode(code: string) {
  const saved = getState().settings.lock?.code;
  return !!saved && checkHash(cleanCode(code), saved);
}

/** Bukti pemilik: kata sandi akun yang masuk di perangkat ini. Melempar ApiError bila server tidak terjangkau. */
export async function verifyPassword(password: string) {
  const auth = getState().auth;
  if (!auth) return false;
  try {
    const { token } = await api.login(auth.server, auth.email, password);
    // Sesi ini hanya untuk memeriksa kata sandi; perangkat tetap memakai sesinya yang lama.
    void api.sessions(auth.server, token)
      .then(({ sessions }) => sessions.find((x) => x.current))
      .then((cur) => cur && api.revokeSession(auth.server, token, cur.id))
      .catch(() => undefined);
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return false;
    throw e;
  }
}

/** Setelah terbukti pemilik: data tetap ada, layar kunci terbuka. */
export const openApp = () => unlock();

/**
 * Tanpa bukti apa pun: kosongkan perangkat dan keluar dari akun. Catatan terakhir dan semua cadangan di perangkat
 * dikunci dulu, dan hanya bisa dibuka lagi dengan PIN lama atau kode pemulihannya.
 */
export async function eraseDevice() {
  const lock = getState().settings.lock;
  if (lock) await sealBackups(lock, true);
  signOut(true);
  // Cadangan otomatis bisa saja menulis di sela-sela proses di atas.
  if (lock) await sealBackups(lock, false);
  actions.setSettings({ lock: null });
  unlock();
}

/** Kunci lagi bila aplikasi ditinggal lebih lama dari `after` detik. */
export function startLockWatch() {
  let hiddenAt = 0;
  const on = () => {
    const lock = getState().settings.lock;
    if (!lock) return;
    // Sudah terkunci: yang menyembunyikan aplikasi bisa jadi dialog sidik jari, dan sesudahnya jangan dikunci lagi.
    if (document.visibilityState === 'hidden') hiddenAt = locked ? 0 : Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= lock.after * 1000) lockNow();
  };
  document.addEventListener('visibilitychange', on);
  return () => document.removeEventListener('visibilitychange', on);
}
