import { mergeInto } from '@habit/core';
import { ApiError, api } from './api';
import { actions, getState, isCounter, setChangeHandler, setState } from './store';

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

async function run() {
  const s = getState();
  if (!s.auth) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    setState((st) => ({ sync: { ...st.sync, status: 'offline' } }), false);
    return;
  }
  const habits = s.dirtyHabits.map((id) => s.habits[id]).filter((h) => h !== undefined);
  const checkins = s.dirtyCheckins.map((id) => s.checkins[id]).filter((c) => c !== undefined)
    .map((c) => (s.bases[c.id] !== undefined && c.value >= 0 && isCounter(s.habits[c.habitId]) ? { ...c, base: s.bases[c.id] } : c));
  const categories = s.dirtyCategories.map((id) => s.categories[id]).filter((c) => c !== undefined);
  const prefs = s.prefsDirty && s.prefsUpdatedAt > 0 ? [actions.prefsDoc()] : [];
  const sent = new Map<string, number>([...habits, ...checkins, ...categories].map((r) => [r.id, r.updatedAt]));
  const sentPrefs = s.prefsUpdatedAt;
  setState((st) => ({ sync: { ...st.sync, status: 'syncing' } }), false);
  try {
    const res = await api.sync(s.auth.server, s.auth.token, { cursor: s.cursor, habits, checkins, categories, prefs });
    setState((st) => {
      const hs = { ...st.habits };
      const cs = { ...st.checkins };
      const ks = { ...st.categories };
      const replaced = new Set([...mergeInto(hs, res.habits), ...mergeInto(cs, res.checkins), ...mergeInto(ks, res.categories ?? [])]);
      const stillDirty = (id: string, rec: { updatedAt: number } | undefined) =>
        !replaced.has(id) && (!sent.has(id) || rec?.updatedAt !== sent.get(id));
      const dirtyCheckins = st.dirtyCheckins.filter((id) => stillDirty(id, cs[id]));
      const bases = Object.fromEntries(Object.entries(st.bases).filter(([id]) => dirtyCheckins.includes(id)));
      return {
        habits: hs,
        checkins: cs,
        categories: ks,
        cursor: res.cursor,
        dirtyHabits: st.dirtyHabits.filter((id) => stillDirty(id, hs[id])),
        dirtyCheckins,
        dirtyCategories: st.dirtyCategories.filter((id) => stillDirty(id, ks[id])),
        bases,
        prefsDirty: st.prefsDirty && st.prefsUpdatedAt !== sentPrefs,
        sync: { status: 'ok', lastSyncAt: Date.now(), error: null },
      };
    });
    for (const p of res.prefs ?? []) actions.applyRemotePrefs(p);
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError(0, String(e));
    if (err.status === 401) {
      setState((st) => ({ auth: null, sync: { ...st.sync, status: 'error', error: 'Sesi berakhir, silakan masuk lagi' } }));
      return;
    }
    setState((st) => ({ sync: { ...st.sync, status: err.status === 0 ? 'offline' : 'error', error: err.message } }), false);
  }
}

export function syncSoon(ms = 1500) {
  if (!getState().auth) return;
  if (debounce) clearTimeout(debounce);
  debounce = setTimeout(() => void syncNow(), ms);
}

/** Setelah login/daftar: tandai semua data lokal agar ikut terunggah, lalu sinkron. */
export async function signedIn(server: string, token: string, email: string) {
  setState((s) => ({
    auth: { server, token, email },
    cursor: 0,
    dirtyHabits: Object.keys(s.habits),
    dirtyCheckins: Object.keys(s.checkins),
    dirtyCategories: Object.keys(s.categories),
    prefsDirty: s.prefsUpdatedAt > 0,
    bases: {},
  }));
  await syncNow();
}

export function signOut(clearData: boolean) {
  setState({ auth: null, cursor: 0, bases: {}, sync: { status: 'idle', lastSyncAt: null, error: null } });
  if (clearData) actions.clearLocal();
}

/** Mulai sinkron otomatis: setelah perubahan, berkala, saat online / jendela aktif. */
export function startAutoSync(intervalMs = 60_000) {
  setChangeHandler(() => syncSoon());
  const tick = () => void syncNow();
  const onVis = () => document.visibilityState === 'visible' && tick();
  window.addEventListener('online', tick);
  document.addEventListener('visibilitychange', onVis);
  const timer = setInterval(tick, intervalMs);
  tick();
  return () => {
    setChangeHandler(null);
    window.removeEventListener('online', tick);
    document.removeEventListener('visibilitychange', onVis);
    clearInterval(timer);
  };
}
