import type { DateKey, Task } from './types';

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
