import { type CheckIn, countTicks, hasSteps, mergeInto, mergeTicks, ticksOf, validateCategory, validateCheckIn, validateDayNote, validateHabit, validateMetric, validatePoint, validateReview, validateScore, validateTask } from '@habit/core';
import { ApiError, api } from './api';
import { pushShares } from './buddies';
import { clearPhotos, resendPhotos, syncPhotos } from './photos';
import { type State, actions, getState, isCounter, setChangeHandler, setState, stamp } from './store';

let running: Promise<void> | null = null;
let again = false;
let debounce: ReturnType<typeof setTimeout> | null = null;

/** Sinkronkan sekarang: kirim perubahan lokal, terima perubahan dari perangkat lain. */
export function syncNow(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = run().finally(() => {
    running = null;
    if (again) {
      again = false;
      void syncNow();
    }
  });
  return running;
}

/** Catatan per permintaan: jauh di bawah batas server (5.000 catatan, 5 MB). */
export const BATCH = 2000;

async function run() {
  // Data awal yang besar dikirim bertahap; berhenti bila satu putaran tidak mengurangi antrean.
  for (let left = Infinity; ; ) {
    const n = await pushPull();
    if (n === null || n === 0 || n >= left) return;
    left = n;
  }
}

/** Satu putaran kirim dan terima. Mengembalikan sisa antrean, atau null bila gagal / tidak masuk. */
async function pushPull(): Promise<number | null> {
  const s = getState();
  if (!s.auth) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setState((st) => ({ sync: { ...st.sync, status: 'offline' } }), false);
    return null;
  }
  // Catatan yang tidak lolos validasi membuat server menolak seluruh permintaan. Lepaskan dari antrean
  // (tetap tersimpan di perangkat) agar satu catatan rusak tidak menghentikan sinkron selamanya.
  const bad = new Set<string>();
  let room = BATCH;
  const take = <T>(ids: string[], map: Record<string, T>, check: (r: T) => string | null) => {
    const out: T[] = [];
    for (const id of ids) {
      if (room <= 0) break;
      const r = map[id];
      if (r === undefined || check(r)) bad.add(id);
      else {
        out.push(r);
        room--;
      }
    }
    return out;
  };
  const habits = take(s.dirtyHabits, s.habits, validateHabit);
  const categories = take(s.dirtyCategories, s.categories, validateCategory);
  const reviews = take(s.dirtyReviews, s.reviews, validateReview);
  const scores = take(s.dirtyScores, s.scores, validateScore);
  const tasks = take(s.dirtyTasks, s.tasks, validateTask);
  const days = take(s.dirtyDays, s.days, validateDayNote);
  const metrics = take(s.dirtyMetrics, s.metrics, validateMetric);
  const points = take(s.dirtyPoints, s.points, validatePoint);
  const checkins = take(s.dirtyCheckins, s.checkins, validateCheckIn)
    .map((c) => {
      const h = s.habits[c.habitId];
      if (s.bases[c.id] === undefined || c.value < 0) return c;
      if (h && hasSteps(h)) return c.ticks === undefined ? c : { ...c, baseTicks: s.bases[c.id] };
      return isCounter(h) ? { ...c, base: s.bases[c.id] } : c;
    });
  const prefs = s.prefsDirty && s.prefsUpdatedAt > 0 ? [actions.prefsDoc()] : [];
  const sent = new Map<string, number>([...habits, ...checkins, ...categories, ...reviews, ...scores, ...tasks, ...days, ...metrics, ...points].map((r) => [r.id, r.updatedAt]));
  const sentCheckins = new Map(checkins.map((c) => [c.id, c]));
  const sentPrefs = s.prefsUpdatedAt;
  // Keluar, ganti akun, atau hapus data selama permintaan berjalan: jawabannya bukan lagi untuk data yang sekarang.
  // Dibandingkan isinya, bukan objeknya: tab lain yang menyimpan membuat objek baru untuk akun yang sama.
  const mine = s.auth;
  const sameSession = () => {
    const st = getState();
    return st.auth?.server === mine.server && st.auth.email === mine.email && st.cursor >= s.cursor;
  };
  /** Jawaban dibuang: jangan biarkan tulisan "menyinkronkan" menggantung sampai putaran berikutnya. */
  const drop = () => {
    if (getState().sync.status === 'syncing') setState((st) => ({ sync: { ...st.sync, status: 'idle' } }), false);
    return null;
  };
  if (s.sync.status !== 'syncing') setState((st) => ({ sync: { ...st.sync, status: 'syncing' } }), false);
  try {
    const res = await api.sync(s.auth.server, s.auth.token, { cursor: s.cursor, habits, checkins, categories, prefs, reviews, scores, tasks, days, metrics, points });
    if (!sameSession()) return drop();
    if (res.token) setState((st) => ({ auth: st.auth && { ...st.auth, token: res.token! } }));
    const cats = res.categories ?? [];
    const revs = res.reviews ?? [];
    const scs = res.scores ?? [];
    const tks = res.tasks ?? [];
    const dys = res.days ?? [];
    const mts = res.metrics ?? [];
    const pts = res.points ?? [];
    // Server lama tidak mengenal jenis ini: biarkan menunggu di perangkat sampai servernya diperbarui.
    const unknown = new Set([...(res.reviews ? [] : reviews), ...(res.scores ? [] : scores), ...(res.tasks ? [] : tasks), ...(res.days ? [] : days), ...(res.metrics ? [] : metrics), ...(res.points ? [] : points)].map((r) => r.id));
    const quiet = !sent.size && !bad.size && !prefs.length && !res.habits.length && !res.checkins.length && !cats.length && !revs.length && !scs.length && !tks.length && !dys.length && !mts.length && !pts.length && res.cursor === s.cursor;
    setState((st) => {
      const sync = { status: 'ok' as const, lastSyncAt: Date.now(), error: null };
      if (quiet) return { sync };
      // Salin hanya bagian yang berubah: referensi yang sama berarti layar tidak perlu menghitung ulang.
      const replaced = new Set<string>();
      const merge = <T extends { id: string; updatedAt: number; deleted: boolean }>(cur: Record<string, T>, inc: T[]) => {
        if (!inc.length) return cur;
        const next = { ...cur };
        const ids = mergeInto(next, inc);
        // Jam perangkat yang terlalu maju dipotong server. Pakai versi server, supaya perubahan perangkat lain nanti tidak kalah.
        for (const r of inc) {
          const mine = next[r.id]!;
          if (mine.updatedAt > r.updatedAt && sent.get(r.id) === mine.updatedAt) {
            next[r.id] = r;
            ids.push(r.id);
          }
        }
        if (!ids.length) return cur;
        for (const id of ids) replaced.add(id);
        return next;
      };
      const hs = merge(st.habits, res.habits);
      // Hitungan yang ditambah lagi selama permintaan berjalan: pindahkan tambahannya ke atas nilai server yang baru,
      // supaya yang sudah terkirim tidak dihitung dua kali dan yang belum terkirim tidak hilang.
      const bases = { ...st.bases };
      const local = { ...st.checkins };
      let moved = false;
      const cs = merge(local, res.checkins.filter((c) => {
        const mine = local[c.id];
        const was = sentCheckins.get(c.id);
        const base = bases[c.id];
        if (!mine || base === undefined || mine.value < 0 || c.value < 0 || !st.dirtyCheckins.includes(c.id) || was?.updatedAt === mine.updatedAt || !(isCounter(hs[c.habitId]) || (hs[c.habitId] && hasSteps(hs[c.habitId]!)))) return true;
        const h = hs[c.habitId]!;
        if (hasSteps(h)) {
          const theirs = ticksOf(h, c);
          const ticks = mergeTicks(theirs, ticksOf(h, mine), was ? ticksOf(h, was) : base);
          const value = countTicks(ticks);
          local[c.id] = { ...mine, value, ticks, updatedAt: stamp(c), deleted: value === 0 && !mine.note && !mine.mood && !mine.mini && !mine.photo };
          bases[c.id] = theirs;
          moved = true;
          return false;
        }
        const server = c.deleted ? 0 : c.value;
        const value = Math.max(0, Math.round((server + mine.value - (was ? Math.max(0, was.value) : base)) * 1e6) / 1e6);
        const next: CheckIn = { ...mine, value, updatedAt: stamp(c), deleted: value === 0 && !mine.note && !mine.mood && !mine.mini && !mine.photo };
        local[c.id] = next;
        bases[c.id] = server;
        moved = true;
        return false;
      }));
      const checkinMap = cs === local && !moved ? st.checkins : cs;
      const ks = merge(st.categories, cats);
      const rs = merge(st.reviews, revs);
      const ss = merge(st.scores, scs);
      const ts = merge(st.tasks, tks);
      const ds = merge(st.days, dys);
      const ms = merge(st.metrics, mts);
      const ps = merge(st.points, pts);
      const still = (ids: string[], map: Record<string, { updatedAt: number }>) => {
        const out = ids.filter((id) => !bad.has(id) && !replaced.has(id) && (!sent.has(id) || unknown.has(id) || map[id]?.updatedAt !== sent.get(id)));
        return out.length === ids.length ? ids : out;
      };
      const dirtyCheckins = still(st.dirtyCheckins, cs);
      const waiting = new Set(dirtyCheckins);
      return {
        habits: hs,
        checkins: checkinMap,
        categories: ks,
        reviews: rs,
        scores: ss,
        tasks: ts,
        days: ds,
        metrics: ms,
        points: ps,
        cursor: res.cursor,
        dirtyHabits: still(st.dirtyHabits, hs),
        dirtyCheckins,
        dirtyCategories: still(st.dirtyCategories, ks),
        dirtyReviews: still(st.dirtyReviews, rs),
        dirtyScores: still(st.dirtyScores, ss),
        dirtyTasks: still(st.dirtyTasks, ts),
        dirtyDays: still(st.dirtyDays, ds),
        dirtyMetrics: still(st.dirtyMetrics, ms),
        dirtyPoints: still(st.dirtyPoints, ps),
        bases: Object.fromEntries(Object.entries(bases).filter(([id]) => waiting.has(id))),
        prefsDirty: st.prefsDirty && st.prefsUpdatedAt !== sentPrefs,
        sync,
      };
    }, !quiet);
    for (const p of res.prefs ?? []) actions.applyRemotePrefs(p);
    const left = pendingCount(getState()) - unknown.size;
    if (left <= 0) void syncPhotos().then(pushShares);
    return left;
  } catch (e) {
    if (!sameSession()) return drop();
    const err = e instanceof ApiError ? e : new ApiError(0, String(e));
    if (err.status === 401) {
      // Tab lain sudah memperbarui tokennya selama permintaan ini berjalan: ulangi dengan yang baru, jangan dikeluarkan.
      if (getState().auth!.token !== mine.token) {
        again = true;
        return drop();
      }
      setState({ auth: null, ended: { server: s.auth.server, email: s.auth.email }, sync: { status: 'idle', lastSyncAt: null, error: null } });
      return null;
    }
    setState((st) => ({ sync: { ...st.sync, status: err.status === 0 ? 'offline' : 'error', error: err.message } }), false);
    return null;
  }
}

/** Catatan yang belum terkirim ke server. */
export const pendingCount = (s: State) =>
  s.dirtyHabits.length + s.dirtyCheckins.length + s.dirtyCategories.length + s.dirtyReviews.length + s.dirtyScores.length + s.dirtyTasks.length + s.dirtyDays.length + s.dirtyMetrics.length + s.dirtyPoints.length;

export function syncSoon(ms = 1500) {
  if (!getState().auth) return;
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), ms);
}

/** Setelah login/daftar: tandai semua data lokal agar ikut terunggah, lalu sinkron. */
export async function signedIn(server: string, token: string, email: string) {
  await resendPhotos().catch(() => undefined);
  setState((s) => ({
    auth: { server, token, email },
    ended: null,
    // Baru masuk di perangkat ini: setelan akun yang dipakai. Setelan di sini hanya terunggah bila akunnya belum punya.
    ...(s.cursor === 0 && s.prefsUpdatedAt > 0 && { prefsUpdatedAt: 1 }),
    cursor: 0,
    dirtyHabits: Object.keys(s.habits),
    dirtyCheckins: Object.keys(s.checkins),
    dirtyCategories: Object.keys(s.categories),
    dirtyReviews: Object.keys(s.reviews),
    dirtyScores: Object.keys(s.scores),
    dirtyTasks: Object.keys(s.tasks),
    dirtyDays: Object.keys(s.days),
    dirtyMetrics: Object.keys(s.metrics),
    dirtyPoints: Object.keys(s.points),
    prefsDirty: s.prefsUpdatedAt > 0,
    bases: {},
  }));
  await syncNow();
}

export function signOut(clearData: boolean) {
  const auth = getState().auth;
  // Cabut sesi perangkat ini di server juga (bila terhubung), agar token lama tidak bisa dipakai lagi.
  if (auth) void api.sessions(auth.server, auth.token)
    .then(({ sessions }) => sessions.find((x) => x.current))
    .then((cur) => cur && api.revokeSession(auth.server, auth.token, cur.id))
    .catch(() => undefined);
  setState({ auth: null, ended: null, cursor: 0, bases: {}, sync: { status: 'idle', lastSyncAt: null, error: null } });
  if (clearData) {
    actions.clearLocal();
    void clearPhotos().catch(() => undefined);
  }
}

/** Mulai sinkron otomatis: setelah perubahan, berkala, saat online / jendela aktif. */
export function startAutoSync(intervalMs = 60_000) {
  setChangeHandler(() => syncSoon());
  const tick = () => void syncNow();
  const onVis = () => document.visibilityState === 'visible' && tick();
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', onVis);
  // Saat jendela tersembunyi tidak perlu menanyai server; begitu terlihat lagi langsung sinkron.
  const timer = setInterval(() => document.visibilityState !== 'hidden' && tick(), intervalMs);
  tick();
  return () => {
    setChangeHandler(null);
    window.removeEventListener('online', tick);
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(timer);
  };
}
