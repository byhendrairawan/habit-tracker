import { isValidKey } from './dates';
import type { Category, CheckIn, DayNote, Habit, Metric, Point, PrefsDoc, Review, ScoreItem, Task } from './types';

export const HEALTH_SOURCES = ['steps', 'distance', 'calories', 'sleep', 'mindfulness', 'exercise'] as const;

/** Panjang satu jawaban tinjauan bulanan. */
export const REVIEW_MAX = 500;
/** Banyak target lama yang disimpan per kebiasaan. */
export const PAST_MAX = 24;
/** Panjang satu tugas. */
export const TASK_MAX = 120;
/** Banyak langkah dalam satu tugas, dan panjang tiap langkah. */
export const STEPS_MAX = 20;
export const STEP_TEXT_MAX = 80;
/** Banyak langkah dalam satu kebiasaan, dan nomor langkah terbesar (bit di CheckIn.ticks). */
export const HABIT_STEPS_MAX = 12;
export const STEP_K_MAX = 29;
const TICKS_MAX = 2 ** (STEP_K_MAX + 1) - 1;
/** Batas angka yang dipantau. */
export const POINT_MAX = 1_000_000_000_000;
/** Sasaran total terbesar. */
export const AIM_MAX = 10_000_000;
/** Panjang catatan satu hari. */
export const DAY_NOTE_MAX = 1000;

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const isPast = (v: unknown) => {
  const p = v as Record<string, unknown> | null;
  return !!p && typeof p === 'object' && isStr(p.until, 10) && isValidKey(p.until) && isNum(p.target) && p.target > 0 && p.target <= 100000 &&
    (p.times === undefined || (Number.isInteger(p.times) && (p.times as number) >= 1 && (p.times as number) <= 31));
};

const isKey = (v: unknown): v is string => isStr(v, 10) && isValidKey(v);

const isAim = (v: unknown) => {
  const a = v as Record<string, unknown> | null;
  return !!a && typeof a === 'object' && isNum(a.total) && a.total > 0 && a.total <= AIM_MAX && isKey(a.from) && (a.by === undefined || (isKey(a.by) && a.by >= a.from));
};
const isRepeat = (v: unknown) => {
  const r = v as Record<string, unknown> | null;
  return !!r && typeof r === 'object' && ['day', 'weekday', 'week', 'month', 'year'].includes(r.every as string) && isKey(r.from);
};
const isStep = (v: unknown) => {
  const s = v as Record<string, unknown> | null;
  return !!s && typeof s === 'object' && isStr(s.text, STEP_TEXT_MAX) && s.text.trim().length > 0 && typeof s.done === 'boolean';
};

const isHabitSteps = (v: unknown) =>
  Array.isArray(v) && v.length >= 1 && v.length <= HABIT_STEPS_MAX && new Set(v.map((s) => s?.k)).size === v.length &&
  v.every((s) => !!s && typeof s === 'object' && Number.isInteger(s.k) && s.k >= 0 && s.k <= STEP_K_MAX && isStr(s.text, STEP_TEXT_MAX) && s.text.trim().length > 0);
const isTicks = (v: unknown) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= TICKS_MAX;
export const isPhotoId = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z0-9-]{8,64}$/.test(v);

/** Validasi struktural record habit dari jaringan / impor. Mengembalikan pesan error atau null. */
export function validateHabit(h: unknown): string | null {
  if (!h || typeof h !== 'object') return 'bukan objek';
  const o = h as Record<string, unknown>;
  if (!isStr(o.id, 64) || o.id.length < 1) return 'id';
  if (!isStr(o.name, 80) || o.name.trim().length < 1) return 'name';
  if (!isStr(o.icon, 16)) return 'icon';
  if (!isStr(o.color, 16)) return 'color';
  if (!isNum(o.target) || o.target <= 0 || o.target > 100000) return 'target';
  if (!isStr(o.unit, 24)) return 'unit';
  if (!['morning', 'afternoon', 'evening', 'anytime'].includes(o.timeOfDay as string)) return 'timeOfDay';
  if (o.reminder !== null && !(isStr(o.reminder, 5) && HHMM.test(o.reminder))) return 'reminder';
  if (typeof o.archived !== 'boolean' || typeof o.deleted !== 'boolean') return 'flags';
  if (!isNum(o.sortOrder) || !isNum(o.createdAt) || !isNum(o.updatedAt)) return 'numbers';
  if (!isStr(o.startDate, 10) || !isValidKey(o.startDate)) return 'startDate';
  if (o.reminders !== undefined && !(Array.isArray(o.reminders) && o.reminders.length <= 5 && o.reminders.every((r) => isStr(r, 5) && HHMM.test(r))))
    return 'reminders';
  if (o.kind !== undefined && o.kind !== 'build' && o.kind !== 'avoid') return 'kind';
  if (o.category !== undefined && !isStr(o.category, 24)) return 'category';
  if (o.cue !== undefined && !isStr(o.cue, 60)) return 'cue';
  if (o.mini !== undefined && !isStr(o.mini, 60)) return 'mini';
  if (o.identity !== undefined && !isStr(o.identity, 60)) return 'identity';
  if (o.place !== undefined && !isStr(o.place, 60)) return 'place';
  if (o.pair !== undefined && !isStr(o.pair, 60)) return 'pair';
  if (o.past !== undefined && !(Array.isArray(o.past) && o.past.length <= PAST_MAX && o.past.every(isPast))) return 'past';
  if (o.tunedAt !== undefined && (typeof o.tunedAt !== 'string' || !isValidKey(o.tunedAt))) return 'tunedAt';
  if (o.pausedUntil !== undefined && (typeof o.pausedUntil !== 'string' || !isValidKey(o.pausedUntil))) return 'pausedUntil';
  if (o.goalDays !== undefined && !(Number.isInteger(o.goalDays) && (o.goalDays as number) >= 1 && (o.goalDays as number) <= 366)) return 'goalDays';
  if (o.step !== undefined && !(isNum(o.step) && o.step > 0 && o.step <= 100000)) return 'step';
  if (o.aim !== undefined && !isAim(o.aim)) return 'aim';
  if (o.steps !== undefined && !isHabitSteps(o.steps)) return 'steps';
  if (o.salat !== undefined && typeof o.salat !== 'boolean') return 'salat';
  if (o.endDate !== undefined && !isKey(o.endDate)) return 'endDate';
  if (o.role !== undefined && !['puasa', 'tarawih', 'khatam', 'qadha'].includes(o.role as string)) return 'role';
  if (o.timeAskedAt !== undefined && !isKey(o.timeAskedAt)) return 'timeAskedAt';
  if (o.health !== undefined && !(HEALTH_SOURCES as readonly string[]).includes(o.health as string)) return 'health';
  const f = o.frequency as Record<string, unknown> | undefined;
  if (!f || typeof f !== 'object') return 'frequency';
  if (f.kind === 'daily' || f.kind === 'weeklyTotal') return null;
  if (f.kind === 'everyN') {
    if (!Number.isInteger(f.every) || (f.every as number) < 2 || (f.every as number) > 60) return 'frequency.every';
    return null;
  }
  if (f.kind === 'perMonth') {
    if (!Number.isInteger(f.times) || (f.times as number) < 1 || (f.times as number) > 31) return 'frequency.times';
    return null;
  }
  if (f.kind === 'weekdays') {
    const d = f.days;
    if (!Array.isArray(d) || d.length < 1 || d.length > 7 || !d.every((x) => Number.isInteger(x) && x >= 0 && x <= 6))
      return 'frequency.days';
    return null;
  }
  if (f.kind === 'perWeek') {
    if (!Number.isInteger(f.times) || (f.times as number) < 1 || (f.times as number) > 7) return 'frequency.times';
    return null;
  }
  return 'frequency.kind';
}

export function validateCheckIn(c: unknown): string | null {
  if (!c || typeof c !== 'object') return 'bukan objek';
  const o = c as Record<string, unknown>;
  if (!isStr(o.habitId, 64) || o.habitId.length < 1) return 'habitId';
  if (!isStr(o.date, 10) || !isValidKey(o.date)) return 'date';
  if (o.id !== `${o.habitId}:${o.date}`) return 'id';
  if (!isNum(o.value) || (o.value < 0 && o.value !== -1) || o.value > 1_000_000) return 'value';
  if (!isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  if (o.note !== undefined && !isStr(o.note, 280)) return 'note';
  if (o.mood !== undefined && !(Number.isInteger(o.mood) && (o.mood as number) >= 1 && (o.mood as number) <= 5)) return 'mood';
  if (o.mini !== undefined && typeof o.mini !== 'boolean') return 'mini';
  if (o.ticks !== undefined && !isTicks(o.ticks)) return 'ticks';
  if (o.baseTicks !== undefined && !isTicks(o.baseTicks)) return 'baseTicks';
  if (o.photo !== undefined && !isPhotoId(o.photo)) return 'photo';
  if (o.base !== undefined && !(isNum(o.base) && o.base >= 0 && o.base <= 1_000_000)) return 'base';
  return null;
}

export function validateCategory(c: unknown): string | null {
  if (!c || typeof c !== 'object') return 'bukan objek';
  const o = c as Record<string, unknown>;
  if (!isStr(o.id, 64) || o.id.length < 1) return 'id';
  if (!isStr(o.name, 24) || o.name.trim().length < 1) return 'name';
  if (!isStr(o.icon, 16)) return 'icon';
  if (!isStr(o.color, 16)) return 'color';
  if (!isNum(o.sortOrder) || !isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

/** Preferensi tersinkron: objek datar kecil (string/angka/boolean), maks. 4 KB. */
export function validatePrefs(p: unknown): string | null {
  if (!p || typeof p !== 'object') return 'bukan objek';
  const o = p as Record<string, unknown>;
  if (o.id !== 'prefs') return 'id';
  if (!isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  const d = o.data;
  if (!d || typeof d !== 'object' || Array.isArray(d)) return 'data';
  if (JSON.stringify(d).length > 4096) return 'data.size';
  for (const v of Object.values(d)) if (!['string', 'number', 'boolean'].includes(typeof v)) return 'data.value';
  return null;
}

export function validateReview(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.id, 7) || !isValidKey(`${o.id}-01`)) return 'id';
  for (const k of ['good', 'hard', 'change']) if (!isStr(o[k], REVIEW_MAX)) return k;
  if (!isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export function validateScore(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.id, 64) || o.id.length < 1) return 'id';
  if (!isStr(o.text, 60) || o.text.trim().length < 1) return 'text';
  if (!['good', 'neutral', 'bad'].includes(o.rating as string)) return 'rating';
  if (!isNum(o.sortOrder) || !isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export function validateTask(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.id, 64) || o.id.length < 1) return 'id';
  if (!isStr(o.text, TASK_MAX) || o.text.trim().length < 1) return 'text';
  if (!isStr(o.date, 10) || !isValidKey(o.date)) return 'date';
  if (o.time !== undefined && !(isStr(o.time, 5) && HHMM.test(o.time))) return 'time';
  if (o.doneOn !== undefined && !(isStr(o.doneOn, 10) && isValidKey(o.doneOn))) return 'doneOn';
  if (o.repeat !== undefined && !isRepeat(o.repeat)) return 'repeat';
  if (o.steps !== undefined && !(Array.isArray(o.steps) && o.steps.length <= STEPS_MAX && o.steps.every(isStep))) return 'steps';
  if (!isNum(o.createdAt) || !isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export function validateDayNote(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.id, 10) || !isValidKey(o.id)) return 'id';
  if (!isStr(o.note, DAY_NOTE_MAX)) return 'note';
  if (o.mood !== undefined && !(Number.isInteger(o.mood) && (o.mood as number) >= 1 && (o.mood as number) <= 5)) return 'mood';
  if (o.photo !== undefined && !isPhotoId(o.photo)) return 'photo';
  if (!isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export function validateMetric(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.id, 53) || o.id.length < 1) return 'id';
  if (!isStr(o.name, 40) || o.name.trim().length < 1) return 'name';
  if (!isStr(o.unit, 24)) return 'unit';
  if (!isStr(o.icon, 16)) return 'icon';
  if (!isStr(o.color, 16)) return 'color';
  if (o.goal !== undefined && !(isNum(o.goal) && Math.abs(o.goal) <= POINT_MAX)) return 'goal';
  if (!isNum(o.sortOrder) || !isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export function validatePoint(r: unknown): string | null {
  if (!r || typeof r !== 'object') return 'bukan objek';
  const o = r as Record<string, unknown>;
  if (!isStr(o.metricId, 53) || o.metricId.length < 1) return 'metricId';
  if (!isKey(o.date)) return 'date';
  if (o.id !== `${o.metricId}:${o.date}`) return 'id';
  if (!isNum(o.value) || Math.abs(o.value) > POINT_MAX) return 'value';
  if (!isNum(o.updatedAt) || typeof o.deleted !== 'boolean') return 'meta';
  return null;
}

export type { Category, CheckIn, DayNote, Habit, Metric, Point, PrefsDoc, Review, ScoreItem, Task };
