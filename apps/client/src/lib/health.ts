import { type HealthSource, addDays, checkInId, fromKey, toKey, today } from '@habit/core';
import { isNative } from './platform';
import { actions, getState } from './store';

/**
 * Health Connect (Android): isi progres kebiasaan otomatis dari langkah, jarak, kalori, tidur,
 * mindfulness, dan olahraga. Nilai hanya dinaikkan (catatan manual yang lebih besar tetap).
 *
 * Samsung Health menulis langkah, jarak dan kalori olahraga, sesi olahraga, serta tidur ke Health Connect.
 * Kalorinya dicatat sebagai kalori total per olahraga, bukan kalori aktif, jadi "Kalori aktif" juga
 * membaca kalori dari sesi olahraga. Mindfulness tidak dikirim Samsung Health.
 */
type HealthType = 'steps' | 'distance' | 'calories' | 'totalCalories' | 'sleep' | 'mindfulness' | 'workouts';
/** Izin baca yang diminta per sumber. */
export const HEALTH_READ: Record<HealthSource, HealthType[]> = {
  steps: ['steps'],
  distance: ['distance'],
  calories: ['calories', 'totalCalories', 'workouts'],
  sleep: ['sleep'],
  mindfulness: ['mindfulness'],
  exercise: ['workouts'],
};
/** Sumber yang diminta saat menekan Hubungkan. Mindfulness hanya bila dipakai kebiasaan (tidak ada di Samsung Health dan Health Connect lama). */
export const CONNECT_SOURCES: HealthSource[] = ['steps', 'distance', 'calories', 'sleep', 'exercise'];
const DAYS = 7;
export const HEALTH_STORE_URL = 'https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata';

export const healthAvailable = () => isNative();

const plugin = () => import('@capgo/capacitor-health').then((m) => m.Health);

export type HealthState = 'ok' | 'missing' | 'update' | 'unsupported';

export async function healthStatus(): Promise<HealthState> {
  if (!isNative()) return 'unsupported';
  try {
    const r = await (await plugin()).isAvailable();
    if (r.available) return 'ok';
    return /update/i.test(r.reason ?? '') ? 'update' : 'missing';
  } catch {
    return 'unsupported';
  }
}

/** Sumber dianggap tersambung bila datanya bisa dibaca. Kalori cukup salah satu: kalori aktif, atau kalori total + olahraga. */
export function sourceGranted(src: HealthSource, granted: ReadonlySet<string>): boolean {
  if (src === 'calories') return granted.has('calories') || (granted.has('totalCalories') && granted.has('workouts'));
  return HEALTH_READ[src].every((t) => granted.has(t));
}

export interface HealthAccess { granted: HealthSource[]; denied: HealthSource[] }

const typesFor = (sources: HealthSource[]) => [...new Set(sources.flatMap((s) => HEALTH_READ[s]))];
const split = (sources: HealthSource[], authorized: string[]): HealthAccess => {
  const g = new Set(authorized);
  return { granted: sources.filter((s) => sourceGranted(s, g)), denied: sources.filter((s) => !sourceGranted(s, g)) };
};

/** Minta izin baca untuk sumber tertentu. null bila Health Connect tidak bisa dipakai. */
export async function askHealth(sources: HealthSource[]): Promise<HealthAccess | null> {
  const src = [...new Set(sources)];
  if (!isNative() || !src.length) return null;
  try {
    const H = await plugin();
    if (!(await H.isAvailable()).available) return null;
    const r = await H.requestAuthorization({ read: typesFor(src), write: [] });
    return split(src, r.readAuthorized);
  } catch {
    return null;
  }
}

/** Cek izin tanpa memunculkan dialog. */
export async function checkHealth(sources: HealthSource[]): Promise<HealthAccess | null> {
  const src = [...new Set(sources)];
  if (!isNative() || !src.length) return null;
  try {
    const H = await plugin();
    if (!(await H.isAvailable()).available) return null;
    const r = await H.checkAuthorization({ read: typesFor(src), write: [] });
    return split(src, r.readAuthorized);
  } catch {
    return null;
  }
}

/** Sumber yang dipakai kebiasaan aktif. */
export const usedSources = (): HealthSource[] => [...new Set(Object.values(getState().habits).filter((h) => h.health && !h.deleted).map((h) => h.health!))];

/** Tombol Hubungkan: minta semua sumber yang biasa dikirim Samsung Health dan aplikasi lain, plus yang sudah dipakai. */
export const connectHealth = () => askHealth([...CONNECT_SOURCES, ...usedSources()]);

/** Minta izin baca untuk sumber yang dipakai. true bila semua diizinkan. */
export async function requestHealth(sources: HealthSource[]): Promise<boolean> {
  const r = await askHealth(sources);
  return !!r && r.denied.length === 0 && r.granted.length > 0;
}

export async function openHealthSettings() {
  try {
    await (await plugin()).openHealthConnectSettings();
  } catch {
    /* tidak tersedia */
  }
}

/** Buka Health Connect di Play Store (untuk memasang atau memperbarui). Capacitor membuka alamat luar lewat Android. */
export function openHealthStore() {
  window.location.assign(HEALTH_STORE_URL);
}

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const keyOf = (iso: string) => toKey(new Date(iso));

/** Gabungkan dua sumber per tanggal dengan nilai terbesar (tidak dijumlah agar tidak terhitung dua kali). */
export function maxByDay(a: Map<string, number>, b: Map<string, number>) {
  const out = new Map(a);
  for (const [k, v] of b) out.set(k, Math.max(out.get(k) ?? 0, v));
  return out;
}

/** Total per tanggal (YYYY-MM-DD) untuk satu sumber selama `DAYS` hari terakhir. */
async function readDaily(src: HealthSource, from: string, to: string): Promise<Map<string, number>> {
  const H = await plugin();
  const start = fromKey(from);
  const end = new Date();
  const range = { startDate: start.toISOString(), endDate: end.toISOString() };
  const collect = () => {
    const out = new Map<string, number>();
    const add = (k: string, v: number) => k >= from && k <= to && out.set(k, (out.get(k) ?? 0) + v);
    return { out, add };
  };
  const sumDaily = async (dataType: 'steps' | 'distance' | 'calories') => {
    const { out, add } = collect();
    const { samples } = await H.queryAggregated({ dataType, ...range, bucket: 'day', aggregation: 'sum' });
    for (const s of samples) add(keyOf(s.startDate), s.value);
    return out;
  };
  const workouts = async (pick: (w: { duration: number; totalEnergyBurned?: number }) => number) => {
    const { out, add } = collect();
    const { workouts } = await H.queryWorkouts({ ...range, limit: 200 });
    for (const w of workouts) add(keyOf(w.startDate), pick(w));
    return out;
  };
  if (src === 'steps') {
    const out = await sumDaily('steps');
    for (const [k, v] of out) out.set(k, Math.round(v));
    return out;
  }
  if (src === 'distance') {
    const out = await sumDaily('distance');
    for (const [k, v] of out) out.set(k, round(v / 1000, 2));
    return out;
  }
  if (src === 'calories') {
    // Kalori aktif (Google Fit, Fitbit, dll.) atau kalori sesi olahraga (Samsung Health). Izin salah satu cukup.
    const none = () => new Map<string, number>();
    const [active, fromWorkouts] = await Promise.all([sumDaily('calories').catch(none), workouts((w) => w.totalEnergyBurned ?? 0).catch(none)]);
    const out = maxByDay(active, fromWorkouts);
    for (const [k, v] of out) out.set(k, Math.round(v));
    return out;
  }
  const { out, add } = collect();
  if (src === 'sleep') {
    // Tidur dihitung ke tanggal bangun; mulai dari sore sebelumnya agar tidur malam ikut terbaca.
    const s0 = new Date(start.getTime() - 12 * 3_600_000);
    const { samples } = await H.readSamples({ dataType: 'sleep', startDate: s0.toISOString(), endDate: end.toISOString(), limit: 500 });
    for (const s of samples) {
      if (s.sleepState === 'awake' || s.sleepState === 'inBed') continue;
      const awake = (s.stages ?? []).filter((x) => x.stage === 'awake').reduce((n, x) => n + x.durationMinutes, 0);
      add(keyOf(s.endDate), Math.max(0, s.value - awake));
    }
    for (const [k, v] of out) out.set(k, round(v / 60));
    return out;
  }
  if (src === 'mindfulness') {
    const { samples } = await H.readSamples({ dataType: 'mindfulness', ...range, limit: 500 });
    for (const s of samples) add(keyOf(s.startDate), s.value);
    for (const [k, v] of out) out.set(k, Math.round(v));
    return out;
  }
  const mins = await workouts((w) => w.duration / 60);
  for (const [k, v] of mins) mins.set(k, Math.round(v));
  return mins;
}

let running = false;
let lastRun = 0;

/** Tarik data Health Connect ke check-in. Dipanggil saat aplikasi dibuka/kembali aktif. */
export async function pullHealth(force = false) {
  if (!isNative() || running || (!force && Date.now() - lastRun < 5 * 60_000)) return 0;
  const s = getState();
  const habits = Object.values(s.habits).filter((h) => h.health && !h.deleted && !h.archived && h.kind !== 'avoid');
  if (!habits.length) return 0;
  running = true;
  lastRun = Date.now();
  let changed = 0;
  try {
    const H = await plugin();
    if (!(await H.isAvailable()).available) return 0;
    const t = today();
    const from = addDays(t, -(DAYS - 1));
    const cache = new Map<HealthSource, Map<string, number>>();
    for (const h of habits) {
      const src = h.health!;
      let daily = cache.get(src);
      if (!daily) {
        daily = await readDaily(src, from, t).catch(() => new Map<string, number>());
        cache.set(src, daily);
      }
      for (const [k, v] of daily) {
        if (k < h.startDate || v <= 0) continue;
        const cur = getState().checkins[checkInId(h.id, k)];
        const curV = cur && !cur.deleted ? cur.value : 0;
        if (curV < 0 || v <= curV) continue; // dilewati atau sudah lebih besar
        actions.setValue(h.id, k, v);
        changed++;
      }
    }
  } catch {
    /* izin dicabut / Health Connect tidak terpasang: diam saja */
  } finally {
    running = false;
  }
  return changed;
}

/** Tarik saat mulai, saat aplikasi kembali aktif, dan tiap 15 menit. */
export function startHealthSync() {
  if (!isNative()) return () => undefined;
  const run = () => void pullHealth();
  const onVis = () => document.visibilityState === 'visible' && run();
  document.addEventListener('visibilitychange', onVis);
  const timer = setInterval(run, 15 * 60_000);
  setTimeout(run, 2500);
  return () => {
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(timer);
  };
}
