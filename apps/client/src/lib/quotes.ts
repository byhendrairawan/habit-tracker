import { type DateKey, diffDays } from '@habit/core';

/**
 * Kutipan pendek James Clear, dicocokkan kata demi kata dengan https://jamesclear.com/atomic-habits-quotes,
 * beserta terjemahan bebas. Bukunya berhak cipta: jangan menambah banyak, dan jangan memasukkan
 * kutipan yang tidak ada di halaman resminya.
 */
export interface Quote {
  kind: 'quote';
  text: string;
  original: string;
}
/** Gagasan buku dengan kata-kata sendiri. Tidak boleh ditampilkan sebagai kutipan. */
export interface Idea {
  kind: 'idea';
  text: string;
}

const q = (original: string, text: string): Quote => ({ kind: 'quote', text, original });
const i = (text: string): Idea => ({ kind: 'idea', text });

export const QUOTES: (Quote | Idea)[] = [
  q('Every action you take is a vote for the type of person you wish to become.', 'Setiap tindakanmu adalah suara untuk menjadi orang yang kamu inginkan.'),
  i('Buat langkah pertamanya semudah mungkin. Di hari sibuk, versi kecil sudah cukup supaya jadwalnya tetap jalan.'),
  i('Letakkan alatnya di tempat yang terlihat, misalnya sepatu lari di dekat pintu.'),
  q('Missing once is an accident. Missing twice is the start of a new habit.', 'Terlewat sekali itu kebetulan. Terlewat dua kali adalah awal kebiasaan baru.'),
  i('Tempelkan kebiasaan baru pada kegiatan yang sudah rutin, supaya tidak perlu mengandalkan ingatan.'),
  i('Untuk menghentikan sesuatu, singkirkan pemicunya. Itu lebih ringan daripada menahan diri terus-menerus.'),
  q('Habits are the compound interest of self-improvement.', 'Kebiasaan adalah bunga majemuk dari perbaikan diri.'),
  i('Tentukan jam dan tempatnya. Rencana yang jelas lebih mudah dijalankan daripada niat saja.'),
  q('You do not rise to the level of your goals. You fall to the level of your systems.', 'Kamu tidak naik setinggi tujuanmu. Kamu turun ke tingkat sistemmu.'),
  i('Hasil sering datang terlambat. Catatan harian membantumu melihat kemajuan sebelum hasilnya terasa.'),
  i('Berteman dengan orang yang sudah melakukannya membuat kebiasaan itu terasa wajar.'),
  q('You should be far more concerned with your current trajectory than with your current results.', 'Arah yang sedang kamu tempuh jauh lebih penting daripada hasilmu saat ini.'),
  i('Beri dirimu hadiah kecil begitu selesai, karena manfaat besarnya baru terasa nanti.'),
];

/** Satu per hari, berurutan; `skip` untuk melihat yang berikutnya. */
export const quoteOf = (date: DateKey, skip = 0) => {
  const n = QUOTES.length;
  return QUOTES[(((diffDays(date, '2026-01-01') + skip) % n) + n) % n]!;
};
