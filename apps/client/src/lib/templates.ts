import type { HabitInput } from './store';

/** Palet permata: zamrud, safir, kecubung, garnet, tembaga, emas, toska, batu tulis. */
export const COLORS = ['#1e6b47', '#2f6fb0', '#6d55c7', '#c2415d', '#cf6a2c', '#b7802f', '#14857a', '#56657a'];

export const TEMPLATES: HabitInput[] = [
  { name: 'Minum air', icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 8, unit: 'gelas', timeOfDay: 'anytime', reminder: null, startDate: '', mini: 'minum 1 gelas' },
  { name: 'Meditasi', icon: 'meditate', color: '#1e6b47', frequency: { kind: 'daily' }, target: 10, unit: 'menit', timeOfDay: 'morning', reminder: '06:30', startDate: '', mini: 'duduk tenang 1 menit' },
  { name: 'Olahraga', icon: 'strength', color: '#cf6a2c', frequency: { kind: 'weekdays', days: [1, 3, 5] }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: '07:00', startDate: '', mini: 'peregangan 2 menit' },
  { name: 'Membaca', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 10, unit: 'halaman', timeOfDay: 'evening', reminder: '20:00', startDate: '', mini: 'baca 1 halaman' },
  { name: 'Jalan kaki', icon: 'walk', color: '#14857a', frequency: { kind: 'perWeek', times: 3 }, target: 20, unit: 'menit', timeOfDay: 'afternoon', reminder: null, startDate: '', mini: 'jalan 2 menit' },
];
