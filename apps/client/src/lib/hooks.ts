import { type Habit, today } from '@habit/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { indexOf } from './data';
import { useStore } from './store';

/** Habit yang belum dihapus + index check-in, dimemo per referensi state. */
export function useData() {
  const habitsMap = useStore((s) => s.habits);
  const checkinsMap = useStore((s) => s.checkins);
  const habits = useMemo<Habit[]>(
    () => Object.values(habitsMap).filter((h) => !h.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt),
    [habitsMap],
  );
  // Index dibagi semua komponen, jadi memanggil useData di banyak tempat tidak menambah biaya.
  const idx = indexOf(checkinsMap);
  return useMemo(() => ({ habits, idx }), [habits, idx]);
}

/** Lebar seperti tablet tetapi pendek: HP yang dimiringkan. Sama dengan kueri di styles.css. */
export const SHORT_SCREEN = '(min-width: 760px) and (max-height: 500px)';

/** Cukup lebar untuk panel rincian di kanan. */
export const SIDE_PANE = '(min-width: 1100px)';

export function useMedia(query: string) {
  const get = () => typeof window !== 'undefined' && !!window.matchMedia?.(query).matches;
  const [m, setM] = useState(get);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return;
    const fn = () => setM(mq.matches);
    mq.addEventListener('change', fn);
    return () => mq.removeEventListener('change', fn);
  }, [query]);
  return m;
}

/** Tanggal hari ini yang ikut berganti saat harinya berganti (tengah malam, atau jam yang dipilih pengguna). */
export function useToday() {
  const start = useStore((s) => s.settings.dayStart);
  const [k, setK] = useState(today);
  useEffect(() => {
    setK(today());
    const check = () => setK(today());
    const t = setInterval(check, 60_000);
    // Timer berhenti saat HP tidur: periksa lagi begitu aplikasi terlihat.
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', check);
    };
  }, [start]);
  return k;
}

const reduceMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * Angka yang "menghitung naik" ke nilai baru (easing keluar, ~700 ms).
 * Langsung ke nilai akhir bila pengguna memilih mengurangi gerak.
 */
export function useCountUp(value: number, ms = 700) {
  const instant = reduceMotion() || typeof requestAnimationFrame === 'undefined';
  const [shown, setShown] = useState(() => (instant ? value : 0));
  const cur = useRef(shown);
  useEffect(() => {
    if (instant) {
      setShown((cur.current = value));
      return;
    }
    let raf = 0;
    const from = cur.current;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - p, 3);
      setShown((cur.current = from + (value - from) * e));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms, instant]);
  return shown;
}

/**
 * Jumlah kolom supaya kotak-kotak terbagi rata per baris: sebanyak yang muat (lebar minimal `min`),
 * lalu dikurangi sampai baris terakhir hampir penuh. 14 kotak yang muat 12 per baris menjadi 7 + 7, bukan 12 + 2.
 */
export function balancedCols(width: number, n: number, min: number, gap: number) {
  if (width <= 0 || n <= 0) return 0;
  const fit = Math.max(1, Math.floor((width + gap) / (min + gap)));
  const rows = Math.ceil(n / fit);
  return Math.ceil(n / rows);
}

/** Lebar elemen, diperbarui saat ukurannya berubah. */
export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}
