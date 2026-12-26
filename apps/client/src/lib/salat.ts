import { CITIES, PRAYERS, PRAYER_METHODS, type Prayer, type PrayerMethod, type PrayerPlace, type PrayerTimes, SALAT_STEPS, prayerTimes } from '@habit/core';
import type { Settings } from './store';
import { lang, tr } from './i18n';

export type Place = PrayerPlace & { name: string };
export type PlaceSettings = Pick<Settings, 'city' | 'salatMethod' | 'salatAdjust'>;

/** Tempat yang dipilih untuk jadwal salat; null bila belum dipilih. */
export function placeOf(s: PlaceSettings): Place | null {
  const [name = '', la = '', ln = ''] = s.city.split('|');
  const lat = Number(la);
  const lng = Number(ln);
  if (!name || !la || !ln || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return null;
  return { name: tr(name), lat, lng, method: s.salatMethod in PRAYER_METHODS ? (s.salatMethod as PrayerMethod) : 'kemenag', adjust: adjustments(s.salatAdjust) };
}

/** Koreksi menit untuk lima waktu. */
export const adjustments = (raw: string) => PRAYERS.map((_, i) => { const n = Math.round(Number(raw.split(',')[i])); return Number.isFinite(n) ? Math.max(-30, Math.min(30, n)) : 0; });

export const cityValue = (name: string) => { const c = CITIES.find((x) => x[0] === name); return c ? c.join('|') : ''; };

export function timesFor(s: PlaceSettings, date: string): (PrayerTimes & { place: Place }) | null {
  const place = placeOf(s);
  const t = place && prayerTimes(date, place);
  return t && { ...t, place };
}

export const prayerName = (k: number) => SALAT_STEPS[k]?.text ?? '';
export const prayerAt = (t: PrayerTimes, k: number) => t[PRAYERS[k] as Prayer];

/** Waktu salat yang sedang berjalan (indeks), atau -1 sebelum Subuh. */
export function currentPrayer(t: PrayerTimes, now: number) {
  let cur = -1;
  PRAYERS.forEach((p, k) => { if (t[p] <= now) cur = k; });
  return cur;
}

/** Jam dan menit di zona perangkat, "04.16". */
export function clock(ms: number) {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}${lang === 'en' ? ':' : '.'}${String(d.getMinutes()).padStart(2, '0')}`;
}
