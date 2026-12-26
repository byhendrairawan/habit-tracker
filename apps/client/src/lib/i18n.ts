/**
 * Bahasa tampilan. Kode ditulis dalam bahasa Indonesia; saat membangun, teks yang ada di i18n/en.json
 * dibungkus _t(...) secara otomatis (lihat i18n/transform.mjs). Kamus dimuat sebelum App (lihat main.tsx),
 * jadi teks yang disusun sekali saat modul dimuat pun ikut berbahasa benar.
 */
export type Lang = 'id' | 'en';
const KEY = 'habit-tracker:lang';

const read = (): Lang => {
  try {
    return localStorage.getItem(KEY) === 'en' ? 'en' : 'id';
  } catch {
    return 'id';
  }
};
export const lang: Lang = read();

let dict: Record<string, string> | null = null;

export async function loadLang() {
  document.documentElement.lang = lang;
  if (lang === 'en') dict = (await import('../../i18n/en.json')).default;
}

/** Pilihan disimpan di perangkat ini, lalu aplikasi dimuat ulang supaya semua teks berganti. */
export function setLang(next: Lang) {
  if (next === lang) return;
  localStorage.setItem(KEY, next);
  location.reload();
}

const SLOT = /\{(\d)(?:#([^|}]*)\|([^}]*))?\}/g;

/** {0} diisi nilai pertama; {0#day|days} memilih bentuk tunggal bila nilainya 1. */
export function _t(key: string, ...args: unknown[]): string {
  const s = dict?.[key] ?? key;
  return args.length ? s.replace(SLOT, (_, i: string, one?: string, many?: string) => (many === undefined ? String(args[Number(i)]) : Number(args[Number(i)]) === 1 ? one! : many)) : s;
}

/** Khusus teks di antara tag, untuk kata yang di tempat lain dipakai sebagai kode. */
export const _j = (key: string) => dict?.[`<>${key}`] ?? key;

/** Teks yang baru diketahui saat berjalan, misalnya pesan dari server. */
export const tr = (s: string) => dict?.[s] ?? s;
