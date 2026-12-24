import { addDays, diffDays, fromKey, monthEnd, weekday } from './dates';
import type { DateKey, Task, TaskRepeat } from './types';

/** Tugas yang belum selesai dan tanggalnya sudah lewat ikut terbawa ke hari ini. */
export const isOverdue = (t: Task, todayKey: DateKey) => !t.doneOn && t.date < todayKey;

/** Urutan tetap (tidak berubah saat dicentang): yang berjam lebih dulu, lalu yang paling lama menunggu. */
const byTime = (a: Task, b: Task) =>
  (a.time ?? '99').localeCompare(b.time ?? '99') || a.date.localeCompare(b.date) || a.createdAt - b.createdAt || a.id.localeCompare(b.id);

/**
 * Tugas yang tampil pada satu tanggal.
 * - Hari ini: semua yang belum selesai sampai hari ini, dan yang diselesaikan hari ini.
 * - Hari lalu: yang diselesaikan hari itu, dan yang dijadwalkan hari itu tetapi belum selesai.
 * - Hari mendatang: yang dijadwalkan hari itu.
 */
export function tasksOn(tasks: Task[], date: DateKey, todayKey: DateKey): Task[] {
  return tasks
    .filter((t) => {
      if (t.deleted) return false;
      if (date > todayKey) return t.date === date;
      if (t.doneOn) return t.doneOn === date;
      return date === todayKey ? t.date <= todayKey : t.date === date;
    })
    .sort(byTime);
}

/** Yang belum selesai sampai tanggal ini, termasuk yang terbawa. */
export const openTasks = (tasks: Task[], todayKey: DateKey) => tasks.filter((t) => !t.deleted && !t.doneOn && t.date <= todayKey);

/** `n` bulan setelah `from`, pada tanggal yang sama atau hari terakhir bulan itu. */
function addMonths(from: DateKey, n: number): DateKey {
  const d = fromKey(from);
  const m = d.getMonth() + n;
  const month = `${d.getFullYear() + Math.floor(m / 12)}-${String((((m % 12) + 12) % 12) + 1).padStart(2, '0')}`;
  const last = monthEnd(`${month}-01`);
  const same = `${month}-${from.slice(8)}`;
  return same < last ? same : last;
}

/** Giliran pertama setelah `after`. */
export function nextRepeat(r: TaskRepeat, after: DateKey): DateKey {
  if (after < r.from) return r.every === 'weekday' && [0, 6].includes(weekday(r.from)) ? nextRepeat(r, r.from) : r.from;
  if (r.every === 'day') return addDays(after, 1);
  if (r.every === 'weekday') {
    let k = addDays(after, 1);
    while ([0, 6].includes(weekday(k))) k = addDays(k, 1);
    return k;
  }
  if (r.every === 'week') return addDays(r.from, (Math.floor(diffDays(after, r.from) / 7) + 1) * 7);
  const step = r.every === 'month' ? 1 : 12;
  const a = fromKey(after);
  const f = fromKey(r.from);
  const months = (a.getFullYear() - f.getFullYear()) * 12 + a.getMonth() - f.getMonth();
  let n = Math.floor(months / step) * step;
  while (addMonths(r.from, n) <= after) n += step;
  return addMonths(r.from, n);
}

const rootOf = (id: string) => id.split('~')[0]!;
const siblings = (tasks: Task[], t: Task) => tasks.filter((x) => x.id !== t.id && !x.deleted && rootOf(x.id) === rootOf(t.id));

/**
 * Giliran berikutnya dari tugas berulang yang baru diselesaikan. Id-nya mengikuti tanggal, supaya dua perangkat
 * yang mencentang tugas yang sama tidak membuat dua giliran. Null bila tidak berulang atau gilirannya sudah ada.
 */
export function followUp(tasks: Task[], t: Task): Omit<Task, 'createdAt' | 'updatedAt'> | null {
  if (!t.repeat || !t.doneOn) return null;
  const same = siblings(tasks, t);
  if (same.some((x) => !x.doneOn)) return null;
  // Giliran yang dikerjakan lebih awal atau terlambat tidak diulang.
  let after = [t.date, t.doneOn, ...same.map((x) => x.date)].sort().pop()!;
  let date = nextRepeat(t.repeat, after);
  let id = `${rootOf(t.id)}~${date}`;
  if (id === t.id) {
    after = date;
    date = nextRepeat(t.repeat, after);
    id = `${rootOf(t.id)}~${date}`;
  }
  return {
    id, date, text: t.text, repeat: t.repeat, deleted: false, ...(t.time && { time: t.time }),
    ...(t.steps && { steps: t.steps.map((s) => ({ ...s, done: false })) }),
  };
}

/** Giliran yang harus ditarik bila penyelesaian `t` dibatalkan, supaya hanya satu giliran yang terbuka. */
export const undoneFollowUps = (tasks: Task[], t: Task) => (t.repeat ? siblings(tasks, t).filter((x) => !x.doneOn && x.date > t.date) : []);

/** Tugas berulang yang gilirannya akan jatuh pada tanggal mendatang ini, selain yang memang dijadwalkan di sana. */
export function upcomingRepeats(tasks: Task[], date: DateKey, todayKey: DateKey): Task[] {
  if (date <= todayKey) return [];
  return tasks.filter((t) => !t.deleted && !t.doneOn && t.repeat && t.date < date && nextRepeat(t.repeat, addDays(date, -1)) === date).sort(byTime);
}
