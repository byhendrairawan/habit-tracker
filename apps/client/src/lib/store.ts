import { type CheckIn, type Habit, SKIP_VALUE, checkInId, mergeInto, shouldReplace, today } from '@habit/core';
import { useSyncExternalStore } from 'react';

export type Theme = 'system' | 'light' | 'dark';
export type Accent = 'evergreen' | 'terracotta' | 'ocean' | 'lavender' | 'mono';
export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error' | 'offline';

export interface Auth {
  token: string;
  email: string;
  server: string;
}

export interface Settings {
  name: string;
  theme: Theme;
  /** Pengingat per kebiasaan pada jam yang diatur di kebiasaan. */
  reminders: boolean;
  server: string;
  /** Ringkasan harian: sisa kebiasaan hari ini pada jam tertentu. */
  dailySummary: boolean;
  summaryTime: string;
  /** Rayakan capaian streak dan hari sempurna. */
  milestones: boolean;
  /** Periksa versi baru otomatis. */
  updateCheck: boolean;
  /** Bunyi "tik" lembut saat mencentang. */
  sound: boolean;
  /** Palet warna aksen. */
  accent: Accent;
  /** Hitam pekat untuk layar AMOLED (hanya di tema gelap). */
  amoled: boolean;
}

export interface State {
  habits: Record<string, Habit>;
  checkins: Record<string, CheckIn>;
  dirtyHabits: string[];
  dirtyCheckins: string[];
  cursor: number;
  auth: Auth | null;
  settings: Settings;
  sync: { status: SyncStatus; lastSyncAt: number | null; error: string | null };
  /** Tanggal yang sedang dilihat di layar Hari Ini (tidak disimpan). */
  selectedDate: string;
}

const KEY = 'habit-tracker:v1';
const PERSISTED: (keyof State)[] = ['habits', 'checkins', 'dirtyHabits', 'dirtyCheckins', 'cursor', 'auth', 'settings'];

export const DEFAULT_SERVER = (import.meta.env.VITE_DEFAULT_SERVER as string | undefined) ?? '';

function initial(): State {
  return {
    habits: {},
    checkins: {},
    dirtyHabits: [],
    dirtyCheckins: [],
    cursor: 0,
    auth: null,
    settings: { name: '', theme: 'system', reminders: false, server: DEFAULT_SERVER, dailySummary: false, summaryTime: '20:00', milestones: true, updateCheck: true, sound: false, accent: 'evergreen', amoled: false },
    sync: { status: 'idle', lastSyncAt: null, error: null },
    selectedDate: today(),
  };
}

function load(): State {
  const s = initial();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<State>;
      return { ...s, ...saved, settings: { ...s.settings, ...saved.settings }, sync: s.sync, selectedDate: s.selectedDate };
    }
  } catch {
    /* data rusak: mulai baru, jangan crash */
  }
  return s;
}

let state: State = load();
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 150);
}

/** Tulis perubahan yang tertunda ke localStorage (tidak menimpa bila tidak ada perubahan). */
export function flush() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const out: Partial<State> = {};
  for (const k of PERSISTED) (out as Record<string, unknown>)[k] = state[k];
  try {
    localStorage.setItem(KEY, JSON.stringify(out));
  } catch {
    /* kuota penuh: abaikan, data tetap di memori */
  }
}

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>), save = true) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  if (save) persist();
  for (const l of listeners) l();
}

// Sinkron antar-tab browser: tab lain menyimpan -> muat ulang state di tab ini.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const fresh = load();
    state = { ...fresh, sync: state.sync, selectedDate: state.selectedDate };
    for (const l of listeners) l();
  });
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}

/** Untuk pengujian: reset ke keadaan awal. */
export function resetStore() {
  state = initial();
  for (const l of listeners) l();
}

const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Waktu monotonik agar dua edit cepat tetap berurutan untuk LWW. */
let lastTs = 0;
const now = () => (lastTs = Math.max(Date.now(), lastTs + 1));

const addUnique = (arr: string[], id: string) => (arr.includes(id) ? arr : [...arr, id]);

let onChange: (() => void) | null = null;
/** Dipanggil setelah setiap perubahan lokal (dipakai engine sinkronisasi). */
export function setChangeHandler(fn: (() => void) | null) {
  onChange = fn;
}

export type HabitInput = Omit<Habit, 'id' | 'createdAt' | 'updatedAt' | 'deleted' | 'sortOrder' | 'archived'> &
  Partial<Pick<Habit, 'archived'>>;

export const actions = {
  addHabit(input: HabitInput): Habit {
    const t = now();
    const maxOrder = Math.max(-1, ...Object.values(state.habits).map((h) => h.sortOrder));
    const h: Habit = { archived: false, ...input, name: input.name.trim(), id: uid(), createdAt: t, updatedAt: t, deleted: false, sortOrder: maxOrder + 1 };
    setState((s) => ({ habits: { ...s.habits, [h.id]: h }, dirtyHabits: addUnique(s.dirtyHabits, h.id) }));
    onChange?.();
    return h;
  },

  updateHabit(id: string, patch: Partial<Habit>) {
    const cur = state.habits[id];
    if (!cur) return;
    const h: Habit = { ...cur, ...patch, id, updatedAt: now() };
    setState((s) => ({ habits: { ...s.habits, [id]: h }, dirtyHabits: addUnique(s.dirtyHabits, id) }));
    onChange?.();
  },

  deleteHabit(id: string) {
    actions.updateHabit(id, { deleted: true });
  },

  /** Tukar urutan dengan tetangga (dir = -1 naik, +1 turun). */
  moveHabit(id: string, dir: -1 | 1) {
    const list = Object.values(state.habits)
      .filter((h) => !h.deleted)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const i = list.findIndex((h) => h.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= list.length) return;
    const a = list[i]!;
    const b = list[j]!;
    const ao = a.sortOrder === b.sortOrder ? a.sortOrder + dir : b.sortOrder;
    actions.updateHabit(a.id, { sortOrder: ao });
    actions.updateHabit(b.id, { sortOrder: a.sortOrder });
  },

  /** Atur nilai progres (0 = hapus). SKIP_VALUE (-1) hanya lewat actions.skip. */
  setValue(habitId: string, date: string, value: number) {
    const id = checkInId(habitId, date);
    const v = value === SKIP_VALUE ? SKIP_VALUE : Math.max(0, value);
    const prev = state.checkins[id];
    const keep = prev && !prev.deleted ? { ...(prev.note && { note: prev.note }), ...(prev.mood && { mood: prev.mood }) } : {};
    const c: CheckIn = { id, habitId, date, value: v, updatedAt: now(), deleted: v === 0 && !keep.note && !keep.mood, ...keep };
    setState((s) => ({ checkins: { ...s.checkins, [id]: c }, dirtyCheckins: addUnique(s.dirtyCheckins, id) }));
    onChange?.();
  },

  /** Simpan catatan dan/atau suasana hati untuk satu hari (tanpa mengubah progres). */
  setNote(habitId: string, date: string, note: string, mood: number | null) {
    const id = checkInId(habitId, date);
    const prev = state.checkins[id];
    const value = prev && !prev.deleted ? prev.value : 0;
    const n = note.trim().slice(0, 280);
    const c: CheckIn = { id, habitId, date, value, updatedAt: now(), deleted: value === 0 && !n && !mood, ...(n && { note: n }), ...(mood && { mood }) };
    setState((s) => ({ checkins: { ...s.checkins, [id]: c }, dirtyCheckins: addUnique(s.dirtyCheckins, id) }));
    onChange?.();
  },

  /** Ketuk sekali: selesai penuh, ketuk lagi: batal. */
  toggle(habitId: string, date: string) {
    const h = state.habits[habitId];
    if (!h) return;
    const v = actions.valueOf(habitId, date);
    actions.setValue(habitId, date, v >= h.target ? 0 : h.target);
  },

  increment(habitId: string, date: string, delta: number) {
    actions.setValue(habitId, date, Math.max(0, actions.valueOf(habitId, date)) + delta);
  },

  /** Nilai mentah check-in (0 bila tidak ada; -1 bila dilewati). */
  valueOf(habitId: string, date: string): number {
    const c = state.checkins[checkInId(habitId, date)];
    return c && !c.deleted ? c.value : 0;
  },

  /** Tandai/lepas "dilewati" untuk satu hari. */
  skip(habitId: string, date: string, on: boolean) {
    actions.setValue(habitId, date, on ? SKIP_VALUE : 0);
  },

  /** Terapkan urutan baru (id kebiasaan dari atas ke bawah); hanya yang berubah ditandai dirty. */
  reorder(ids: string[]) {
    const changed: Record<string, Habit> = {};
    const base = Math.min(...ids.map((id) => state.habits[id]?.sortOrder ?? 0));
    ids.forEach((id, i) => {
      const h = state.habits[id];
      if (h && h.sortOrder !== base + i) changed[id] = { ...h, sortOrder: base + i, updatedAt: now() };
    });
    if (!Object.keys(changed).length) return;
    setState((s) => ({ habits: { ...s.habits, ...changed }, dirtyHabits: [...new Set([...s.dirtyHabits, ...Object.keys(changed)])] }));
    onChange?.();
  },

  setSettings(patch: Partial<Settings>) {
    setState((s) => ({ settings: { ...s.settings, ...patch } }));
  },

  /** Gabungkan data remote (LWW). Record lokal yang masih dirty dan lebih baru tetap menang. */
  applyRemote(habits: Habit[], checkins: CheckIn[]) {
    setState((s) => {
      const hs = { ...s.habits };
      const cs = { ...s.checkins };
      mergeInto(hs, habits);
      mergeInto(cs, checkins);
      return { habits: hs, checkins: cs };
    });
  },

  /** Impor cadangan JSON: digabung dengan LWW lalu ditandai dirty agar ikut terunggah. */
  importData(data: { habits?: Habit[]; checkins?: CheckIn[] }) {
    const hs = { ...state.habits };
    const cs = { ...state.checkins };
    const ch = mergeInto(hs, data.habits ?? []);
    const cc = mergeInto(cs, data.checkins ?? []);
    setState((s) => ({
      habits: hs,
      checkins: cs,
      dirtyHabits: [...new Set([...s.dirtyHabits, ...ch])],
      dirtyCheckins: [...new Set([...s.dirtyCheckins, ...cc])],
    }));
    onChange?.();
    return { habits: ch.length, checkins: cc.length };
  },

  /** Hapus semua data lokal (dipakai saat keluar akun bila pengguna memilih). */
  clearLocal() {
    setState({ habits: {}, checkins: {}, dirtyHabits: [], dirtyCheckins: [], cursor: 0 });
  },
};

export { shouldReplace };
