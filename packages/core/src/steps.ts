import type { CheckIn, Habit, HabitStep } from './types';
import { SALAT_STEPS } from './prayer';
import { HABIT_STEPS_MAX, STEP_K_MAX, STEP_TEXT_MAX } from './validate';

const bit = (k: number) => 2 ** k;
export const hasTick = (ticks: number, k: number) => (ticks & bit(k)) !== 0;

export function countTicks(ticks: number): number {
  let n = 0;
  for (let t = ticks; t; t &= t - 1) n++;
  return n;
}

export const hasSteps = (h: Pick<Habit, 'steps'>): boolean => !!h.steps?.length;
/** Langkah untuk ditampilkan: nama waktu salat mengikuti bahasa tampilan, bukan yang tersimpan. */
export const stepsOf = (h: Pick<Habit, 'steps' | 'salat'>): HabitStep[] => (h.salat ? (h.steps ?? []).map((s) => SALAT_STEPS.find((x) => x.k === s.k) ?? s) : h.steps ?? []);
const maskOf = (h: Pick<Habit, 'steps'>) => (h.steps ?? []).reduce((m, s) => m | bit(s.k), 0);

/**
 * Sesuaikan langkah yang dicentang dengan nilai baru: menambah berarti mencentang langkah pertama yang belum,
 * mengurangi berarti melepas dari yang terakhir. Dipakai saat nilai diubah tanpa menyebut langkahnya (widget, "selesai").
 */
export function fitTicks(h: Pick<Habit, 'steps'>, ticks: number, value: number): number {
  const steps = h.steps ?? [];
  let t = ticks & maskOf(h);
  const want = Math.min(steps.length, Math.max(0, Math.floor(value)));
  for (const s of steps) if (countTicks(t) < want) t |= bit(s.k);
  for (const s of [...steps].reverse()) if (countTicks(t) > want && hasTick(t, s.k)) t &= ~bit(s.k);
  return t;
}

/** Langkah yang dicentang pada satu check-in. Catatan dari versi lama (tanpa `ticks`) dibaca berurutan. */
export function ticksOf(h: Pick<Habit, 'steps'>, c: Pick<CheckIn, 'value' | 'ticks' | 'deleted'> | undefined): number {
  if (!c || c.deleted || c.value <= 0) return 0;
  if (c.ticks !== undefined && countTicks(c.ticks) === c.value) return c.ticks & maskOf(h);
  return fitTicks(h, c.ticks ?? 0, c.value);
}

/** Langkah pertama yang belum dicentang, atau null bila semua sudah. */
export function nextStep(h: Pick<Habit, 'steps' | 'salat'>, ticks: number): HabitStep | null {
  return stepsOf(h).find((s) => !hasTick(ticks, s.k)) ?? null;
}

/** Rapikan daftar langkah dari formulir; langkah baru mendapat nomor yang belum pernah dipakai selama masih ada. */
export function buildSteps(rows: { k?: number; text: string }[]): HabitStep[] {
  const clean = rows.map((r) => ({ k: r.k, text: r.text.trim().slice(0, STEP_TEXT_MAX) })).filter((r) => r.text).slice(0, HABIT_STEPS_MAX);
  const used = new Set(clean.map((r) => r.k).filter((k): k is number => k !== undefined));
  let next = Math.max(-1, ...used) + 1;
  return clean.map((r) => {
    if (r.k !== undefined) return { k: r.k, text: r.text };
    while (next <= STEP_K_MAX && used.has(next)) next++;
    let k = next;
    if (k > STEP_K_MAX) for (k = 0; used.has(k); ) k++;
    used.add(k);
    return { k, text: r.text };
  });
}

/** Gabungkan centang dari dua perangkat: `mine` berangkat dari `base`, sementara server sudah menjadi `theirs`. */
export function mergeTicks(theirs: number, mine: number, base: number): number {
  return (theirs & ~(base & ~mine)) | (mine & ~base);
}
