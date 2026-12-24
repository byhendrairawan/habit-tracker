import type { LockSettings } from './store';

/**
 * Cadangan terkunci: isi cadangan disandikan dengan kunci acak, dan kunci itu dibungkus dua kali, dengan PIN lama
 * dan dengan kode pemulihan PIN. Dipakai saat "Lupa PIN" mengosongkan perangkat: pemiliknya masih bisa membuka
 * catatannya nanti, orang lain tidak. Hash PIN menjadi kunci pembungkusnya, jadi tidak pernah ikut ditulis ke file.
 */
const ITER = 150_000;

export const b64 = (u: Uint8Array) => {
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
};
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function hashPin(pin: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITER }, key, 256);
  return b64(new Uint8Array(bits));
}

export async function makeHash(secret: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { hash: await hashPin(secret, salt), salt: b64(salt) };
}

export async function checkHash(secret: string, saved: { hash: string; salt: string }) {
  const h = await hashPin(secret, unb64(saved.salt));
  // Perbandingan panjang tetap.
  let diff = h.length ^ saved.hash.length;
  for (let i = 0; i < Math.max(h.length, saved.hash.length); i++) diff |= (h.charCodeAt(i) || 0) ^ (saved.hash.charCodeAt(i) || 0);
  return diff === 0;
}

/* ---------- Kode pemulihan PIN ---------- */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // tanpa huruf dan angka yang mirip
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Kode baru, mis. "K7MQD-3XWPA". Hanya hash-nya yang disimpan; kodenya ditampilkan sekali. */
export async function newCode() {
  const out: string[] = [];
  while (out.length < 10) {
    const n = crypto.getRandomValues(new Uint8Array(1))[0]!;
    if (n < 248) out.push(LETTERS[n % 31]!); // 248 = 8 × 31, supaya semua huruf sama peluangnya
  }
  const raw = out.join('');
  return { text: `${raw.slice(0, 5)}-${raw.slice(5)}`, saved: await makeHash(raw) };
}

/* ---------- Penyandian ---------- */
interface Box { iv: string; data: string }
interface Wrapped extends Box { salt: string }
interface Sealed extends Box {
  app: 'habit-tracker';
  sealed: 1;
  pin: Wrapped;
  code?: Wrapped;
}

async function encrypt(raw: Uint8Array, data: Uint8Array): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['encrypt']);
  return { iv: b64(iv), data: b64(new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, data as BufferSource))) };
}
async function decrypt(raw: Uint8Array, box: Box) {
  const key = await crypto.subtle.importKey('raw', raw as BufferSource, 'AES-GCM', false, ['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.iv) as BufferSource }, key, unb64(box.data) as BufferSource));
}

export async function seal(text: string, lock: Pick<LockSettings, 'hash' | 'salt' | 'code'>): Promise<string> {
  const key = crypto.getRandomValues(new Uint8Array(32));
  const wrap = async (w: { hash: string; salt: string }): Promise<Wrapped> => ({ salt: w.salt, ...(await encrypt(unb64(w.hash), key)) });
  const out: Sealed = {
    app: 'habit-tracker', sealed: 1, pin: await wrap(lock), ...(lock.code && { code: await wrap(lock.code) }),
    ...(await encrypt(key, new TextEncoder().encode(text))),
  };
  return JSON.stringify(out);
}

function parseSealed(text: string): Sealed | null {
  // Cadangan biasa bisa berukuran besar: cukup lihat awalnya sebelum mengurai semuanya.
  if (!/"sealed"\s*:\s*1/.test(text.slice(0, 200))) return null;
  try {
    const o = JSON.parse(text) as Sealed;
    return o.sealed === 1 && o.pin && o.data ? o : null;
  } catch {
    return null;
  }
}
export const isSealed = (text: string) => !!parseSealed(text);

/** Buka dengan PIN lama atau kode pemulihan. null bila tidak cocok. */
export async function unseal(text: string, secret: string): Promise<string | null> {
  const s = parseSealed(text);
  if (!s) return text;
  const pin = secret.trim();
  const isPin = /^\d{4,8}$/.test(pin);
  const w = isPin ? s.pin : s.code;
  if (!w) return null;
  try {
    const key = await decrypt(unb64(await hashPin(isPin ? pin : cleanCode(secret), unb64(w.salt))), w);
    return new TextDecoder().decode(await decrypt(key, s));
  } catch {
    return null;
  }
}
