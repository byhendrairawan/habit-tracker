import { addDays, fromKey, weekday } from './dates';
import type { DateKey } from './types';

/** Tanggal Hijriah: hari 1..30, bulan 1..12, tahun Hijriah. */
export interface HijriDate {
  day: number;
  month: number;
  year: number;
}

/** Koreksi terbesar yang boleh dipilih, dalam hari. */
export const HIJRI_ADJUST_MAX = 2;

const umalqura = (() => {
  let f: Intl.DateTimeFormat | null | undefined;
  return (k: DateKey): HijriDate | null => {
    if (f === undefined) {
      try {
        f = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'numeric', year: 'numeric' });
        if (!f.resolvedOptions().calendar.startsWith('islamic')) f = null;
      } catch {
        f = null;
      }
    }
    if (!f) return null;
    const parts = f.formatToParts(fromKey(k));
    const num = (t: string) => Number.parseInt(parts.find((p) => p.type === t)?.value ?? '', 10);
    const out = { day: num('day'), month: num('month'), year: num('year') };
    return Number.isFinite(out.day) && Number.isFinite(out.month) && Number.isFinite(out.year) ? out : null;
  };
})();

/**
 * Tanggal Hijriah menurut kalender hisab Umm al-Qura. Penetapan di Indonesia bisa selisih sehari,
 * jadi `adjust` (-2..2) menggeser hasilnya: -1 berarti tanggal Hijriah mundur sehari.
 * null bila perangkat tidak punya kalender Hijriah.
 */
export function hijriOf(k: DateKey, adjust = 0): HijriDate | null {
  const a = Math.max(-HIJRI_ADJUST_MAX, Math.min(HIJRI_ADJUST_MAX, Math.round(adjust) || 0));
  return umalqura(addDays(k, a));
}

/** Jenis hari puasa sunnah. */
export type SunnahFast = 'monday' | 'thursday' | 'bidh' | 'arafah' | 'tasua' | 'asyura';

/**
 * Puasa sunnah yang jatuh pada `k`: Senin dan Kamis, Ayyamul Bidh (13 sampai 15), Arafah (9 Zulhijah),
 * serta Tasu'a dan Asyura (9 dan 10 Muharram). Kosong selama Ramadan, pada Idulfitri, Iduladha,
 * dan hari Tasyrik (11 sampai 13 Zulhijah), karena hari-hari itu tidak untuk puasa sunnah.
 */
export function sunnahFasts(k: DateKey, adjust = 0): SunnahFast[] {
  const h = hijriOf(k, adjust);
  const out: SunnahFast[] = [];
  if (h) {
    if (h.month === 9) return out;
    if (h.month === 10 && h.day === 1) return out;
    if (h.month === 12 && h.day >= 10 && h.day <= 13) return out;
    if (h.month === 12 && h.day === 9) out.push('arafah');
    if (h.month === 1 && h.day === 9) out.push('tasua');
    if (h.month === 1 && h.day === 10) out.push('asyura');
    if (h.day >= 13 && h.day <= 15) out.push('bidh');
  }
  const wd = weekday(k);
  if (wd === 1) out.unshift('monday');
  if (wd === 4) out.unshift('thursday');
  return out;
}
