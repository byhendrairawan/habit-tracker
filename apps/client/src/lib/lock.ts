import { useSyncExternalStore } from 'react';
import { isNative } from './platform';
import { signOut } from './sync';
import { type LockSettings, actions, getState } from './store';

/**
 * Kunci aplikasi (F8): PIN 4–8 digit, disimpan sebagai hash PBKDF2-SHA256 (lokal per perangkat,
 * tidak ikut sinkron). Android bisa membuka dengan sidik jari/wajah.
 */
const ITER = 150_000;
const MAX_TRIES = 5;
const WAIT_MS = 30_000;

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPin(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITER }, key, 256);
  return b64(new Uint8Array(bits));
}

export async function makeLock(pin: string, after: number, biometric: boolean): Promise<LockSettings> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { hash: await hashPin(pin, salt), salt: b64(salt), after, biometric };
}

export async function checkPin(pin: string, lock: LockSettings) {
  const h = await hashPin(pin, unb64(lock.salt));
  // Perbandingan panjang tetap.
  let diff = h.length ^ lock.hash.length;
  for (let i = 0; i < Math.max(h.length, lock.hash.length); i++) diff |= (h.charCodeAt(i) || 0) ^ (lock.hash.charCodeAt(i) || 0);
  return diff === 0;
}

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

/** Coba buka dengan PIN. Hasil: 'ok' | 'wrong' | 'wait'. */
export async function unlockWithPin(pin: string): Promise<'ok' | 'wrong' | 'wait'> {
  const lock = getState().settings.lock;
  if (!lock) return unlock(), 'ok';
  if (waitLeft() > 0) return 'wait';
  if (await checkPin(pin, lock)) return unlock(), 'ok';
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

function unlock() {
  locked = false;
  tries = 0;
  waitUntil = 0;
  saveTries();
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

export async function unlockWithBiometric() {
  try {
    const { NativeBiometric } = await import('@capgo/capacitor-native-biometric');
    await NativeBiometric.verifyIdentity({ title: 'Buka Habit Tracker', subtitle: 'Gunakan sidik jari atau wajah', negativeButtonText: 'Pakai PIN', reason: 'Buka Habit Tracker' });
    unlock();
    return true;
  } catch {
    return false;
  }
}

/** Lupa PIN: hapus data lokal (data di server tetap aman), lalu buka. */
export function forgetPin(wipe: boolean) {
  // Data lokal dihapus dan akun dikeluarkan dari perangkat ini; masuk lagi dengan kata sandi untuk mengambil data dari server.
  if (wipe) signOut(true);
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
