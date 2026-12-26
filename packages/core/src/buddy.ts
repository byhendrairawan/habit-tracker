import { addDays } from './dates';
import { dayDots } from './garden';
import { type CheckInIndex } from './schedule';
import { habitStreak } from './stats';
import type { DateKey, Habit } from './types';

/** Yang dilihat teman untuk satu kebiasaan. Tanpa catatan, jumlah, atau jam. */
export interface BuddyHabit {
  id: string;
  name: string;
  icon: string;
  color: string;
  /** Tujuh hari sampai `date`: d selesai, p sebagian, m terlewat, s dilewati, o tidak terjadwal, x belum. */
  week: string;
  streak: number;
  unit: 'days' | 'weeks' | 'months';
}

export interface BuddyShare {
  date: DateKey;
  habits: BuddyHabit[];
}

export interface BuddyList {
  /** Undangan dan teman yang melihat kebiasaanku. */
  mine: { id: string; habits: string[]; joined: boolean; name: string; code?: string; expiresAt?: number; cheers: { id: string; text: string; at: number; seen: boolean }[] }[];
  /** Orang yang kebiasaannya kulihat. */
  watching: { id: string; name: string; share: BuddyShare | null; updatedAt: number; cheeredAt: number | null }[];
}

const LETTER = { done: 'd', partial: 'p', missed: 'm', skip: 's', off: 'o', pending: 'x', future: 'x' } as const;

/** Ringkasan kebiasaan terpilih; yang dihapus atau diarsipkan tidak ikut. */
export function buildShare(ids: string[], habits: Record<string, Habit>, idx: CheckInIndex, date: DateKey): BuddyShare {
  return {
    date,
    habits: ids.map((id) => habits[id]).filter((h): h is Habit => !!h && !h.deleted && !h.archived).map((h) => {
      const s = habitStreak(h, idx, date);
      return {
        id: h.id, name: h.name, icon: h.icon, color: h.color, streak: s.current, unit: s.unit,
        week: dayDots(h, idx, addDays(date, -6), date, date).map((d) => LETTER[d.state]).join(''),
      };
    }),
  };
}
