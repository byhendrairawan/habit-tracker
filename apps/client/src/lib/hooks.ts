import { type Habit, indexCheckIns } from '@habit/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from './store';

/** Habit yang belum dihapus + index check-in, dimemo per referensi state. */
export function useData() {
  const habitsMap = useStore((s) => s.habits);
  const checkinsMap = useStore((s) => s.checkins);
  const habits = useMemo<Habit[]>(
    () => Object.values(habitsMap).filter((h) => !h.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt),
    [habitsMap],
  );
  const idx = useMemo(() => indexCheckIns(Object.values(checkinsMap)), [checkinsMap]);
  return { habits, idx };
}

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

/** Tanggal hari ini yang ikut berganti saat lewat tengah malam. */
export function useToday() {
  const [k, setK] = useState(() => todayKey());
  useEffect(() => {
    const t = setInterval(() => setK(todayKey()), 60_000);
    return () => clearInterval(t);
  }, []);
  return k;
}
function todayKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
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
