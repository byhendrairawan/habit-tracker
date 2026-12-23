import { type Habit, dayItems, isAvoid, isScheduled, SKIP_VALUE, addDays, today } from '@habit/core';
import { indexOf } from './data';
import { shortDate } from './format';
import { celebrate, haptic } from './platform';
import { actions, getState } from './store';
import { toast } from './toast';

/** Ubah nilai lalu tampilkan toast dengan tombol Urungkan. */
export function commit(habit: Habit, date: string, next: number, title: string, icon = 'check') {
  const prev = actions.valueOf(habit.id, date);
  actions.setValue(habit.id, date, next);
  toast({ title, icon, ttl: 5000, action: { label: 'Urungkan', run: () => actions.setValue(habit.id, date, prev) } });
}

/** Bisa diisi dari kalender atau tampilan minggu: sudah mulai dan bukan tanggal mendatang. */
export const canFill = (h: Habit, date: string) => date >= h.startDate && date <= today();

/**
 * Isi atau kosongkan satu hari dengan satu ketukan. Kebiasaan bertarget jadi penuh, yang dihindari mencatat satu kejadian.
 */
export function quickSet(habit: Habit, date: string) {
  if (!canFill(habit, date)) return;
  const v = actions.valueOf(habit.id, date);
  const when = date === today() ? 'hari ini' : shortDate(date);
  if (isAvoid(habit)) commit(habit, date, v > 0 ? 0 : 1, v > 0 ? `${habit.name}: bersih, ${when}` : `${habit.name}: kejadian dicatat, ${when}`, v > 0 ? 'undo' : 'alert');
  else if (v >= habit.target || v === SKIP_VALUE) commit(habit, date, 0, `${habit.name} dikosongkan, ${when}`, 'undo');
  else commit(habit, date, habit.target, `${habit.name} selesai, ${when}`);
  haptic();
  if (!isAvoid(habit) && v < habit.target && v !== SKIP_VALUE) celebrate(habit.id, date);
}

/* ---------- Libur ---------- */

export const MAX_HOLIDAY_DAYS = 60;

export function parseHoliday(s: string): { from: string; to: string } | null {
  const m = /^(\d{4}-\d\d-\d\d)\/(\d{4}-\d\d-\d\d)$/.exec(s);
  return m ? { from: m[1]!, to: m[2]! } : null;
}

const holidayHabits = () => Object.values(getState().habits).filter((h) => !h.deleted && !h.archived && !isAvoid(h));

/** Tandai semua kebiasaan "dilewati" di rentang libur. Hari yang sudah ada isinya tidak diubah. */
export function startHoliday(from: string, to: string) {
  const list: { habitId: string; date: string; value: number }[] = [];
  for (const h of holidayHabits())
    for (let k = from; k <= to; k = addDays(k, 1)) if (isScheduled(h, k) && actions.valueOf(h.id, k) === 0) list.push({ habitId: h.id, date: k, value: SKIP_VALUE });
  actions.setMany(list);
  actions.setSettings({ holiday: `${from}/${to}` });
  return list.length;
}

/** Akhiri libur: tanda "dilewati" mulai hari ini dilepas, hari libur yang sudah lewat tetap dilewati. */
export function endHoliday(whole = false) {
  const r = parseHoliday(getState().settings.holiday);
  if (r) {
    const from = whole || r.from > today() ? r.from : today(); // `whole`: urungkan, termasuk hari yang sudah lewat
    const list: { habitId: string; date: string; value: number }[] = [];
    for (const h of holidayHabits()) for (let k = from; k <= r.to; k = addDays(k, 1)) if (actions.valueOf(h.id, k) === SKIP_VALUE) list.push({ habitId: h.id, date: k, value: 0 });
    actions.setMany(list);
  }
  actions.setSettings({ holiday: '' });
}

/** Kebiasaan terjadwal pada `date` yang belum diisi sama sekali (tanpa yang dihindari dan yang berkuota mingguan/bulanan). */
export function unfilledOn(date: string): Habit[] {
  const s = getState();
  const habits = Object.values(s.habits).filter((h) => !h.deleted && !h.archived);
  return dayItems(habits, indexOf(s.checkins), date, today()).items
    .filter((i) => !i.done && !i.skipped && !isAvoid(i.habit) && !['perWeek', 'perMonth', 'weeklyTotal'].includes(i.habit.frequency.kind))
    .map((i) => i.habit);
}
