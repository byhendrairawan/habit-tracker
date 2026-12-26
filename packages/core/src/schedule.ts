import { addDays, diffDays, monthEnd, monthStart, weekStart, weekday } from './dates';
import type { CheckIn, DateKey, Habit } from './types';
import { PAST_MAX } from './validate';

export const checkInId = (habitId: string, date: DateKey) => `${habitId}:${date}`;

/** Index check-in: habitId -> date -> CheckIn (hanya yang tidak terhapus). */
export type CheckInIndex = Map<string, Map<DateKey, CheckIn>>;

export function indexCheckIns(checkins: Iterable<CheckIn>): CheckInIndex {
  const idx: CheckInIndex = new Map();
  for (const c of checkins) {
    if (c.deleted) continue;
    let m = idx.get(c.habitId);
    if (!m) idx.set(c.habitId, (m = new Map()));
    m.set(c.date, c);
  }
  return idx;
}

export function isActive(h: Habit): boolean {
  return !h.deleted && !h.archived;
}

export const isAvoid = (h: Habit) => h.kind === 'avoid';

/** Semua jam pengingat sebuah habit (format baru `reminders`, atau `reminder` lama). */
export function remindersOf(h: Habit): string[] {
  if (h.reminders && h.reminders.length) return h.reminders;
  return h.reminder ? [h.reminder] : [];
}

/** Nilai mentah hari itu; nilai "dilewati" (-1) dibaca sebagai 0. */
export function valueOn(idx: CheckInIndex, habitId: string, date: DateKey): number {
  const v = idx.get(habitId)?.get(date)?.value ?? 0;
  return v < 0 ? 0 : v;
}

/**
 * Nilai khusus check-in untuk menandai kebiasaan "dilewati" pada suatu hari
 * (sakit, bepergian). Hari yang dilewati tidak dihitung terjadwal dan tidak memutus streak.
 */
export const SKIP_VALUE = -1;

export function isSkippedOn(idx: CheckInIndex, habitId: string, date: DateKey): boolean {
  return idx.get(habitId)?.get(date)?.value === SKIP_VALUE;
}

/**
 * Periode kuota untuk habit fleksibel: perWeek/weeklyTotal = minggu (Senin), perMonth = bulan.
 * Habit harian, hari tertentu, dan setiap-N-hari tidak punya periode (null).
 */
export interface Period {
  unit: 'weeks' | 'months';
  start: (d: DateKey) => DateKey;
  end: (d: DateKey) => DateKey;
  /** Berapa "hari selesai" (atau jumlah nilai, untuk weeklyTotal) yang dibutuhkan per periode. */
  quota: number;
  /** true bila kuota dihitung dari jumlah nilai (weeklyTotal), bukan jumlah hari selesai. */
  sum: boolean;
}

export function periodOf(h: Habit): Period | null {
  const f = h.frequency;
  if (f.kind === 'perWeek') return { unit: 'weeks', start: weekStart, end: (d) => addDays(weekStart(d), 6), quota: f.times, sum: false };
  if (f.kind === 'weeklyTotal') return { unit: 'weeks', start: weekStart, end: (d) => addDays(weekStart(d), 6), quota: h.target, sum: true };
  if (f.kind === 'perMonth') return { unit: 'months', start: monthStart, end: monthEnd, quota: f.times, sum: false };
  return null;
}

/**
 * Kebiasaan seperti pada tanggal itu: target (dan jumlah kali per periode) sebelum diganti berlaku untuk hari-hari lama,
 * sehingga menaikkan target tidak menghapus streak. Tanpa perubahan, objek yang sama dikembalikan.
 */
export function habitOn(h: Habit, date: DateKey): Habit {
  const p = h.past?.find((x) => date <= x.until);
  if (!p) return h;
  const f = h.frequency;
  return { ...h, target: p.target, frequency: p.times && (f.kind === 'perWeek' || f.kind === 'perMonth') ? { ...f, times: p.times } : f };
}

export function targetOn(h: Habit, date: DateKey): number {
  if (!h.past) return h.target;
  return h.past.find((x) => date <= x.until)?.target ?? h.target;
}

/**
 * Daftar target lama setelah kebiasaan diubah dari `a` ke `b`, atau undefined bila tidak perlu.
 * Kuota berperiode berganti di awal periode, supaya periode yang sedang berjalan memakai satu target.
 * `keep`: hari terakhir yang masih memakai target lama (bawaannya kemarin; boleh di depan, mis. akhir minggu ini).
 */
export function pastAfter(a: Habit, b: Habit, todayKey: DateKey, keep?: DateKey): Habit['past'] {
  const fa = a.frequency;
  const fb = b.frequency;
  // Target mingguan dan target harian tidak bisa dibandingkan; kebiasaan yang dihindari tidak punya target.
  if (isAvoid(a) || isAvoid(b) || (fa.kind === 'weeklyTotal') !== (fb.kind === 'weeklyTotal')) return undefined;
  const timesOf = (f: Habit['frequency']) => (f.kind === 'perWeek' || f.kind === 'perMonth' ? f.times : undefined);
  const same = fa.kind === fb.kind;
  let past = (a.past ?? []).map((p) => (same || !p.times ? p : { until: p.until, target: p.target }));
  const times = same ? timesOf(fa) : undefined;
  const changed = a.target !== b.target || (same && times !== timesOf(fb));
  if (changed) {
    const period = periodOf(b);
    const until = period && period.sum ? (keep ? period.end(keep) : addDays(period.start(todayKey), -1)) : keep ?? addDays(todayKey, -1);
    const last = past.at(-1);
    // Diganti lagi pada hari yang sama: yang berlaku kemarin sudah tercatat. Kembali ke target semula: catatannya tidak perlu.
    if (last && last.until >= until) {
      if (last.target === b.target && last.times === timesOf(fb)) past = past.slice(0, -1);
    } else if (until >= a.startDate) past = [...past, { until, target: a.target, ...(times && { times }) }];
  }
  past = past.slice(-PAST_MAX);
  return past.length ? past : undefined;
}

/** Hari ini dihitung sebagai jadwal: terjadwal dan tidak dilewati. */
export function countsOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  return isScheduled(h, date) && !isSkippedOn(idx, h.id, date);
}

/** Hari itu diselesaikan lewat versi kecil (belum memenuhi target penuh). Tidak berlaku untuk avoid dan weeklyTotal. */
export function isMiniOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  const c = idx.get(h.id)?.get(date);
  return !!c?.mini && c.value >= 0 && c.value < targetOn(h, date) && !isAvoid(h) && h.frequency.kind !== 'weeklyTotal';
}

/** Selesai pada hari itu (per hari); versi kecil ikut dihitung. Untuk weeklyTotal: ada aktivitas hari itu. Untuk avoid: tidak ada kejadian. */
export function isDoneOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  const v = valueOn(idx, h.id, date);
  if (isAvoid(h)) return v === 0 && !isSkippedOn(idx, h.id, date);
  if (h.frequency.kind === 'weeklyTotal') return v > 0;
  return v >= targetOn(h, date) || isMiniOn(h, idx, date);
}

/** Progres periode sampai tanggal ini (inklusif): jumlah hari selesai, atau jumlah nilai untuk weeklyTotal. */
export function periodProgressUntil(h: Habit, idx: CheckInIndex, date: DateKey): number {
  const p = periodOf(h);
  if (!p) return isDoneOn(h, idx, date) ? 1 : 0;
  let n = 0;
  const from = p.start(date) < h.startDate ? h.startDate : p.start(date);
  for (let k = from; k <= date; k = addDays(k, 1)) n += p.sum ? valueOn(idx, h.id, k) : isDoneOn(h, idx, k) ? 1 : 0;
  return n;
}

/** Jumlah hari selesai dalam minggu (Senin..date) untuk habit perWeek. */
export function doneInWeekUntil(h: Habit, idx: CheckInIndex, date: DateKey): number {
  let n = 0;
  for (let k = weekStart(date); k <= date; k = addDays(k, 1)) if (isDoneOn(h, idx, k)) n++;
  return n;
}

/**
 * Kuota periode setelah dikurangi hari yang dilewati (libur, sakit): 3× per minggu dengan 4 dari 7 hari
 * dilewati menjadi 1×. Nol berarti periode itu netral: tidak menambah dan tidak memutus streak.
 */
export function periodQuota(h: Habit, idx: CheckInIndex, start: DateKey): number {
  const now = periodOf(h);
  if (!now) return 1;
  // Target yang diganti di tengah periode berlaku untuk seluruh periode itu.
  const p = h.past ? periodOf(habitOn(h, now.end(start)))! : now;
  const days = idx.get(h.id);
  if (!days) return p.quota;
  const end = p.end(start);
  let len = 0;
  let off = 0;
  for (let k = start; k <= end; k = addDays(k, 1)) {
    len++;
    if (days.get(k)?.value === SKIP_VALUE) off++;
  }
  if (!off) return p.quota;
  const q = (p.quota * (len - off)) / len;
  return p.sum ? q : Math.round(q);
}

const MAX_CACHED_DATES = 6;

/**
 * Hasil hitungan per kebiasaan disimpan selama kebiasaan, check-in-nya, dan tanggalnya tidak berubah.
 * Mencentang satu kebiasaan jadi hanya menghitung ulang kebiasaan itu.
 */
export function perHabit<R>(fn: (h: Habit, idx: CheckInIndex, todayKey: DateKey) => R) {
  const cache = new WeakMap<Habit, { map: unknown; size: number; by: Map<DateKey, R> }>();
  return (h: Habit, idx: CheckInIndex, todayKey: DateKey): R => {
    const map = idx.get(h.id);
    const size = map?.size ?? 0;
    let hit = cache.get(h);
    if (!hit || hit.map !== map || hit.size !== size) cache.set(h, (hit = { map, size, by: new Map() }));
    if (hit.by.has(todayKey)) return hit.by.get(todayKey)!;
    const r = fn(h, idx, todayKey);
    // Beberapa tanggal disimpan sekaligus: rekap menghitung per tanggal lain dan tidak boleh membuang hasil hari ini.
    if (hit.by.size >= MAX_CACHED_DATES) hit.by.delete(hit.by.keys().next().value!);
    hit.by.set(todayKey, r);
    return r;
  };
}

/**
 * Perbarui index dari index sebelumnya: peta kebiasaan yang check-in-nya tidak berubah dipakai ulang
 * (referensinya sama), sehingga cache `perHabit` tetap berlaku.
 * `changed`: id check-in yang berubah bila sudah diketahui, sehingga riwayat panjang tidak perlu dipindai.
 */
export function reindex(prev: { src: Record<string, CheckIn>; idx: CheckInIndex } | null, src: Record<string, CheckIn>, changed?: Iterable<string>): CheckInIndex {
  if (!prev) return indexCheckIns(Object.values(src));
  if (changed) {
    const idx: CheckInIndex = new Map(prev.idx);
    const fresh = new Set<string>();
    for (const id of changed) {
      const c = src[id] ?? prev.src[id];
      if (!c) continue;
      if (!fresh.has(c.habitId)) {
        fresh.add(c.habitId);
        idx.set(c.habitId, new Map(idx.get(c.habitId)));
      }
      const days = idx.get(c.habitId)!;
      if (src[id] && !c.deleted) days.set(c.date, c);
      else days.delete(c.date);
    }
    for (const h of fresh) if (!idx.get(h)!.size) idx.delete(h);
    return idx;
  }
  const touched = new Set<string>();
  for (const id in src) if (src[id] !== prev.src[id]) touched.add(src[id]!.habitId);
  for (const id in prev.src) if (!(id in src)) touched.add(prev.src[id]!.habitId);
  if (!touched.size) return prev.idx;
  const idx: CheckInIndex = new Map(prev.idx);
  for (const h of touched) idx.delete(h);
  for (const id in src) {
    const c = src[id]!;
    if (c.deleted || !touched.has(c.habitId)) continue;
    let m = idx.get(c.habitId);
    if (!m) idx.set(c.habitId, (m = new Map()));
    m.set(c.date, c);
  }
  return idx;
}

/** Apakah kuota periode (yang memuat `date`) sudah tercapai sampai tanggal itu. */
export function periodMet(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  const p = periodOf(h);
  return !!p && periodProgressUntil(h, idx, date) >= periodQuota(h, idx, p.start(date)) - 1e-9;
}

/** Apakah habit dijadwalkan pada tanggal ini (tanpa melihat progres). */
export function isScheduled(h: Habit, date: DateKey): boolean {
  if (h.deleted || date < h.startDate || (h.endDate && date > h.endDate)) return false;
  const f = h.frequency;
  switch (f.kind) {
    case 'daily':
      return true;
    case 'weekdays':
      return f.days.includes(weekday(date));
    case 'everyN':
      return diffDays(date, h.startDate) % Math.max(1, f.every) === 0;
    case 'perWeek':
    case 'perMonth':
    case 'weeklyTotal':
      return true;
    default:
      return false;
  }
}

/**
 * Apakah habit tampil di daftar hari ini. Habit berperiode disembunyikan bila kuota
 * periode itu sudah tercapai sebelum hari ini.
 */
export function isDueOn(h: Habit, idx: CheckInIndex, date: DateKey): boolean {
  if (h.archived || !isScheduled(h, date)) return false;
  const p = periodOf(h);
  if (p) {
    if (valueOn(idx, h.id, date) > 0 || isSkippedOn(idx, h.id, date)) return true;
    const before = date === p.start(date) || date <= h.startDate ? 0 : periodProgressUntil(h, idx, addDays(date, -1));
    return before < Math.max(p.sum ? 0.01 : 1, periodQuota(h, idx, p.start(date))) - 1e-9;
  }
  return true;
}

/** Tantangan berbatas waktu: progres hari selesai dari startDate selama goalDays hari. */
export interface Challenge {
  goal: number;
  done: number;
  /** Hari ke berapa sekarang (1..goal), atau goal bila sudah lewat. */
  day: number;
  end: DateKey;
  status: 'active' | 'won' | 'over';
}

/** Tantangan hanya untuk habit berjadwal harian (bukan kuota mingguan/bulanan). */
export function supportsChallenge(h: Pick<Habit, 'frequency'>): boolean {
  return !['perWeek', 'perMonth', 'weeklyTotal'].includes(h.frequency.kind);
}

export function challengeOf(h: Habit, idx: CheckInIndex, todayKey: DateKey): Challenge | null {
  if (!h.goalDays || h.goalDays < 1 || !supportsChallenge(h)) return null;
  const end = addDays(h.startDate, h.goalDays - 1);
  const last = todayKey < end ? todayKey : end;
  let done = 0;
  let due = 0;
  for (let k = h.startDate; k <= end; k = addDays(k, 1)) {
    if (!countsOn(h, idx, k)) continue;
    due++;
    // Kebiasaan yang dihindari baru lulus setelah harinya lewat, jadi hari ini belum dihitung.
    if (k <= last && !(isAvoid(h) && k >= todayKey) && isDoneOn(h, idx, k)) done++;
  }
  const goal = Math.max(1, due);
  const day = Math.min(h.goalDays, Math.max(1, diffDays(todayKey, h.startDate) + 1));
  const status = done >= goal ? 'won' : todayKey > end ? 'over' : 'active';
  return { goal, done: Math.min(done, goal), day, end, status };
}
