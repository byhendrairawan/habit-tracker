import { type BuddyList, buildShare, today } from '@habit/core';
import { useSyncExternalStore } from 'react';
import { ApiError, api } from './api';
import { indexOf } from './data';
import { getState, subscribe } from './store';

/** Teman penyemangat: daftarnya selalu dari server dan tidak disimpan di perangkat. */
interface BuddyState { list: BuddyList | null; /** Servernya belum mengenal fitur ini. */ old: boolean; error: string | null }
let state: BuddyState = { list: null, old: false, error: null };
const listeners = new Set<() => void>();
const set = (p: Partial<BuddyState>) => { state = { ...state, ...p }; for (const l of listeners) l(); };

export const useBuddies = () => useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state, () => state);

const FRESH_MS = 5 * 60_000;
let loadedAt = 0;
let who = '';
/** Ringkasan yang terakhir dikirim per teman, supaya tidak dikirim ulang bila tidak berubah. */
const sent = new Map<string, string>();

export function resetBuddies() {
  loadedAt = 0;
  who = '';
  sent.clear();
  set({ list: null, old: false, error: null });
}

export async function loadBuddies(force = false) {
  const { auth } = getState();
  if (!auth) return;
  const me = `${auth.server}|${auth.email}`;
  if (me !== who) { resetBuddies(); who = me; }
  if (!force && Date.now() - loadedAt < FRESH_MS) return;
  loadedAt = Date.now();
  try {
    const list = await api.buddies(auth.server, auth.token);
    if (who === me) set({ list, old: false, error: null });
  } catch (e) {
    const err = e as ApiError;
    if (who !== me) return;
    if (err.status !== 404) loadedAt = 0; // gagal sesaat: coba lagi pada kesempatan berikutnya
    set({ old: err.status === 404, error: err.message });
  }
}

/** Kirim ringkasan terbaru ke server setelah data tersinkron. */
export async function pushShares() {
  const { auth, habits, checkins, settings } = getState();
  if (!auth || !state.list) return;
  for (const b of state.list.mine) {
    const share = buildShare(b.habits, habits, indexOf(checkins), today());
    const body = JSON.stringify([share, settings.name]);
    if (sent.get(b.id) === body) continue;
    try {
      await api.buddyShare(auth.server, auth.token, b.id, { share, name: settings.name });
      sent.set(b.id, body);
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) loadedAt = 0; // sudah diputus: muat ulang daftarnya
      return;
    }
  }
}

export async function invite(habits: string[]) {
  const { auth, habits: all, checkins, settings } = getState();
  if (!auth) return;
  await api.buddyInvite(auth.server, auth.token, { habits, name: settings.name, share: buildShare(habits, all, indexOf(checkins), today()) });
  await loadBuddies(true);
}

export async function changeShared(id: string, habits: string[]) {
  const { auth, habits: all, checkins, settings } = getState();
  if (!auth) return;
  await api.buddyShare(auth.server, auth.token, id, { habits, share: buildShare(habits, all, indexOf(checkins), today()), name: settings.name });
  await loadBuddies(true);
}

export async function join(code: string) {
  const { auth, settings } = getState();
  if (!auth) return null;
  const r = await api.buddyJoin(auth.server, auth.token, { code, name: settings.name });
  await loadBuddies(true);
  return r;
}

export async function unlink(id: string) {
  const { auth } = getState();
  if (!auth) return;
  await api.buddyRemove(auth.server, auth.token, id);
  await loadBuddies(true);
}

export async function cheer(id: string, text: string) {
  const { auth } = getState();
  if (!auth) return;
  await api.buddyCheer(auth.server, auth.token, id, text);
  if (state.list) set({ list: { ...state.list, watching: state.list.watching.map((w) => (w.id === id ? { ...w, cheeredAt: Date.now() } : w)) } });
}

/** Semangat yang sudah dibaca tidak tampil lagi di Hari Ini. */
export function cheersSeen() {
  const { auth } = getState();
  if (state.list) set({ list: { ...state.list, mine: state.list.mine.map((m) => ({ ...m, cheers: m.cheers.map((c) => ({ ...c, seen: true })) })) } });
  if (auth) void api.buddySeen(auth.server, auth.token).catch(() => undefined);
}

/** Muat saat aplikasi dibuka, saat akun berganti, dan berkala selama terlihat. */
export function startBuddies() {
  const run = () => { if (document.visibilityState !== 'hidden') void loadBuddies(); };
  let was = getState().auth?.email;
  const off = subscribe(() => {
    const now = getState().auth?.email;
    if (now === was) return;
    was = now;
    if (now) run();
    else resetBuddies();
  });
  document.addEventListener('visibilitychange', run);
  const t = setInterval(run, FRESH_MS + 1000); // sedikit lebih lama, supaya tidak dianggap masih baru
  run();
  return () => { off(); document.removeEventListener('visibilitychange', run); clearInterval(t); };
}
