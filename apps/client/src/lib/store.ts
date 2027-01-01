import { type BackupData, type Category, type CheckIn, DAY_NOTE_MAX, DEFAULT_CATEGORIES, type DayNote, type Habit, type HabitStep, type Metric, type Point, type PrefsDoc, type Rating, REVIEW_MAX, type Review, SKIP_VALUE, STEPS_MAX, STEP_TEXT_MAX, type ScoreItem, TASK_MAX, type Task, type TaskRepeat, type TaskStep, catKey, checkInId, countTicks, fitTicks, followUp, hasSteps, hasTick, isAvoid, mergeInto, pastAfter, planRestore, pointId, setDayStart, shouldReplace, targetOn, ticksOf, today, undoneFollowUps } from '@habit/core';
import { useSyncExternalStore } from 'react';
import { copyMap, noteChange } from './data';
import { type Packed, type PackedPoints, packCheckIns, packPoints, unpackCheckIns, unpackPoints } from './persist';
import { toast } from './toast';

export type Theme = 'system' | 'light' | 'dark';
/** Gaya tampilan: 'tenang' (netral, satu aksen) atau 'ceria' (blok warna, garis tinta, stiker). */
export type Look = 'tenang' | 'ceria';
export type Accent = 'evergreen' | 'terracotta' | 'ocean' | 'lavender' | 'mono';
export type SyncStatus = 'idle' | 'syncing' | 'ok' | 'error' | 'offline';
export type GroupBy = 'time' | 'category';
export type TodayView = 'day' | 'week' | 'month';
/** 'klasik' adalah nilai bawaan sebelum v1.6 dan kini tampil sama dengan 'modern'. */
export type FontStyle = 'klasik' | 'modern' | 'serif' | 'mudah';
export type TextSize = 's' | 'm' | 'l';
export type BackupFreq = 'off' | 'daily' | 'weekly';

/** Kunci aplikasi (lokal per perangkat; PIN disimpan sebagai hash PBKDF2). */
export interface LockSettings {
  hash: string;
  salt: string;
  /** Kunci lagi setelah aplikasi ditinggal sekian detik (0 = langsung). */
  after: number;
  biometric: boolean;
  /** Hash kode pemulihan PIN; tidak ada pada kunci yang dibuat sebelum v1.14.2. */
  code?: { hash: string; salt: string };
}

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
  /** Gaya tampilan. */
  look: Look;
  /** Palet warna aksen (hanya di gaya Tenang; Ceria punya palet sendiri). */
  accent: Accent;
  /** Hitam pekat untuk layar AMOLED (hanya di tema gelap). */
  amoled: boolean;
  /** Susunan layar Hari Ini. */
  groupBy: GroupBy;
  /** Hari Ini sebagai daftar satu hari atau tabel seminggu (khusus perangkat ini). */
  todayView: TodayView;
  /** Gaya huruf: Klasik (serif judul), Modern (sans), Mudah dibaca (Atkinson). */
  fontStyle: FontStyle;
  textSize: TextSize;
  /** Cadangan otomatis ke perangkat. */
  backup: BackupFreq;
  lock: LockSettings | null;
  /** Sambutan pertama sudah dilewati. */
  onboarded: boolean;
  /** Masa libur 'YYYY-MM-DD/YYYY-MM-DD' ('' = tidak ada): semua kebiasaan di rentang itu ditandai dilewati. */
  holiday: string;
  /** Kutipan dan gagasan Atomic Habits di layar Hari Ini. */
  quotes: boolean;
  /** Jam pergantian hari (0..6): sebelum jam ini, centang masih masuk hari sebelumnya. */
  dayStart: number;
  /** Tempat untuk jadwal salat: 'nama|lintang|bujur' ('' = belum dipilih). */
  city: string;
  salatMethod: string;
  /** Koreksi menit tiap waktu salat, 'subuh,dzuhur,asar,magrib,isya'. */
  salatAdjust: string;
  /** Menit sebelum waktu salat pengingat muncul (0 = tepat waktu, -1 = tanpa pengingat). */
  salatLead: number;
  /** Ramadan yang diikuti, 'awal/akhir' ('' = mode Ramadan mati). */
  ramadan: string;
  /** Menit sebelum Subuh untuk pengingat sahur (-1 = mati). */
  sahurLead: number;
  /** Pengingat waktu berbuka. */
  buka: boolean;
  /** Utang puasa dari tahun-tahun sebelumnya. */
  fastBefore: number;
  /** Tanggal Hijriah di bawah judul Hari Ini. */
  hijri: boolean;
  /** Koreksi tanggal Hijriah terhadap kalender hisab, -2..2 hari. */
  hijriAdjust: number;
  /** Tandai hari puasa sunnah (Senin, Kamis, Ayyamul Bidh, Arafah, Asyura) bersama tanggal Hijriah. */
  sunnah: boolean;
  /** Penghitung: getar lebih kuat tiap N hitungan (0 = hanya saat target tercapai). Khusus perangkat ini. */
  tallyRound: number;
}

/** Setelan yang ikut tersinkron antar perangkat; sisanya khusus perangkat ini. */
export const SYNCED_PREFS = ['name', 'theme', 'look', 'accent', 'groupBy', 'fontStyle', 'textSize', 'dailySummary', 'summaryTime', 'milestones', 'sound', 'holiday', 'quotes',
  'dayStart', 'city', 'salatMethod', 'salatAdjust', 'salatLead', 'ramadan', 'sahurLead', 'buka', 'fastBefore',
  'hijri', 'hijriAdjust', 'sunnah'] as const;
type SyncedKey = (typeof SYNCED_PREFS)[number];

export interface State {
  habits: Record<string, Habit>;
  checkins: Record<string, CheckIn>;
  categories: Record<string, Category>;
  dirtyHabits: string[];
  dirtyCheckins: string[];
  dirtyCategories: string[];
  /** Tinjauan bulanan per 'YYYY-MM'. */
  reviews: Record<string, Review>;
  dirtyReviews: string[];
  /** Kartu skor: kegiatan sehari-hari yang dinilai. */
  scores: Record<string, ScoreItem>;
  dirtyScores: string[];
  /** Tugas sekali selesai. */
  tasks: Record<string, Task>;
  dirtyTasks: string[];
  /** Catatan hari per tanggal. */
  days: Record<string, DayNote>;
  dirtyDays: string[];
  /** Angka yang dipantau naik turunnya, dan catatannya per hari. */
  metrics: Record<string, Metric>;
  dirtyMetrics: string[];
  points: Record<string, Point>;
  dirtyPoints: string[];
  /** Waktu perubahan terakhir setelan tersinkron (0 = belum pernah diubah di sini). */
  prefsUpdatedAt: number;
  prefsDirty: boolean;
  /** Nilai check-in yang terakhir diketahui server sebelum perubahan lokal (untuk gabung hitungan). */
  bases: Record<string, number>;
  /** Waktu cadangan otomatis terakhir. */
  lastBackupAt: number | null;
  cursor: number;
  auth: Auth | null;
  /** Akun yang sesinya berakhir tanpa diminta; ajakan masuk lagi tampil sampai masuk atau ditutup. */
  ended: { server: string; email: string } | null;
  settings: Settings;
  sync: { status: SyncStatus; lastSyncAt: number | null; error: string | null };
  /** Tanggal yang sedang dilihat di layar Hari Ini (tidak disimpan). */
  selectedDate: string;
}

const KEY = 'habit-tracker:v1';
const PERSISTED: (keyof State)[] = ['habits', 'checkins', 'categories', 'dirtyHabits', 'dirtyCheckins', 'dirtyCategories', 'reviews', 'dirtyReviews', 'scores', 'dirtyScores', 'tasks', 'dirtyTasks', 'days', 'dirtyDays', 'metrics', 'dirtyMetrics', 'dirtyPoints', 'prefsUpdatedAt', 'prefsDirty', 'bases', 'lastBackupAt', 'cursor', 'auth', 'ended', 'settings'];

export const DEFAULT_SERVER = (import.meta.env.VITE_DEFAULT_SERVER as string | undefined) ?? '';

function initial(): State {
  return {
    habits: {},
    checkins: {},
    categories: Object.fromEntries(DEFAULT_CATEGORIES.map((c) => [c.id, c])),
    dirtyHabits: [],
    dirtyCheckins: [],
    dirtyCategories: [],
    reviews: {},
    dirtyReviews: [],
    scores: {},
    dirtyScores: [],
    tasks: {},
    dirtyTasks: [],
    days: {},
    dirtyDays: [],
    metrics: {},
    dirtyMetrics: [],
    points: {},
    dirtyPoints: [],
    prefsUpdatedAt: 0,
    prefsDirty: false,
    bases: {},
    lastBackupAt: null,
    cursor: 0,
    auth: null,
    ended: null,
    settings: {
      name: '', theme: 'system', reminders: false, server: DEFAULT_SERVER, dailySummary: false, summaryTime: '20:00', milestones: true, updateCheck: true,
      sound: false, look: 'tenang', accent: 'evergreen', amoled: false, groupBy: 'time', todayView: 'day', fontStyle: 'modern', textSize: 'm', backup: 'daily', lock: null, onboarded: false, holiday: '', quotes: true,
      dayStart: 0, city: '', salatMethod: 'kemenag', salatAdjust: '0,0,0,0,0', salatLead: 0, ramadan: '', sahurLead: 60, buka: true, fastBefore: 0,
      hijri: false, hijriAdjust: 0, sunnah: true, tallyRound: 0,
    },
    sync: { status: 'idle', lastSyncAt: null, error: null },
    selectedDate: today(),
  };
}

function load(): State {
  const s = initial();
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
    if (raw) {
      const { ck, pt, ...saved } = JSON.parse(raw) as Partial<State> & { ck?: Packed; pt?: PackedPoints };
      if (ck) saved.checkins = { ...unpackCheckIns(ck), ...saved.checkins };
      if (pt) saved.points = unpackPoints(pt);
      // Pengguna lama (sudah punya kebiasaan) tidak perlu melihat sambutan pertama.
      const onboarded = saved.settings?.onboarded ?? Object.keys(saved.habits ?? {}).length > 0;
      return {
        ...s, ...saved,
        // Versi sebelumnya melewati jenis record ini saat menerima dari server: ambil sekali lagi dari awal.
        cursor: saved.reviews && saved.tasks && saved.metrics ? saved.cursor ?? 0 : 0,
        // Kategori bawaan yang belum pernah diubah mengikuti bahasa tampilan, bukan nama yang dulu tersimpan.
        categories: { ...saved.categories, ...Object.fromEntries(Object.values(s.categories).filter((c) => (saved.categories?.[c.id]?.updatedAt ?? 1) <= 1).map((c) => [c.id, c])) },
        settings: { ...s.settings, ...saved.settings, onboarded },
        sync: s.sync, selectedDate: s.selectedDate,
      };
    }
  } catch {
    // Data rusak: mulai baru agar aplikasi tetap terbuka, tetapi simpan salinan mentahnya
    // supaya tidak tertimpa dan masih bisa diselamatkan.
    if (raw) {
      try {
        localStorage.setItem(`${KEY}:rusak`, raw);
      } catch {
        /* tidak ada ruang untuk salinan */
      }
      toast({ title: 'Data di perangkat ini tidak terbaca', body: 'Pulihkan lewat Pengaturan, bagian Cadangan, atau masuk ke akunmu.', icon: 'alert', tone: 'red', ttl: 0 });
    }
  }
  return s;
}

let state: State = load();
setDayStart(state.settings.dayStart);
state.selectedDate = today();
let saveFailed = false;
const listeners = new Set<() => void>();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function persist() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 300);
}

/** Tulis perubahan yang tertunda ke localStorage (tidak menimpa bila tidak ada perubahan). */
export function flush() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  const out: Partial<State> = {};
  for (const k of PERSISTED) (out as Record<string, unknown>)[k] = state[k];
  const { packed, rest } = packCheckIns(state.checkins);
  out.checkins = rest;
  try {
    localStorage.setItem(KEY, `${JSON.stringify(out).slice(0, -1)},"ck":${packed},"pt":${packPoints(state.points)}}`);
    saveFailed = false;
  } catch {
    // Kuota penuh atau penyimpanan diblokir: data hanya ada di memori, jadi pengguna harus tahu.
    if (!saveFailed) toast({ title: 'Perubahan belum tersimpan', body: 'Penyimpanan perangkat penuh. Unduh cadangan di Pengaturan sebelum menutup aplikasi.', icon: 'alert', tone: 'red', ttl: 0 });
    saveFailed = true;
  }
}

export function getState(): State {
  return state;
}

export function setState(patch: Partial<State> | ((s: State) => Partial<State>), save = true) {
  const p = typeof patch === 'function' ? patch(state) : patch;
  state = { ...state, ...p };
  if (p.settings) setDayStart(p.settings.dayStart);
  if (save) persist();
  for (const l of listeners) l();
}

// Sinkron antar-tab browser: tab lain menyimpan -> muat ulang state di tab ini.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY || !e.newValue) return;
    const fresh = load();
    const mine = state;
    state = { ...fresh, sync: mine.sync, selectedDate: mine.selectedDate };
    // Ada perubahan di tab ini yang belum sempat ditulis: gabungkan, jangan dibuang.
    if (saveTimer) state = { ...state, ...mergeLocal(fresh, mine) };
    setDayStart(state.settings.dayStart);
    for (const l of listeners) l();
  });
}

/** Perubahan lokal yang belum terkirim ditimpakan ke `fresh` (yang lebih baru menang). */
function mergeLocal(fresh: State, mine: State): Partial<State> {
  const pick = <T extends { updatedAt: number }>(a: Record<string, T>, b: Record<string, T>) => {
    const out = { ...a };
    const ids: string[] = [];
    for (const id in b) if (b[id] !== a[id] && (!a[id] || b[id]!.updatedAt > a[id]!.updatedAt)) { out[id] = b[id]!; ids.push(id); }
    return { out, ids };
  };
  const h = pick(fresh.habits, mine.habits);
  const c = pick(fresh.checkins, mine.checkins);
  const k = pick(fresh.categories, mine.categories);
  const r = pick(fresh.reviews, mine.reviews);
  const sc = pick(fresh.scores, mine.scores);
  const tk = pick(fresh.tasks, mine.tasks);
  const dy = pick(fresh.days, mine.days);
  const mt = pick(fresh.metrics, mine.metrics);
  const pt = pick(fresh.points, mine.points);
  const join = (a: string[], b: string[]) => [...new Set([...a, ...b])];
  return {
    habits: h.out, checkins: c.out, categories: k.out,
    dirtyHabits: join(fresh.dirtyHabits, h.ids), dirtyCheckins: join(fresh.dirtyCheckins, c.ids), dirtyCategories: join(fresh.dirtyCategories, k.ids),
    reviews: r.out, scores: sc.out, dirtyReviews: join(fresh.dirtyReviews, r.ids), dirtyScores: join(fresh.dirtyScores, sc.ids),
    tasks: tk.out, days: dy.out, dirtyTasks: join(fresh.dirtyTasks, tk.ids), dirtyDays: join(fresh.dirtyDays, dy.ids),
    metrics: mt.out, points: pt.out, dirtyMetrics: join(fresh.dirtyMetrics, mt.ids), dirtyPoints: join(fresh.dirtyPoints, pt.ids),
    bases: { ...mine.bases, ...fresh.bases },
    ...(mine.prefsUpdatedAt > fresh.prefsUpdatedAt && { settings: mine.settings, prefsUpdatedAt: mine.prefsUpdatedAt, prefsDirty: mine.prefsDirty }),
  };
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
  setDayStart(0);
  state = initial();
  for (const l of listeners) l();
}

export const uid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/** Waktu monotonik agar dua edit cepat tetap berurutan untuk LWW. */
let lastTs = 0;
const now = () => (lastTs = Math.max(Date.now(), lastTs + 1));
/** Waktu untuk perubahan atas `prev`: selalu lebih baru dari versi yang diganti, walau jam perangkat ini tertinggal. */
export const stamp = (prev?: { updatedAt: number }) => Math.max(now(), (prev?.updatedAt ?? 0) + 1);

/** Nilai terbesar yang diterima server untuk satu check-in. */
const VALUE_MAX = 1_000_000;

const addUnique = (arr: string[], id: string) => (arr.includes(id) ? arr : [...arr, id]);

/** Ganti satu check-in, tandai untuk dikirim, dan beri tahu index bahwa hanya itu yang berubah. */
function putCheckIn(c: CheckIn) {
  setState((s) => {
    const checkins = copyMap(s.checkins);
    checkins[c.id] = c;
    noteChange(s.checkins, checkins, [c.id]);
    return { checkins, dirtyCheckins: addUnique(s.dirtyCheckins, c.id), bases: withBase(s, c.id) };
  });
}

/**
 * Bagian check-in yang bertahan saat nilainya berubah: catatan, foto, suasana hati, dan tanda versi kecil.
 * Langkah yang dicentang ikut disesuaikan dengan nilainya, kecuali disebut langsung lewat `ticks`.
 * Tanpa `mini`, tandanya ikut selama masih ada progres; mengosongkan atau melewati hari menghapusnya.
 */
function extras(h: Habit | undefined, prev: CheckIn | undefined, value: number, mini?: boolean, ticks?: number): Pick<CheckIn, 'deleted' | 'note' | 'mood' | 'mini' | 'photo' | 'ticks'> {
  const p = prev && !prev.deleted ? prev : undefined;
  const m = mini ?? (!!p?.mini && value > 0);
  const t = h && hasSteps(h) && value >= 0 ? ticks ?? fitTicks(h, ticksOf(h, p), value) : undefined;
  return {
    deleted: value === 0 && !p?.note && !p?.mood && !p?.photo && !m, ...(p?.note && { note: p.note }), ...(p?.mood && { mood: p.mood }), ...(p?.photo && { photo: p.photo }),
    ...(m && { mini: true }), ...(t !== undefined && { ticks: t }),
  };
}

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

  /** `keepUntil`: hari terakhir yang masih dinilai dengan target lama bila target diganti (bawaannya kemarin). */
  updateHabit(id: string, patch: Partial<Habit>, keepUntil?: string) {
    const cur = state.habits[id];
    if (!cur) return;
    const h: Habit = { ...cur, ...patch, ...(patch.steps && { target: patch.steps.length }), id, updatedAt: stamp(cur) };
    const steps = 'steps' in patch && JSON.stringify(patch.steps) !== JSON.stringify(cur.steps);
    if (steps || patch.target !== undefined || patch.frequency !== undefined || patch.kind !== undefined) {
      const past = pastAfter(cur, h, today(), keepUntil);
      if (past) h.past = past;
      else delete h.past;
    }
    setState((s) => ({ habits: { ...s.habits, [id]: h }, dirtyHabits: addUnique(s.dirtyHabits, id) }));
    if (steps) refitToday(cur, h);
    onChange?.();
  },

  /** Centang atau lepas satu langkah di dalam kebiasaan. */
  tickStep(habitId: string, date: string, k: number, on?: boolean) {
    const h = state.habits[habitId];
    if (!h?.steps) return;
    const cur = ticksOf(h, state.checkins[checkInId(habitId, date)]);
    const next = on ?? !hasTick(cur, k) ? cur | (2 ** k) : cur & ~(2 ** k);
    actions.setValue(habitId, date, countTicks(next), undefined, next);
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
  setValue(habitId: string, date: string, value: number, mini?: boolean, ticks?: number) {
    const id = checkInId(habitId, date);
    // Jumlah pecahan (0,1 + 0,2) tidak boleh berakhir sedikit di bawah target.
    const v = value === SKIP_VALUE ? SKIP_VALUE : Math.min(VALUE_MAX, Math.max(0, Math.round(value * 1e6) / 1e6));
    putCheckIn({ id, habitId, date, value: v, updatedAt: stamp(state.checkins[id]), ...extras(state.habits[habitId], state.checkins[id], v, mini, ticks) });
    onChange?.();
  },

  /** Selesaikan hari itu lewat versi kecil; progres yang sudah ada tetap tersimpan. */
  setMini(habitId: string, date: string) {
    actions.setValue(habitId, date, Math.max(0, actions.valueOf(habitId, date)), true);
  },

  isMini(habitId: string, date: string): boolean {
    const c = state.checkins[checkInId(habitId, date)];
    return !!c && !c.deleted && !!c.mini;
  },

  /** Simpan catatan dan/atau suasana hati untuk satu hari (tanpa mengubah progres). */
  setNote(habitId: string, date: string, note: string, mood: number | null, photo?: string | null) {
    const id = checkInId(habitId, date);
    const prev = state.checkins[id];
    const value = prev && !prev.deleted ? prev.value : 0;
    const mini = !!prev && !prev.deleted && !!prev.mini;
    const n = note.trim().slice(0, 280);
    const live = prev && !prev.deleted ? prev : undefined;
    const pic = photo === undefined ? live?.photo : photo ?? undefined;
    const c: CheckIn = {
      id, habitId, date, value, updatedAt: stamp(prev), deleted: value === 0 && !n && !mood && !mini && !pic, ...(n && { note: n }), ...(mood && { mood }), ...(mini && { mini }),
      ...(pic && { photo: pic }), ...(live?.ticks !== undefined && { ticks: live.ticks }),
    };
    putCheckIn(c);
    onChange?.();
  },

  /** Ketuk sekali: selesai penuh, ketuk lagi: batal. */
  toggle(habitId: string, date: string) {
    const h = state.habits[habitId];
    if (!h) return;
    const v = actions.valueOf(habitId, date);
    const target = targetOn(h, date);
    actions.setValue(habitId, date, v >= target ? 0 : target);
  },

  increment(habitId: string, date: string, delta: number) {
    actions.setValue(habitId, date, Math.max(0, actions.valueOf(habitId, date)) + delta);
  },

  /** Nilai mentah check-in (0 bila tidak ada; -1 bila dilewati). */
  valueOf(habitId: string, date: string): number {
    const c = state.checkins[checkInId(habitId, date)];
    return c && !c.deleted ? c.value : 0;
  },

  /** Atur banyak nilai sekaligus (libur, isi massal) dalam satu perubahan state. */
  setMany(list: { habitId: string; date: string; value: number }[]) {
    if (!list.length) return;
    setState((s) => {
      const checkins = copyMap(s.checkins);
      const dirty = new Set(s.dirtyCheckins);
      let bases = s.bases;
      for (const { habitId, date, value: raw } of list) {
        const value = Math.min(VALUE_MAX, raw);
        const id = checkInId(habitId, date);
        bases = withBase({ ...s, bases }, id);
        checkins[id] = { id, habitId, date, value, updatedAt: stamp(checkins[id]), ...extras(s.habits[habitId], checkins[id], value) };
        dirty.add(id);
      }
      noteChange(s.checkins, checkins, list.map((x) => checkInId(x.habitId, x.date)));
      return { checkins, dirtyCheckins: [...dirty], bases };
    });
    onChange?.();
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
      if (h && h.sortOrder !== base + i) changed[id] = { ...h, sortOrder: base + i, updatedAt: stamp(h) };
    });
    if (!Object.keys(changed).length) return;
    setState((s) => ({ habits: { ...s.habits, ...changed }, dirtyHabits: [...new Set([...s.dirtyHabits, ...Object.keys(changed)])] }));
    onChange?.();
  },

  setSettings(patch: Partial<Settings>) {
    const synced = (Object.keys(patch) as (keyof Settings)[]).some((k) => (SYNCED_PREFS as readonly string[]).includes(k) && patch[k] !== state.settings[k]);
    setState((s) => ({ settings: { ...s.settings, ...patch }, ...(synced && { prefsUpdatedAt: stamp({ updatedAt: s.prefsUpdatedAt }), prefsDirty: true }) }));
    if (synced) onChange?.();
  },

  /* ---------- Kategori ---------- */

  addCategory(input: Pick<Category, 'name' | 'icon' | 'color'>): Category | null {
    const name = input.name.trim().slice(0, 24);
    if (!name || liveCats().some((c) => catKey(c.name) === catKey(name))) return null;
    const c: Category = { ...input, name, id: uid(), sortOrder: Math.max(-1, ...liveCats().map((x) => x.sortOrder)) + 1, updatedAt: now(), deleted: false };
    setState((s) => ({ categories: { ...s.categories, [c.id]: c }, dirtyCategories: addUnique(s.dirtyCategories, c.id) }));
    onChange?.();
    return c;
  },

  /** Ubah kategori; ganti nama ikut memperbarui kebiasaan yang memakainya. Kategori "yatim" (teks lama) dibuat record-nya. */
  updateCategory(id: string, patch: Partial<Pick<Category, 'name' | 'icon' | 'color' | 'sortOrder'>>, orphanName?: string) {
    const cur = state.categories[id] ?? (orphanName ? { id: uid(), name: orphanName, icon: 'tag', color: '#56657a', sortOrder: Math.max(-1, ...liveCats().map((x) => x.sortOrder)) + 1, updatedAt: 0, deleted: false } : null);
    if (!cur) return false;
    const name = patch.name !== undefined ? patch.name.trim().slice(0, 24) : cur.name;
    if (!name) return false;
    if (catKey(name) !== catKey(cur.name) && liveCats().some((c) => c.id !== cur.id && catKey(c.name) === catKey(name))) return false;
    const c: Category = { ...cur, ...patch, name, updatedAt: stamp(cur) };
    const renamed = Object.values(state.habits).filter((h) => !h.deleted && h.category && catKey(h.category) === catKey(cur.name) && h.category !== name);
    const hs = Object.fromEntries(renamed.map((h) => [h.id, { ...h, category: name, updatedAt: stamp(h) }]));
    setState((s) => ({
      categories: { ...s.categories, [c.id]: c },
      dirtyCategories: addUnique(s.dirtyCategories, c.id),
      habits: { ...s.habits, ...hs },
      dirtyHabits: [...new Set([...s.dirtyHabits, ...Object.keys(hs)])],
    }));
    onChange?.();
    return true;
  },

  /** Hapus kategori; kebiasaan di dalamnya menjadi tanpa kategori. */
  deleteCategory(id: string, orphanName?: string) {
    const cur = state.categories[id];
    const name = cur?.name ?? orphanName;
    if (!name) return;
    const affected = Object.values(state.habits).filter((h) => !h.deleted && h.category && catKey(h.category) === catKey(name));
    const hs = Object.fromEntries(affected.map((h) => {
      const { category: _c, ...rest } = h;
      return [h.id, { ...rest, updatedAt: stamp(h) } as Habit];
    }));
    // Kategori bawaan bernama sama yang selama ini tersembunyi ikut dihapus, supaya tidak tiba-tiba muncul menggantikannya.
    const gone = Object.values(state.categories).filter((c) => c.id === id || (!c.deleted && c.updatedAt <= 1 && catKey(c.name) === catKey(name)));
    setState((s) => ({
      categories: { ...s.categories, ...Object.fromEntries(gone.map((c) => [c.id, { ...c, deleted: true, updatedAt: stamp(c) }])) },
      dirtyCategories: [...new Set([...s.dirtyCategories, ...gone.map((c) => c.id)])],
      habits: { ...s.habits, ...hs },
      dirtyHabits: [...new Set([...s.dirtyHabits, ...Object.keys(hs)])],
    }));
    onChange?.();
    return affected.length;
  },

  /** Batalkan penghapusan kategori: kembalikan record-nya dan pasang lagi di `habitIds` yang belum diberi kategori lain. */
  undeleteCategory(c: Category, habitIds: string[]) {
    const cur = state.categories[c.id];
    const back = cur?.deleted && !liveCats().some((x) => catKey(x.name) === catKey(c.name)) ? { ...cur, deleted: false, updatedAt: stamp(cur) } : null;
    const hs = Object.fromEntries(habitIds.map((id) => state.habits[id]).filter((h): h is Habit => !!h && !h.deleted && !h.category).map((h) => [h.id, { ...h, category: c.name, updatedAt: stamp(h) }]));
    setState((s) => ({
      ...(back && { categories: { ...s.categories, [c.id]: back }, dirtyCategories: addUnique(s.dirtyCategories, c.id) }),
      habits: { ...s.habits, ...hs },
      dirtyHabits: [...new Set([...s.dirtyHabits, ...Object.keys(hs)])],
    }));
    onChange?.();
  },

  reorderCategories(ids: string[]) {
    const changed: Record<string, Category> = {};
    ids.forEach((id, i) => {
      const c = state.categories[id];
      if (c && c.sortOrder !== i) changed[id] = { ...c, sortOrder: i, updatedAt: stamp(c) };
    });
    if (!Object.keys(changed).length) return;
    setState((s) => ({ categories: { ...s.categories, ...changed }, dirtyCategories: [...new Set([...s.dirtyCategories, ...Object.keys(changed)])] }));
    onChange?.();
  },

  /* ---------- Tinjauan bulanan dan kartu skor ---------- */

  /** Simpan tinjauan satu bulan ('YYYY-MM'); ketiganya kosong berarti dihapus. */
  saveReview(month: string, a: Pick<Review, 'good' | 'hard' | 'change'>) {
    const cut = (x: string) => x.trim().slice(0, REVIEW_MAX);
    const r: Review = { id: month, good: cut(a.good), hard: cut(a.hard), change: cut(a.change), updatedAt: stamp(state.reviews[month]), deleted: false };
    r.deleted = !r.good && !r.hard && !r.change;
    if (r.deleted && !state.reviews[month]) return;
    setState((s) => ({ reviews: { ...s.reviews, [month]: r }, dirtyReviews: addUnique(s.dirtyReviews, month) }));
    onChange?.();
  },

  addScore(text: string, rating: Rating): ScoreItem | null {
    const t = text.trim().slice(0, 60);
    if (!t) return null;
    const r: ScoreItem = { id: uid(), text: t, rating, sortOrder: Math.max(-1, ...Object.values(state.scores).map((x) => x.sortOrder)) + 1, updatedAt: now(), deleted: false };
    putScores([r]);
    return r;
  },

  updateScore(id: string, patch: Partial<Pick<ScoreItem, 'text' | 'rating' | 'deleted'>>) {
    const cur = state.scores[id];
    if (!cur) return;
    const text = patch.text === undefined ? cur.text : patch.text.trim().slice(0, 60) || cur.text;
    putScores([{ ...cur, ...patch, text, updatedAt: stamp(cur) }]);
  },

  /* ---------- Tugas dan catatan hari ---------- */

  addTask(text: string, date: string, time?: string, more?: Pick<Task, 'repeat' | 'steps'>): Task | null {
    const t = text.trim().slice(0, TASK_MAX);
    if (!t) return null;
    const n = now();
    const steps = cleanSteps(more?.steps);
    const r: Task = { id: uid(), text: t, date, ...(time && { time }), ...(more?.repeat && { repeat: more.repeat }), ...(steps && { steps }), createdAt: n, updatedAt: n, deleted: false };
    putTasks([r]);
    return r;
  },

  /**
   * `time`, `doneOn`, `repeat`, atau `steps` bernilai null berarti dikosongkan. Menyelesaikan tugas berulang sekaligus
   * membuat giliran berikutnya; membatalkannya menarik giliran itu lagi. Mengembalikan giliran baru, bila ada.
   */
  updateTask(id: string, patch: { text?: string; date?: string; time?: string | null; doneOn?: string | null; repeat?: TaskRepeat | null; steps?: TaskStep[] | null; deleted?: boolean }): Task | null {
    const cur = state.tasks[id];
    if (!cur) return null;
    const pick = <K extends 'time' | 'doneOn' | 'repeat' | 'steps'>(k: K) => (patch[k] === undefined ? cur[k] : patch[k] || undefined);
    const time = pick('time');
    const doneOn = pick('doneOn');
    const repeat = pick('repeat');
    const steps = cleanSteps(pick('steps'));
    const r: Task = {
      id, text: patch.text?.trim().slice(0, TASK_MAX) || cur.text, date: patch.date ?? cur.date, ...(time && { time }), ...(doneOn && { doneOn }),
      ...(repeat && { repeat }), ...(steps && { steps }), createdAt: cur.createdAt, updatedAt: stamp(cur), deleted: patch.deleted ?? cur.deleted,
    };
    const all = Object.values(state.tasks);
    if (!r.deleted && r.doneOn && !cur.doneOn) {
      const f = followUp(all, r);
      const next = f && { ...f, createdAt: now(), updatedAt: stamp(state.tasks[f.id]) };
      putTasks(next ? [r, next] : [r]);
      return next;
    }
    const back = cur.doneOn && !r.doneOn ? undoneFollowUps(all, r) : [];
    putTasks([r, ...back.map((x) => ({ ...x, deleted: true, updatedAt: stamp(x) }))]);
    return null;
  },

  /** Catatan dan suasana hati satu hari; bagian yang tidak disebut tetap. Keduanya kosong berarti dihapus. */
  saveDay(date: string, patch: { note?: string; mood?: number | null; photo?: string | null }) {
    const saved = state.days[date];
    const cur = saved && !saved.deleted ? saved : undefined;
    const note = (patch.note ?? cur?.note ?? '').trim().slice(0, DAY_NOTE_MAX);
    const mood = patch.mood === undefined ? cur?.mood : patch.mood ?? undefined;
    const photo = patch.photo === undefined ? cur?.photo : patch.photo ?? undefined;
    const r: DayNote = { id: date, note, ...(mood && { mood }), ...(photo && { photo }), updatedAt: stamp(saved), deleted: !note && !mood && !photo };
    if (r.deleted && !saved) return;
    setState((s) => ({ days: { ...s.days, [date]: r }, dirtyDays: addUnique(s.dirtyDays, date) }));
    onChange?.();
  },

  /* ---------- Angka yang dipantau ---------- */

  addMetric(input: Pick<Metric, 'name' | 'unit' | 'icon' | 'color' | 'goal'>): Metric {
    const m: Metric = { ...cleanMetric(input), id: uid(), sortOrder: Math.max(-1, ...Object.values(state.metrics).map((x) => x.sortOrder)) + 1, updatedAt: now(), deleted: false };
    putMetric(m);
    return m;
  },

  updateMetric(id: string, patch: Partial<Pick<Metric, 'name' | 'unit' | 'icon' | 'color' | 'goal' | 'deleted' | 'sortOrder'>>) {
    const cur = state.metrics[id];
    if (cur) putMetric({ ...cur, ...patch, ...cleanMetric({ ...cur, ...patch }), updatedAt: stamp(cur) });
  },

  /** Catat angka satu hari; null menghapusnya. */
  setPoint(metricId: string, date: string, value: number | null) {
    const id = pointId(metricId, date);
    const cur = state.points[id];
    if (value === null && (!cur || cur.deleted)) return;
    const p: Point = { id, metricId, date, value: value ?? cur!.value, updatedAt: stamp(cur), deleted: value === null };
    setState((s) => ({ points: { ...s.points, [id]: p }, dirtyPoints: addUnique(s.dirtyPoints, id) }));
    onChange?.();
  },

  /* ---------- Sinkron / cadangan ---------- */

  /** Terapkan setelan tersinkron dari perangkat lain bila lebih baru. */
  applyRemotePrefs(p: PrefsDoc) {
    const mine = actions.prefsDoc().data;
    if (SYNCED_PREFS.every((k) => p.data[k] === mine[k])) {
      // Isi yang sama dengan waktu lebih awal: jam perangkat ini terlalu maju dan dipotong server. Ikuti waktu server.
      if (p.updatedAt !== state.prefsUpdatedAt) setState({ prefsUpdatedAt: p.updatedAt });
      return;
    }
    if (p.updatedAt < state.prefsUpdatedAt) return;
    const def = initial().settings;
    const patch: Partial<Settings> = {};
    for (const k of SYNCED_PREFS) {
      const v = p.data[k];
      if (v !== undefined && typeof v === typeof def[k]) (patch as Record<string, unknown>)[k] = v;
    }
    setState((s) => ({ settings: { ...s.settings, ...patch }, prefsUpdatedAt: p.updatedAt, prefsDirty: false }));
  },

  /** Dokumen setelan tersinkron untuk dikirim. */
  prefsDoc(): PrefsDoc {
    const data = Object.fromEntries(SYNCED_PREFS.map((k) => [k, state.settings[k as SyncedKey]]));
    return { id: 'prefs', data, updatedAt: state.prefsUpdatedAt, deleted: false };
  },

  /** Impor cadangan JSON: digabung dengan LWW lalu ditandai dirty agar ikut terunggah. */
  importData(data: Partial<BackupData>) {
    const hs = { ...state.habits };
    const cs = { ...state.checkins };
    const ks = { ...state.categories };
    const ch = mergeInto(hs, data.habits ?? []);
    const cc = mergeInto(cs, data.checkins ?? []);
    const ck = mergeInto(ks, data.categories ?? []);
    const rs = { ...state.reviews };
    const ss = { ...state.scores };
    const cr = mergeInto(rs, data.reviews ?? []);
    const csc = mergeInto(ss, data.scores ?? []);
    const ts = { ...state.tasks };
    const ds = { ...state.days };
    const ct = mergeInto(ts, data.tasks ?? []);
    const cd = mergeInto(ds, data.days ?? []);
    const ms = { ...state.metrics };
    const ps = { ...state.points };
    const cm = mergeInto(ms, data.metrics ?? []);
    const cp = mergeInto(ps, data.points ?? []);
    setState((s) => ({
      habits: hs,
      checkins: cs,
      categories: ks,
      dirtyHabits: [...new Set([...s.dirtyHabits, ...ch])],
      dirtyCheckins: [...new Set([...s.dirtyCheckins, ...cc])],
      dirtyCategories: [...new Set([...s.dirtyCategories, ...ck])],
      reviews: rs,
      scores: ss,
      dirtyReviews: [...new Set([...s.dirtyReviews, ...cr])],
      dirtyScores: [...new Set([...s.dirtyScores, ...csc])],
      tasks: ts,
      days: ds,
      dirtyTasks: [...new Set([...s.dirtyTasks, ...ct])],
      dirtyDays: [...new Set([...s.dirtyDays, ...cd])],
      metrics: ms,
      points: ps,
      dirtyMetrics: [...new Set([...s.dirtyMetrics, ...cm])],
      dirtyPoints: [...new Set([...s.dirtyPoints, ...cp])],
      bases: dropKeys(s.bases, cc),
    }));
    onChange?.();
    return { habits: ch.length, checkins: cc.length };
  },

  /** Kembalikan semua data ke isi cadangan / titik pemulihan (yang tidak ada di sana dihapus). */
  restore(data: BackupData) {
    const t = now();
    const hs = planRestore(state.habits, data.habits, t);
    const cs = planRestore(state.checkins, data.checkins, t);
    const ks = data.categories?.length ? planRestore(state.categories, data.categories, t) : [];
    // Cadangan dari versi lama tidak memuat jenis-jenis ini: biarkan yang ada, jangan dihapus.
    const rs = data.reviews ? planRestore(state.reviews, data.reviews, t) : [];
    const ss = data.scores ? planRestore(state.scores, data.scores, t) : [];
    const ts = data.tasks ? planRestore(state.tasks, data.tasks, t) : [];
    const ds = data.days ? planRestore(state.days, data.days, t) : [];
    const ms = data.metrics ? planRestore(state.metrics, data.metrics, t) : [];
    const ps = data.points ? planRestore(state.points, data.points, t) : [];
    setState((s) => ({
      habits: { ...s.habits, ...Object.fromEntries(hs.map((h) => [h.id, h])) },
      checkins: { ...s.checkins, ...Object.fromEntries(cs.map((c) => [c.id, c])) },
      categories: { ...s.categories, ...Object.fromEntries(ks.map((c) => [c.id, c])) },
      dirtyHabits: [...new Set([...s.dirtyHabits, ...hs.map((h) => h.id)])],
      dirtyCheckins: [...new Set([...s.dirtyCheckins, ...cs.map((c) => c.id)])],
      dirtyCategories: [...new Set([...s.dirtyCategories, ...ks.map((c) => c.id)])],
      reviews: { ...s.reviews, ...Object.fromEntries(rs.map((r) => [r.id, r])) },
      scores: { ...s.scores, ...Object.fromEntries(ss.map((r) => [r.id, r])) },
      dirtyReviews: [...new Set([...s.dirtyReviews, ...rs.map((r) => r.id)])],
      dirtyScores: [...new Set([...s.dirtyScores, ...ss.map((r) => r.id)])],
      tasks: { ...s.tasks, ...Object.fromEntries(ts.map((r) => [r.id, r])) },
      days: { ...s.days, ...Object.fromEntries(ds.map((r) => [r.id, r])) },
      dirtyTasks: [...new Set([...s.dirtyTasks, ...ts.map((r) => r.id)])],
      dirtyDays: [...new Set([...s.dirtyDays, ...ds.map((r) => r.id)])],
      metrics: { ...s.metrics, ...Object.fromEntries(ms.map((r) => [r.id, r])) },
      points: { ...s.points, ...Object.fromEntries(ps.map((r) => [r.id, r])) },
      dirtyMetrics: [...new Set([...s.dirtyMetrics, ...ms.map((r) => r.id)])],
      dirtyPoints: [...new Set([...s.dirtyPoints, ...ps.map((r) => r.id)])],
      bases: dropKeys(s.bases, cs.map((c) => c.id)),
    }));
    onChange?.();
    return { habits: hs.length, checkins: cs.length };
  },

  /** Hapus semua data lokal (dipakai saat keluar akun bila pengguna memilih). */
  clearLocal() {
    setState({
      habits: {}, checkins: {}, categories: initial().categories, dirtyHabits: [], dirtyCheckins: [], dirtyCategories: [], bases: {},
      reviews: {}, dirtyReviews: [], scores: {}, dirtyScores: [], tasks: {}, dirtyTasks: [], days: {}, dirtyDays: [], metrics: {}, dirtyMetrics: [], points: {}, dirtyPoints: [],
      prefsDirty: false, prefsUpdatedAt: 0, cursor: 0,
      // Libur dan Ramadan melekat pada kebiasaan yang baru saja dihapus.
      settings: { ...state.settings, holiday: '', ramadan: '', fastBefore: 0 },
    });
  },
};

function putScores(list: ScoreItem[]) {
  setState((s) => ({
    scores: { ...s.scores, ...Object.fromEntries(list.map((r) => [r.id, r])) },
    dirtyScores: [...new Set([...s.dirtyScores, ...list.map((r) => r.id)])],
  }));
  onChange?.();
}

const cleanMetric = (m: Pick<Metric, 'name' | 'unit' | 'icon' | 'color' | 'goal'>) => ({
  name: m.name.trim().slice(0, 40), unit: m.unit.trim().slice(0, 24), icon: m.icon, color: m.color, goal: m.goal,
});

function putMetric(m: Metric) {
  const r = { ...m };
  if (r.goal === undefined) delete r.goal;
  setState((s) => ({ metrics: { ...s.metrics, [r.id]: r }, dirtyMetrics: addUnique(s.dirtyMetrics, r.id) }));
  onChange?.();
}

/** Setelah daftar langkah diganti: centang hari ini untuk langkah yang sudah tidak ada tidak lagi dihitung. */
function refitToday(before: Habit, after: Habit) {
  const id = checkInId(after.id, today());
  setState((s) => ({ bases: dropKeys(s.bases, Object.keys(s.bases).filter((k) => k.startsWith(`${after.id}:`))) }));
  const c = state.checkins[id];
  if (!c || c.deleted || c.value <= 0 || !hasSteps(after)) return;
  const kept = (after.steps as HabitStep[]).reduce((t, x) => (hasTick(ticksOf(hasSteps(before) ? before : after, c), x.k) ? t | (2 ** x.k) : t), 0);
  if (countTicks(kept) !== c.value || c.ticks !== kept) actions.setValue(after.id, c.date, countTicks(kept), undefined, kept);
}

function putTasks(list: Task[]) {
  setState((s) => ({
    tasks: { ...s.tasks, ...Object.fromEntries(list.map((r) => [r.id, r])) },
    dirtyTasks: [...new Set([...s.dirtyTasks, ...list.map((r) => r.id)])],
  }));
  onChange?.();
}

/** Buang langkah kosong; tanpa langkah tersisa berarti tidak punya langkah. */
function cleanSteps(steps: TaskStep[] | null | undefined): TaskStep[] | undefined {
  const out = (steps ?? []).map((s) => ({ text: s.text.trim().slice(0, STEP_TEXT_MAX), done: s.done })).filter((s) => s.text).slice(0, STEPS_MAX);
  return out.length ? out : undefined;
}

const liveCats = () => Object.values(state.categories).filter((c) => !c.deleted);

const dropKeys = (o: Record<string, number>, ids: string[]) => {
  if (!ids.some((id) => id in o)) return o;
  const n = { ...o };
  for (const id of ids) delete n[id];
  return n;
};

/**
 * Catat nilai dasar (yang terakhir diketahui server) saat check-in pertama kali diubah sejak sinkron terakhir.
 * Hanya untuk kebiasaan berhitung (target > 1, hindari, total mingguan): di sana dua perangkat bisa menambah bersamaan.
 */
function withBase(s: State, id: string): Record<string, number> {
  if (s.dirtyCheckins.includes(id) || !s.auth) return s.bases;
  const prev = s.checkins[id];
  const v = prev && !prev.deleted ? prev.value : 0;
  if (v < 0) return s.bases;
  // Kebiasaan berlangkah menyimpan langkah yang dicentang, bukan jumlahnya.
  const h = s.habits[prev?.habitId ?? id.slice(0, id.lastIndexOf(':'))];
  return { ...s.bases, [id]: h && hasSteps(h) ? ticksOf(h, prev) : v };
}

/** Kebiasaan yang progresnya digabung (dijumlah) saat bentrok antar perangkat. */
export function isCounter(h: Habit | undefined) {
  return !!h && !hasSteps(h) && (h.target > 1 || isAvoid(h) || h.frequency.kind === 'weeklyTotal');
}

export { shouldReplace };
