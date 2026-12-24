import type { HabitInput } from './store';

export interface Pack {
  id: string;
  name: string;
  icon: string;
  color: string;
  about: string;
  /** Id kategori bawaan; namanya mengikuti yang sudah diganti pengguna. */
  category: string;
  habits: HabitInput[];
}

const h = (name: string, icon: string, color: string, timeOfDay: HabitInput['timeOfDay'], extra: Partial<HabitInput> = {}): HabitInput => ({
  name, icon, color, frequency: { kind: 'daily' }, target: 1, unit: 'kali', timeOfDay, reminder: null, startDate: '', ...extra,
});

/**
 * Paket kebiasaan yang saling menyambung: pemicu tiap kebiasaan adalah kebiasaan sebelumnya.
 * Jam pengingat sengaja tidak diisi karena jadwal tiap orang berbeda.
 */
export const PACKS: Pack[] = [
  {
    id: 'pagi', name: 'Pagi yang tenang', icon: 'sun', color: '#b7802f', category: 'cat-produktivitas', about: 'Empat langkah pendek sebelum membuka HP.',
    habits: [
      h('Minum segelas air', 'water', '#2f6fb0', 'morning', { cue: 'bangun tidur' }),
      h('Merapikan tempat tidur', 'clean', '#56657a', 'morning', { cue: 'minum segelas air' }),
      h('Peregangan', 'run', '#cf6a2c', 'morning', { target: 5, unit: 'menit', cue: 'merapikan tempat tidur', mini: 'regangkan bahu 1 menit' }),
      h('Rencanakan hari', 'journal', '#2f6fb0', 'morning', { cue: 'peregangan', mini: 'tulis 1 hal terpenting' }),
    ],
  },
  {
    id: 'tidur', name: 'Tidur lebih baik', icon: 'sleep', color: '#6d55c7', category: 'cat-kesehatan', about: 'Menutup hari pelan-pelan supaya lebih mudah terlelap.',
    habits: [
      h('Tanpa kopi setelah jam 2 siang', 'tea', '#cf6a2c', 'afternoon'),
      h('Tanpa gawai sebelum tidur', 'detox', '#56657a', 'evening', { target: 30, unit: 'menit', mini: 'taruh HP di luar kamar' }),
      h('Membaca sebelum tidur', 'read', '#6d55c7', 'evening', { target: 10, unit: 'menit', cue: 'menaruh HP', mini: 'baca 1 halaman' }),
      h('Tidur sebelum jam 11', 'sleep', '#6d55c7', 'evening'),
    ],
  },
  {
    id: 'ibadah', name: 'Ibadah harian', icon: 'pray', color: '#1e6b47', category: 'cat-rohani', about: 'Salat lima waktu, mengaji, dan sedekah.',
    habits: [
      h('Salat lima waktu', 'pray', '#1e6b47', 'anytime', { target: 5 }),
      h('Membaca Al-Quran', 'read', '#14857a', 'evening', { target: 1, unit: 'halaman', cue: 'salat Magrib', mini: 'baca 3 ayat' }),
      h('Zikir pagi', 'sun', '#b7802f', 'morning', { cue: 'salat Subuh' }),
      h('Sedekah', 'gratitude', '#c2415d', 'anytime', { frequency: { kind: 'perWeek', times: 1 } }),
    ],
  },
  {
    id: 'fokus', name: 'Fokus bekerja', icon: 'target', color: '#2f6fb0', category: 'cat-produktivitas', about: 'Satu blok kerja penuh setiap hari kerja.',
    habits: [
      h('Pilih tiga prioritas', 'journal', '#2f6fb0', 'morning', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, mini: 'pilih 1 prioritas' }),
      h('Kerja tanpa gangguan', 'target', '#b7802f', 'morning', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, target: 50, unit: 'menit', cue: 'memilih prioritas', mini: 'fokus 10 menit' }),
      h('Bereskan meja kerja', 'clean', '#56657a', 'afternoon', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, cue: 'selesai bekerja' }),
    ],
  },
  {
    id: 'bugar', name: 'Bugar tanpa gym', icon: 'strength', color: '#cf6a2c', category: 'cat-kebugaran', about: 'Bisa dilakukan di rumah tanpa alat.',
    habits: [
      h('Jalan kaki', 'walk', '#14857a', 'afternoon', { target: 20, unit: 'menit', mini: 'jalan 2 menit' }),
      h('Latihan kekuatan', 'strength', '#cf6a2c', 'morning', { frequency: { kind: 'weekdays', days: [1, 3, 5] }, target: 15, unit: 'menit', mini: '5 squat' }),
      h('Makan sayur dan buah', 'nutrition', '#1e6b47', 'afternoon'),
    ],
  },
  {
    id: 'uang', name: 'Keuangan rapi', icon: 'save', color: '#b7802f', category: 'cat-keuangan', about: 'Tahu ke mana uang pergi, lalu menyisihkannya.',
    habits: [
      h('Catat pengeluaran', 'save', '#b7802f', 'evening', { mini: 'catat 1 pengeluaran' }),
      h('Menyisihkan tabungan', 'grow', '#1e6b47', 'anytime', { frequency: { kind: 'perWeek', times: 1 } }),
      h('Belanja impulsif', 'save', '#c2415d', 'anytime', { kind: 'avoid' }),
    ],
  },
];
