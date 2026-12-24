import { addDays } from './dates';
import { type CheckInIndex, countsOn, isAvoid, isDoneOn, perHabit, periodOf, periodProgressUntil, periodQuota, targetOn, valueOn } from './schedule';
import type { DateKey, Habit } from './types';

const MAX_LOOKBACK_DAYS = 3650;
/** Setelah 13 hari dilakukan tiap hari, jarak ke 100 tinggal separuh (rumus skor Loop Habit Tracker). */
const HALF_LIFE = 13;

export interface Strength {
  /** 0..1. Naik tiap kali dilakukan, turun sedikit saat terlewat; tidak pernah kembali ke nol karena satu hari. */
  score: number;
  /** Skor pada akhir tiap jadwal yang sudah dinilai, dari yang terlama. */
  history: { date: DateKey; score: number }[];
}

/** Bagian minggu yang terjadwal, untuk menyamakan laju kebiasaan harian dan yang jarang. */
function density(h: Habit): number {
  const f = h.frequency;
  if (f.kind === 'weekdays') return f.days.length / 7;
  if (f.kind === 'everyN') return 1 / Math.max(1, f.every);
  return 1;
}

/**
 * Kekuatan kebiasaan: rata-rata berbobot yang mengutamakan hari-hari terakhir. Berbeda dari streak,
 * satu hari terlewat hanya mengurangi sedikit. Hari yang dilewati (libur, sakit) tidak dihitung.
 */
export const strengthOf = perHabit(computeStrength);

function computeStrength(h: Habit, idx: CheckInIndex, todayKey: DateKey): Strength {
  const oldest = addDays(todayKey, -MAX_LOOKBACK_DAYS);
  const from = h.startDate > oldest ? h.startDate : oldest;
  const history: Strength['history'] = [];
  let score = 0;
  const step = (date: DateKey, value: number, keep: number) => {
    score = score * keep + value * (1 - keep);
    history.push({ date, score });
  };

  const p = periodOf(h);
  if (p) {
    const len = p.unit === 'weeks' ? 7 : 30;
    const perDay = p.sum ? 1 : Math.min(1, p.quota / len);
    const keep = 0.5 ** ((Math.sqrt(perDay) * len) / HALF_LIFE);
    for (let ps = p.start(from); ps <= todayKey; ps = addDays(p.end(ps), 1)) {
      const end = p.end(ps);
      const need = periodQuota(h, idx, ps);
      if (need <= 0) continue;
      const value = Math.min(1, periodProgressUntil(h, idx, end) / need);
      // Periode yang masih berjalan baru dinilai setelah targetnya tercapai.
      if (end >= todayKey && value < 1) continue;
      step(end > todayKey ? todayKey : end, value, keep);
    }
    return { score, history };
  }

  const avoid = isAvoid(h);
  const keep = 0.5 ** (1 / (Math.sqrt(density(h)) * HALF_LIFE));
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    const done = isDoneOn(h, idx, k);
    if (k === todayKey && (avoid || !done)) continue; // hari ini belum berakhir
    step(k, done ? 1 : avoid ? 0 : Math.min(1, valueOn(idx, h.id, k) / targetOn(h, k)), keep);
  }
  return { score, history };
}
