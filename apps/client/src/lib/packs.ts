import { SALAT_STEPS } from '@habit/core';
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
      h('Merapikan tempat tidur', 'bed', '#6d55c7', 'morning', { cue: 'minum segelas air' }),
      h('Peregangan', 'stretch', '#14857a', 'morning', { target: 5, unit: 'menit', cue: 'merapikan tempat tidur', mini: 'regangkan bahu 1 menit' }),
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
    id: 'ibadah', name: 'Ibadah harian', icon: 'mosque', color: '#1e6b47', category: 'cat-rohani', about: 'Salat lima waktu, mengaji, dan sedekah.',
    habits: [
      h('Salat lima waktu', 'mosque', '#1e6b47', 'anytime', { target: 5, unit: 'waktu', salat: true, steps: SALAT_STEPS }),
      h('Membaca Al-Quran', 'read', '#14857a', 'evening', { target: 1, unit: 'halaman', cue: 'salat Magrib', mini: 'baca 3 ayat' }),
      h('Zikir pagi', 'sun', '#b7802f', 'morning', { cue: 'salat Subuh' }),
      h('Sedekah', 'gift', '#c2415d', 'anytime', { frequency: { kind: 'perWeek', times: 1 } }),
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
      h('Belanja impulsif', 'cart', '#c2415d', 'anytime', { kind: 'avoid' }),
    ],
  },
  {
    id: 'layar', name: 'Kurangi layar', icon: 'detox', color: '#56657a', category: 'cat-pikiran', about: 'Memberi jarak dari HP di pagi, saat makan, dan malam.',
    habits: [
      h('Pagi tanpa HP', 'sun', '#b7802f', 'morning', { target: 30, unit: 'menit', cue: 'bangun tidur', mini: '5 menit pertama' }),
      h('Makan tanpa HP', 'meal', '#cf6a2c', 'anytime'),
      h('Jalan sore tanpa HP', 'walk', '#14857a', 'afternoon', { frequency: { kind: 'perWeek', times: 3 }, target: 15, unit: 'menit', mini: 'jalan 2 menit' }),
      h('Isi daya HP di luar kamar', 'detox', '#56657a', 'evening'),
    ],
  },
  {
    id: 'rumah', name: 'Rumah rapi', icon: 'home', color: '#cf6a2c', category: 'cat-rumah', about: 'Sedikit setiap hari, supaya akhir pekan tidak habis untuk beres-beres.',
    habits: [
      h('Merapikan tempat tidur', 'bed', '#6d55c7', 'morning', { cue: 'bangun tidur' }),
      h('Cuci piring sebelum tidur', 'cook', '#cf6a2c', 'evening', { cue: 'makan malam' }),
      h('Rapikan satu ruangan', 'clean', '#14857a', 'evening', { target: 10, unit: 'menit', cue: 'mencuci piring', mini: 'rapikan 5 barang' }),
      h('Mencuci baju', 'laundry', '#2f6fb0', 'morning', { frequency: { kind: 'perWeek', times: 2 } }),
      h('Buang sampah', 'trash', '#56657a', 'evening', { frequency: { kind: 'everyN', every: 2 } }),
    ],
  },
  {
    id: 'ujian', name: 'Persiapan ujian', icon: 'learn', color: '#b7802f', category: 'cat-belajar', about: 'Belajar sedikit tiap hari, bukan semalam suntuk.',
    habits: [
      h('Belajar satu topik', 'learn', '#b7802f', 'afternoon', { target: 45, unit: 'menit', mini: 'baca 1 halaman catatan' }),
      h('Kerjakan latihan soal', 'puzzle', '#14857a', 'afternoon', { target: 5, unit: 'soal', cue: 'belajar satu topik', mini: '1 soal' }),
      h('Ulangi yang kemarin', 'read', '#6d55c7', 'evening', { target: 10, unit: 'menit', mini: 'sebutkan 3 hal' }),
      h('Tidur sebelum jam 11', 'sleep', '#6d55c7', 'evening'),
    ],
  },
  {
    id: 'meja', name: 'Seharian di depan laptop', icon: 'work', color: '#56657a', category: 'cat-kesehatan', about: 'Jeda pendek untuk mata, bahu, dan kaki di hari kerja.',
    habits: [
      h('Istirahatkan mata', 'eye', '#2f6fb0', 'anytime', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, target: 4, mini: 'lihat jauh 20 detik' }),
      h('Berdiri dan berjalan sebentar', 'walk', '#14857a', 'anytime', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, target: 4 }),
      h('Regangkan leher dan bahu', 'stretch', '#14857a', 'afternoon', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] }, cue: 'makan siang', mini: 'satu gerakan' }),
      h('Selesai kerja tepat waktu', 'work', '#56657a', 'afternoon', { frequency: { kind: 'weekdays', days: [1, 2, 3, 4, 5] } }),
    ],
  },
  {
    id: 'keluarga', name: 'Waktu untuk keluarga', icon: 'family', color: '#cf6a2c', category: 'cat-sosial', about: 'Hal kecil yang membuat orang terdekat merasa diperhatikan.',
    habits: [
      h('Makan bersama keluarga', 'family', '#cf6a2c', 'evening', { frequency: { kind: 'perWeek', times: 4 } }),
      h('Mengobrol tanpa HP', 'smile', '#b7802f', 'evening', { target: 15, unit: 'menit', cue: 'makan malam', mini: 'tanya kabar harinya' }),
      h('Telepon orang tua', 'call', '#1e6b47', 'anytime', { frequency: { kind: 'perWeek', times: 1 }, mini: 'kirim 1 pesan' }),
    ],
  },
  {
    id: 'puasa', name: 'Puasa sunah', icon: 'meal', color: '#1e6b47', category: 'cat-rohani', about: 'Senin dan Kamis, dari sahur sampai berbuka.',
    habits: [
      h('Sahur', 'meal', '#cf6a2c', 'morning', { frequency: { kind: 'weekdays', days: [1, 4] } }),
      h('Puasa Senin Kamis', 'mosque', '#1e6b47', 'anytime', { frequency: { kind: 'weekdays', days: [1, 4] } }),
      h('Minum air saat berbuka', 'water', '#2f6fb0', 'evening', { frequency: { kind: 'weekdays', days: [1, 4] }, target: 2, unit: 'gelas', cue: 'azan Magrib' }),
    ],
  },
];
