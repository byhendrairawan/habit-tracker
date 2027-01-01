import { type DateKey, type SunnahFast, addDays, hijriOf, sunnahFasts } from '@habit/core';
import type { Settings } from './store';

/** Nama bulan Hijriah menurut ejaan yang umum di Indonesia. */
export const HIJRI_MONTHS = ['Muharram', 'Safar', 'Rabiulawal', 'Rabiulakhir', 'Jumadilawal', 'Jumadilakhir', 'Rajab', 'Syakban', 'Ramadan', 'Syawal', 'Zulkaidah', 'Zulhijah'];

export const SUNNAH_LABEL: Record<SunnahFast, string> = {
  monday: 'Senin',
  thursday: 'Kamis',
  bidh: 'Ayyamul Bidh',
  arafah: 'Arafah',
  tasua: "Tasu'a",
  asyura: 'Asyura',
};

/** "23 Rajab 1448 H", atau null bila perangkat tidak punya kalender Hijriah. */
export function hijriText(k: DateKey, adjust = 0): string | null {
  const h = hijriOf(k, adjust);
  return h ? `${h.day} ${HIJRI_MONTHS[h.month - 1]} ${h.year} H` : null;
}

/** "Puasa Senin dan Ayyamul Bidh", atau "Besok puasa Kamis". */
export function fastText(list: SunnahFast[], tomorrow = false) {
  const names = list.map((f) => SUNNAH_LABEL[f]).join(' & ');
  return tomorrow ? `Besok puasa ${names}` : `Puasa ${names}`;
}

/** Sore sampai malam, hari puasa besok ikut disebut supaya sempat berniat dan menyiapkan sahur. */
export const EVENING_HOUR = 15;

export interface HijriLine {
  date: string;
  /** Puasa sunnah pada tanggal itu. */
  today: SunnahFast[];
  /** Puasa sunnah besok, hanya untuk hari ini setelah jam 15.00. */
  tomorrow: SunnahFast[];
}

/** Isi baris Hijriah di Hari Ini, atau null bila dimatikan atau tidak didukung. */
export function hijriLine(s: Pick<Settings, 'hijri' | 'hijriAdjust' | 'sunnah'>, k: DateKey, isToday: boolean, hour: number): HijriLine | null {
  if (!s.hijri) return null;
  const date = hijriText(k, s.hijriAdjust);
  if (!date) return null;
  const today = s.sunnah ? sunnahFasts(k, s.hijriAdjust) : [];
  const tomorrow = s.sunnah && isToday && hour >= EVENING_HOUR ? sunnahFasts(addDays(k, 1), s.hijriAdjust) : [];
  return { date, today, tomorrow };
}
