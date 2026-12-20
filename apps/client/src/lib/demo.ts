import type { CheckIn, Habit } from '@habit/core';
import { addDays, today } from '@habit/core';
import { setState } from './store';

/** Aktif hanya pada build prototipe (vite --mode standalone). */
export const DEMO = import.meta.env.VITE_DEMO === '1';

/** Isi 10 minggu riwayat contoh yang deterministik untuk mencoba alur dan grafik. */
export function loadDemo() {
  let seed = 42;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const T = today();
  const start = addDays(T, -70);
  const defs: [string, string, string, string, Habit['frequency'], number, string, Habit['timeOfDay'], string | null, number][] = [
    ['d-med', 'Meditasi', 'meditate', '#1e6b47', { kind: 'daily' }, 10, 'menit', 'morning', '06:30', 0.85],
    ['d-gym', 'Olahraga', 'strength', '#cf6a2c', { kind: 'weekdays', days: [1, 3, 5] }, 1, 'kali', 'morning', '07:00', 0.75],
    ['d-walk', 'Jalan kaki', 'walk', '#14857a', { kind: 'perWeek', times: 3 }, 20, 'menit', 'afternoon', null, 0.5],
    ['d-water', 'Minum air', 'water', '#2f6fb0', { kind: 'daily' }, 8, 'gelas', 'anytime', null, 0.8],
    ['d-read', 'Membaca', 'read', '#6d55c7', { kind: 'daily' }, 10, 'halaman', 'evening', '20:00', 0.65],
    ['d-journal', 'Menulis jurnal', 'journal', '#b7802f', { kind: 'daily' }, 1, 'kali', 'evening', '21:30', 0.55],
  ];
  const habits: Record<string, Habit> = {};
  const checkins: Record<string, CheckIn> = {};
  const now = Date.now();
  defs.forEach(([id, name, icon, color, frequency, target, unit, timeOfDay, reminder, p], i) => {
    habits[id] = { id, name, icon, color, frequency, target, unit, timeOfDay, reminder, archived: false, sortOrder: i, startDate: start, createdAt: now + i, updatedAt: now, deleted: false };
    for (let k = start; k < T; k = addDays(k, 1)) {
      if (rnd() < p) checkins[`${id}:${k}`] = { id: `${id}:${k}`, habitId: id, date: k, value: target, updatedAt: now, deleted: false };
    }
  });
  checkins[`d-med:${T}`] = { id: `d-med:${T}`, habitId: 'd-med', date: T, value: 10, updatedAt: now, deleted: false };
  checkins[`d-water:${T}`] = { id: `d-water:${T}`, habitId: 'd-water', date: T, value: 5, updatedAt: now, deleted: false };
  setState({ habits, checkins, dirtyHabits: Object.keys(habits), dirtyCheckins: Object.keys(checkins) });
}
