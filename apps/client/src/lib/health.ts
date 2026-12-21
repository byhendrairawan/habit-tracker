import { type HealthSource, addDays, checkInId, fromKey, toKey, today } from '@habit/core';
import { isNative } from './platform';
import { actions, getState } from './store';

/**
 * Health Connect (Android): isi progres kebiasaan otomatis dari langkah, jarak, kalori, tidur,
 * mindfulness, dan olahraga. Nilai hanya dinaikkan (catatan manual yang lebih besar tetap).
 */
type HealthType = 'steps' | 'distance' | 'calories' | 'sleep' | 'mindfulness' | 'workouts';
const TYPE: Record<HealthSource, HealthType> = { steps: 'steps', distance: 'distance', calories: 'calories', sleep: 'sleep', mindfulness: 'mindfulness', exercise: 'workouts' };
const DAYS = 7;

export const healthAvailable = () => isNative();

const plugin = () => import('@capgo/capacitor-health').then((m) => m.Health);

export async function healthStatus(): Promise<'ok' | 'missing' | 'unsupported'> {
  if (!isNative()) return 'unsupported';
  try {
    const r = await (await plugin()).isAvailable();
    return r.available ? 'ok' : 'missing';
  } catch {
    return 'unsupported';
  }
}

/** Minta izin baca untuk sumber yang dipakai. true bila semua diizinkan. */
export async function requestHealth(sources: HealthSource[]): Promise<boolean> {
  if (!isNative() || !sources.length) return false;
  try {
    const H = await plugin();
    if (!(await H.isAvailable()).available) return false;
    const read = [...new Set(sources.map((s) => TYPE[s]))];
    const r = await H.requestAuthorization({ read, write: [] });
    return read.every((t) => r.readAuthorized.includes(t));
  } catch {
    return false;
  }
}

export async function openHealthSettings() {
  try {
    await (await plugin()).openHealthConnectSettings();
  } catch {
    /* tidak tersedia */
  }
}

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const keyOf = (iso: string) => toKey(new Date(iso));

/** Total per tanggal (YYYY-MM-DD) untuk satu sumber selama `DAYS` hari terakhir. */
async function readDaily(src: HealthSource, from: string, to: string): Promise<Map<string, number>> {
  const H = await plugin();
  const start = fromKey(from);
  const end = new Date();
  const out = new Map<string, number>();
  const add = (k: string, v: number) => k >= from && k <= to && out.set(k, (out.get(k) ?? 0) + v);
  if (src === 'steps' || src === 'distance' || src === 'calories') {
    const { samples } = await H.queryAggregated({ dataType: TYPE[src], startDate: start.toISOString(), endDate: end.toISOString(), bucket: 'day', aggregation: 'sum' });
    for (const s of samples) add(keyOf(s.startDate), s.value);
    if (src === 'distance') for (const [k, v] of out) out.set(k, round(v / 1000, 2));
    else for (const [k, v] of out) out.set(k, Math.round(v));
  } else if (src === 'sleep') {
    // Tidur dihitung ke tanggal bangun; mulai dari sore sebelumnya agar tidur malam ikut terbaca.
    const s0 = new Date(start.getTime() - 12 * 3_600_000);
    const { samples } = await H.readSamples({ dataType: 'sleep', startDate: s0.toISOString(), endDate: end.toISOString(), limit: 500 });
    for (const s of samples) {
      if (s.sleepState === 'awake' || s.sleepState === 'inBed') continue;
      const awake = (s.stages ?? []).filter((x) => x.stage === 'awake').reduce((n, x) => n + x.durationMinutes, 0);
      add(keyOf(s.endDate), Math.max(0, s.value - awake));
    }
    for (const [k, v] of out) out.set(k, round(v / 60));
  } else if (src === 'mindfulness') {
    const { samples } = await H.readSamples({ dataType: 'mindfulness', startDate: start.toISOString(), endDate: end.toISOString(), limit: 500 });
    for (const s of samples) add(keyOf(s.startDate), s.value);
    for (const [k, v] of out) out.set(k, Math.round(v));
  } else {
    const { workouts } = await H.queryWorkouts({ startDate: start.toISOString(), endDate: end.toISOString(), limit: 200 });
    for (const w of workouts) add(keyOf(w.startDate), w.duration / 60);
    for (const [k, v] of out) out.set(k, Math.round(v));
  }
  return out;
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
