import { type DateKey, type Review, type WeeklyRecap, fromKey } from '@habit/core';
import { useState } from 'react';
import { MONTHS } from './format';
import { useStore } from './store';

/** Tawaran rekap dan tinjauan di Hari Ini, dan apakah sudah dilihat di perangkat ini. */
const RECAP_KEY = 'habit-tracker:recap-seen';

export function recapRange(r: Pick<WeeklyRecap, 'from' | 'to'>) {
  const a = fromKey(r.from);
  const b = fromKey(r.to);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]!.slice(0, 3)} – ${b.getDate()} ${MONTHS[b.getMonth()]!.slice(0, 3)}`;
}

/** Rekap minggu `from` sudah dilihat (atau ditutup) di perangkat ini. */
export const recapSeen = (from: DateKey) => {
  try {
    return localStorage.getItem(RECAP_KEY) === from;
  } catch {
    return false;
  }
};
export const markRecapSeen = (from: DateKey) => {
  try {
    localStorage.setItem(RECAP_KEY, from);
  } catch {
    /* abaikan */
  }
};

const YEAR_KEY = 'habit-tracker:year-seen';

export const yearSeen = (year: number) => {
  try {
    return Number(localStorage.getItem(YEAR_KEY)) >= year;
  } catch {
    return false;
  }
};
export const markYearSeen = (year: number) => {
  try {
    localStorage.setItem(YEAR_KEY, String(year));
  } catch {
    /* abaikan */
  }
};

/** Rekap tahun ditawarkan 15 Desember sampai 10 Januari. */
export const yearSeason = (todayKey: string) => todayKey.slice(5) >= '12-15' || todayKey.slice(5) <= '01-10';

const REVIEW_KEY = 'habit-tracker:review-seen';

export const live = (r: Review | undefined) => (r && !r.deleted ? r : undefined);

/** "Desember 2026" dari '2026-12'. */
export const monthLabel = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} ${month.slice(0, 4)}`;

/** Tawaran di layar Hari Ini, sekali per bulan. */
export function useReviewOffer(month: string | null) {
  const [seen, setSeen] = useState(() => { try { return localStorage.getItem(REVIEW_KEY); } catch { return null; } });
  const done = useStore((s) => !!month && !!live(s.reviews[month]));
  const hide = () => {
    try { localStorage.setItem(REVIEW_KEY, month ?? ''); } catch { /* abaikan */ }
    setSeen(month);
  };
  return { offer: !!month && !done && seen !== month, hide };
}

