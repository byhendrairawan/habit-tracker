import { addDays, diffDays, rangeKeys, today, weekStart, weekday } from './dates';
import { type CheckInIndex, countsOn, isAvoid, isDoneOn, isDueOn, isMiniOn, isSkippedOn, perHabit, periodOf, periodProgressUntil, periodQuota, valueOn } from './schedule';
import { moodByDay } from './mood';
import type { DateKey, DayNote, Habit } from './types';

const MAX_LOOKBACK_DAYS = 3650;

export interface Streak {
  current: number;
  best: number;
  unit: 'days' | 'weeks' | 'months';
}

const nextPeriod = (unit: 'weeks' | 'months', start: DateKey, end: (d: DateKey) => DateKey) => (unit === 'weeks' ? addDays(start, 7) : addDays(end(start), 1));
const prevPeriod = (unit: 'weeks' | 'months', start: DateKey, startOf: (d: DateKey) => DateKey) => (unit === 'weeks' ? addDays(start, -7) : startOf(addDays(start, -1)));

/** Streak per habit. Hari ini yang belum selesai tidak memutus streak. */
export const habitStreak = perHabit(computeStreak);

function computeStreak(h: Habit, idx: CheckInIndex, todayKey: DateKey): Streak {
  const p = periodOf(h);
  if (p) {
    /** null = periode netral (seluruhnya dilewati). */
    const met = (ps: DateKey) => {
      const need = periodQuota(h, idx, ps);
      const n = periodProgressUntil(h, idx, p.end(ps));
      return need <= 0 && n <= 0 ? null : n >= need - 1e-9;
    };
    const first = p.start(h.startDate);
    const cur = p.start(todayKey);
    let best = 0;
    let run = 0;
    for (let w = first; w <= cur; w = nextPeriod(p.unit, w, p.end)) {
      const ok = met(w);
      if (ok) best = Math.max(best, ++run);
      else if (ok === false && w !== cur) run = 0;
    }
    let current = 0;
    let w = cur;
    if (!met(w)) w = prevPeriod(p.unit, w, p.start);
    for (; w >= first; w = prevPeriod(p.unit, w, p.start)) {
      const ok = met(w);
      if (ok) current++;
      else if (ok === false) break;
    }
    return { current, best: Math.max(best, current), unit: p.unit };
  }

  const from = h.startDate > addDays(todayKey, -MAX_LOOKBACK_DAYS) ? h.startDate : addDays(todayKey, -MAX_LOOKBACK_DAYS);
  let best = 0;
  let run = 0;
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    if (isDoneOn(h, idx, k)) best = Math.max(best, ++run);
    else if (k !== todayKey) run = 0;
  }
  let current = 0;
  let k = todayKey;
  if (countsOn(h, idx, k) && !isDoneOn(h, idx, k)) k = addDays(k, -1);
  for (; k >= from; k = addDays(k, -1)) {
    if (!countsOn(h, idx, k)) continue;
    if (isDoneOn(h, idx, k)) current++;
    else break;
  }
  return { current, best: Math.max(best, current), unit: 'days' };
}

export interface DayScore {
  date: DateKey;
  due: number;
  done: number;
}

/**
 * Skor harian untuk grafik. Habit perWeek hanya dihitung pada hari ia diselesaikan
 * (tidak menghukum hari kosong; target mingguan diukur di completionRate).
 */
export function dayScore(habits: Habit[], idx: CheckInIndex, date: DateKey, todayKey: DateKey = today()): DayScore {
  let due = 0;
  let done = 0;
  for (const h of habits) {
    if (h.deleted || h.archived || !countsOn(h, idx, date)) continue;
    // Kebiasaan dihindari baru "lulus" setelah harinya lewat; hari ini belum dihitung.
    if (isAvoid(h) && date >= todayKey) continue;
    const ok = isDoneOn(h, idx, date);
    if (periodOf(h)) {
      if (ok) {
        due++;
        done++;
      }
      continue;
    }
    due++;
    if (ok) done++;
  }
  return { date, due, done };
}

/** Daftar habit untuk layar Hari Ini beserta status selesai. Yang dilewati tetap tampil, tapi tidak dihitung. */
export function dayItems(habits: Habit[], idx: CheckInIndex, date: DateKey, todayKey: DateKey = today()) {
  const items = habits
    .filter((h) => !h.deleted && isDueOn(h, idx, date))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.createdAt - b.createdAt)
    .map((h) => {
      const skipped = isSkippedOn(idx, h.id, date);
      return { habit: h, value: skipped ? 0 : (idx.get(h.id)?.get(date)?.value ?? 0), done: isDoneOn(h, idx, date), mini: isMiniOn(h, idx, date), skipped };
    });
  const counted = items.filter((i) => !i.skipped && !(isAvoid(i.habit) && date >= todayKey));
  return { items, done: counted.filter((i) => i.done).length, total: counted.length };
}

/** Jumlah yang jatuh tempo dan yang selesai untuk satu kebiasaan pada rentang inklusif. */
function tally(h: Habit, idx: CheckInIndex, from: DateKey, to: DateKey): { due: number; done: number } {
  let due = 0;
  let done = 0;
  const start = h.startDate > from ? h.startDate : from;
  if (h.deleted || h.archived || start > to) return { due, done };
  const p = periodOf(h);
  if (p) {
    for (let ps = p.start(start); ps <= to; ps = nextPeriod(p.unit, ps, p.end)) {
      const pe = p.end(ps);
      const a = ps < start ? start : ps;
      const b = pe > to ? to : pe;
      const len = diffDays(pe, ps) + 1;
      const span = diffDays(b, a) + 1;
      const quota = periodQuota(h, idx, ps);
      if (quota <= 0) continue;
      let n = 0;
      for (let k = a; k <= b; k = addDays(k, 1)) n += p.sum ? valueOn(idx, h.id, k) : isDoneOn(h, idx, k) ? 1 : 0;
      if (p.sum) {
        const pDue = span / len;
        due += pDue;
        done += Math.min(n / quota, pDue);
      } else {
        const pDue = (quota * span) / len;
        due += pDue;
        done += Math.min(n, pDue);
      }
    }
    return { due, done };
  }
  for (let k = start; k <= to; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    due++;
    if (isDoneOn(h, idx, k)) done++;
  }
  return { due, done };
}

const rateOf = (list: { due: number; done: number }[]) => {
  const due = list.reduce((n, x) => n + x.due, 0);
  return due === 0 ? null : list.reduce((n, x) => n + x.done, 0) / due;
};

/** Persentase penyelesaian (0..1) pada rentang tanggal inklusif; null bila tidak ada jadwal. */
export function completionRate(habits: Habit[], idx: CheckInIndex, from: DateKey, to: DateKey): number | null {
  return rateOf(habits.map((h) => tally(h, idx, from, to)));
}

/**
 * Seperti completionRate sampai hari ini, tetapi hari ini baru dihitung bila hasilnya sudah pasti: kebiasaannya
 * selesai, atau yang dihindari terlanjur terjadi. Tanpa ini angkanya turun setiap pagi. null bila belum ada yang bisa dihitung.
 */
export function rateToDate(habits: Habit[], idx: CheckInIndex, from: DateKey, todayKey: DateKey): number | null {
  return rateOf(habits.map((h) => {
    const past = tally(h, idx, from, addDays(todayKey, -1));
    const settled = isAvoid(h) ? valueOn(idx, h.id, todayKey) > 0 : isDoneOn(h, idx, todayKey);
    if (!settled) return past;
    const all = tally(h, idx, from, todayKey);
    // Jatah mingguan atau bulanan bertambah tiap hari: mengisi sedikit tidak boleh menurunkan angkanya.
    return periodOf(h) && past.due > 0 && all.done / all.due < past.done / past.due ? past : all;
  }));
}

/** Hari berturut-turut di mana semua habit terjadwal selesai. */
export function perfectDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): number {
  let k = todayKey;
  const t = dayScore(habits, idx, k, todayKey);
  if (t.done < t.due) k = addDays(k, -1);
  let n = 0;
  for (let i = 0; i < MAX_LOOKBACK_DAYS; i++, k = addDays(k, -1)) {
    const s = dayScore(habits, idx, k, todayKey);
    if (s.due === 0) {
      if (habits.every((h) => h.startDate > k)) break;
      continue;
    }
    if (s.done < s.due) break;
    n++;
  }
  return n;
}

/**
 * Hari aktif berturut-turut: hari dengan penyelesaian minimal `threshold` (default 75%).
 * Lebih ramah daripada hari sempurna; hari ini yang belum mencapai ambang tidak memutus streak.
 */
export function activeDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey, threshold = 0.75): number {
  const ok = (s: DayScore) => s.done / s.due >= threshold - 1e-9;
  let k = todayKey;
  const t = dayScore(habits, idx, k, todayKey);
  if (t.due > 0 && !ok(t)) k = addDays(k, -1);
  let n = 0;
  for (let i = 0; i < MAX_LOOKBACK_DAYS; i++, k = addDays(k, -1)) {
    const s = dayScore(habits, idx, k, todayKey);
    if (s.due === 0) {
      if (habits.every((h) => h.startDate > k)) break;
      continue;
    }
    if (!ok(s)) break;
    n++;
  }
  return n;
}

/** Streak hari aktif terpanjang sepanjang riwayat. */
export function bestActiveDayStreak(habits: Habit[], idx: CheckInIndex, todayKey: DateKey, threshold = 0.75): number {
  const live = habits.filter((h) => !h.deleted && !h.archived);
  if (!live.length) return 0;
  let from = live.reduce((m, h) => (h.startDate < m ? h.startDate : m), todayKey);
  if (from < addDays(todayKey, -MAX_LOOKBACK_DAYS)) from = addDays(todayKey, -MAX_LOOKBACK_DAYS);
  let best = 0;
  let run = 0;
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    const s = dayScore(habits, idx, k, todayKey);
    if (s.due === 0) continue;
    if (s.done / s.due >= threshold - 1e-9) best = Math.max(best, ++run);
    else if (k !== todayKey) run = 0;
  }
  return best;
}

export function series(habits: Habit[], idx: CheckInIndex, from: DateKey, to: DateKey): DayScore[] {
  return rangeKeys(from, to).map((d) => dayScore(habits, idx, d));
}

export function totalCheckIns(habits: Habit[], idx: CheckInIndex): number {
  let n = 0;
  for (const h of habits) {
    if (h.deleted || isAvoid(h)) continue;
    for (const c of idx.get(h.id)?.values() ?? []) if (isDoneOn(h, idx, c.date)) n++;
  }
  return n;
}

export type Insight =
  | { kind: 'trend'; thisWeek: number; lastWeek: number }
  | { kind: 'bestWeekday'; weekday: number; rate: number }
  | { kind: 'topStreak'; habitId: string; name: string; streak: Streak }
  | { kind: 'needsAttention'; habitId: string; name: string; rate: number };

/** Tujuh hari terakhir dibanding tujuh hari sebelumnya. Hari ini belum selesai, jadi dihitung sampai kemarin. */
export function weekTrend(habits: Habit[], idx: CheckInIndex, todayKey: DateKey) {
  return {
    now: completionRate(habits, idx, addDays(todayKey, -7), addDays(todayKey, -1)),
    before: completionRate(habits, idx, addDays(todayKey, -14), addDays(todayKey, -8)),
  };
}

export function insights(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): Insight[] {
  const active = habits.filter((h) => !h.deleted && !h.archived);
  if (active.length === 0) return [];
  const out: Insight[] = [];

  const { now: thisWeek, before: lastWeek } = weekTrend(active, idx, todayKey);
  // Hanya tampilkan tren bila bergerak minimal 3 poin; tren datar tidak memberi info baru.
  if (thisWeek !== null && lastWeek !== null && Math.abs(thisWeek - lastWeek) >= 0.03) out.push({ kind: 'trend', thisWeek, lastWeek });

  const byDow = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
  for (const s of series(active, idx, addDays(todayKey, -55), addDays(todayKey, -1))) {
    const b = byDow[weekday(s.date)]!;
    b.due += s.due;
    b.done += s.done;
  }
  let bestDow = -1;
  let bestRate = 0;
  byDow.forEach((b, i) => {
    if (b.due >= 3 && b.done / b.due > bestRate) {
      bestRate = b.done / b.due;
      bestDow = i;
    }
  });
  if (bestDow >= 0 && bestRate > 0) out.push({ kind: 'bestWeekday', weekday: bestDow, rate: bestRate });

  let top: Insight | null = null;
  for (const h of active) {
    const s = habitStreak(h, idx, todayKey);
    if (s.current > 0 && (!top || (top.kind === 'topStreak' && s.current > top.streak.current)))
      top = { kind: 'topStreak', habitId: h.id, name: h.name, streak: s };
  }
  if (top) out.push(top);

  let worst: Insight | null = null;
  for (const h of active) {
    if (diffDays(todayKey, h.startDate) < 7) continue;
    const r = completionRate([h], idx, addDays(todayKey, -30), addDays(todayKey, -1));
    if (r !== null && r < 0.5 && (!worst || (worst.kind === 'needsAttention' && r < worst.rate)))
      worst = { kind: 'needsAttention', habitId: h.id, name: h.name, rate: r };
  }
  if (worst) out.push(worst);
  return out;
}

/** Rekap jumlah untuk kebiasaan berhitung (gelas, menit, km): total, rata-rata per hari yang diisi, terbanyak, dan per minggu. */
export interface VolumeStats {
  total: number;
  days: number;
  average: number;
  max: { date: DateKey; value: number } | null;
  weeks: { from: DateKey; value: number }[];
}

export function volumeStats(h: Habit, idx: CheckInIndex, todayKey: DateKey, weeks = 12): VolumeStats {
  let total = 0;
  let days = 0;
  let max: VolumeStats['max'] = null;
  const first = addDays(weekStart(todayKey), -7 * (weeks - 1));
  const buckets = Array.from({ length: weeks }, (_, i) => ({ from: addDays(first, i * 7), value: 0 }));
  for (const c of idx.get(h.id)?.values() ?? []) {
    if (c.value <= 0 || c.date > todayKey) continue;
    total += c.value;
    days++;
    if (!max || c.value > max.value) max = { date: c.date, value: c.value };
    const b = buckets[Math.floor(diffDays(c.date, first) / 7)];
    if (b) b.value += c.value;
  }
  return { total, days, average: days ? total / days : 0, max, weeks: buckets };
}

/** Suasana hati per hari (lihat moodByDay) dan kaitannya dengan penyelesaian. */
export interface MoodStats {
  days: { date: DateKey; mood: number }[];
  average: number | null;
  /** Rata-rata penyelesaian pada hari bersuasana baik (>= 4) dan kurang (<= 2); null bila datanya kurang dari 3 hari. */
  goodRate: number | null;
  lowRate: number | null;
}

export function moodStats(habits: Habit[], idx: CheckInIndex, from: DateKey, to: DateKey, notes: Record<string, DayNote> = {}): MoodStats {
  const days = [...moodByDay(habits, idx, notes, from, to)].map(([date, mood]) => ({ date, mood })).sort((a, b) => (a.date < b.date ? -1 : 1));
  const rate = (pick: (m: number) => boolean) => {
    const rs = days.filter((d) => pick(d.mood)).map((d) => dayScore(habits, idx, d.date, to)).filter((s) => s.due > 0);
    return rs.length < 3 ? null : rs.reduce((a, s) => a + s.done / s.due, 0) / rs.length;
  };
  return {
    days,
    average: days.length ? days.reduce((a, d) => a + d.mood, 0) / days.length : null,
    goodRate: rate((m) => m >= 4),
    lowRate: rate((m) => m <= 2),
  };
}

/** Lencana pencapaian, dihitung dari data (tidak disimpan). */
export interface Badge {
  id: string;
  title: string;
  desc: string;
  icon: string;
  earned: boolean;
  /** Progres menuju lencana (0..1). */
  progress: number;
}

export function badges(habits: Habit[], idx: CheckInIndex, todayKey: DateKey): Badge[] {
  const live = habits.filter((h) => !h.deleted);
  const active = live.filter((h) => !h.archived);
  const total = totalCheckIns(live, idx);
  let bestDays = 0;
  let bestWeeks = 0;
  let cleanBest = 0;
  for (const h of live) {
    const s = habitStreak(h, idx, todayKey);
    if (isAvoid(h)) cleanBest = Math.max(cleanBest, s.best);
    else if (s.unit === 'days') bestDays = Math.max(bestDays, s.best);
    else if (s.unit === 'weeks') bestWeeks = Math.max(bestWeeks, s.best);
  }
  const activeBest = bestActiveDayStreak(active, idx, todayKey);
  let perfect = 0;
  const from = active.reduce((m, h) => (h.startDate < m ? h.startDate : m), todayKey);
  const lookFrom = from < addDays(todayKey, -MAX_LOOKBACK_DAYS) ? addDays(todayKey, -MAX_LOOKBACK_DAYS) : from;
  for (let k = lookFrom; k <= todayKey; k = addDays(k, 1)) {
    const s = dayScore(active, idx, k, todayKey);
    if (s.due > 0 && s.done >= s.due) perfect++;
  }
  let challenges = 0;
  for (const h of live) {
    if (!h.goalDays) continue;
    const end = addDays(h.startDate, h.goalDays - 1);
    let due = 0;
    let done = 0;
    for (let k = h.startDate; k <= end && k <= todayKey; k = addDays(k, 1)) {
      if (!countsOn(h, idx, k)) continue;
      due++;
      if (isDoneOn(h, idx, k)) done++;
    }
    let all = 0;
    for (let k = h.startDate; k <= end; k = addDays(k, 1)) if (countsOn(h, idx, k)) all++;
    if (all > 0 && done >= all && due === all) challenges++;
  }
  const b = (id: string, title: string, desc: string, icon: string, have: number, need: number): Badge => ({
    id, title, desc, icon, earned: have >= need, progress: Math.min(1, have / need),
  });
  return [
    b('first', 'Langkah pertama', 'Selesaikan kebiasaan pertama', 'check', total, 1),
    b('streak7', 'Seminggu penuh', 'Streak 7 hari pada satu kebiasaan', 'flame', bestDays, 7),
    b('streak30', 'Sebulan konsisten', 'Streak 30 hari pada satu kebiasaan', 'flame', bestDays, 30),
    b('streak100', 'Seratus hari', 'Streak 100 hari pada satu kebiasaan', 'trophy', bestDays, 100),
    b('weeks8', 'Ritme mingguan', 'Target mingguan tercapai 8 minggu berturut-turut', 'today', bestWeeks, 8),
    b('active14', 'Dua minggu aktif', '14 hari aktif berturut-turut', 'sun', activeBest, 14),
    b('perfect10', 'Sepuluh hari sempurna', '10 hari dengan semua kebiasaan selesai', 'star', perfect, 10),
    b('total100', 'Seratus centang', '100 kebiasaan diselesaikan', 'tally', total, 100),
    b('total500', 'Lima ratus centang', '500 kebiasaan diselesaikan', 'tally', total, 500),
    b('clean30', 'Bebas 30 hari', '30 hari bersih pada kebiasaan yang dihindari', 'shield', cleanBest, 30),
    b('challenge', 'Penakluk tantangan', 'Selesaikan satu tantangan', 'summit', challenges, 1),
  ];
}
