import { type DateKey, type Frequency, type Habit, type TimeOfDay, addDays, fromKey, monthEnd, monthStart } from '@habit/core';
import { lang } from './i18n';

export const DAY_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
export const DAY_LONG = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
export const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
/** Urutan tampilan hari dimulai Senin. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

export const TIME_LABEL: Record<TimeOfDay, string> = { morning: 'Pagi', afternoon: 'Siang', evening: 'Malam', anytime: 'Kapan saja' };

export function longDate(k: DateKey) {
  const d = fromKey(k);
  return `${DAY_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

export function shortDate(k: DateKey) {
  const d = fromKey(k);
  return `${d.getDate()} ${MONTHS[d.getMonth()]!.slice(0, 3)}`;
}

/** Tanggal lengkap tanpa hari: "17 November 2025". */
export function fullDate(k: DateKey) {
  const d = fromKey(k);
  return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

/** Judul layar Hari Ini: "Selasa, 22 Desember" (tahunnya sudah tampil di strip tanggal). */
export function dayTitle(k: DateKey) {
  const d = fromKey(k);
  return `${DAY_LONG[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** "Jum, 25 Des": judul Hari Ini di layar sempit atau dengan huruf besar. */
export function dayTitleShort(k: DateKey) {
  const d = fromKey(k);
  return `${DAY_SHORT[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]!.slice(0, 3)}`;
}

export function frequencyLabel(f: Frequency) {
  switch (f.kind) {
    case 'daily':
      return 'Setiap hari';
    case 'weekdays':
      if (f.days.length === 7) return 'Setiap hari';
      if ([1, 2, 3, 4, 5].every((d) => f.days.includes(d)) && f.days.length === 5) return 'Hari kerja';
      return WEEK_ORDER.filter((d) => f.days.includes(d)).map((d) => DAY_SHORT[d]).join(', ');
    case 'perWeek':
      return `${f.times}× per minggu`;
    case 'perMonth':
      return `${f.times}× per bulan`;
    case 'everyN':
      return `Setiap ${f.every} hari`;
    case 'weeklyTotal':
      return 'Total mingguan';
    default:
      return '';
  }
}

export function habitScheduleLabel(h: Habit) {
  if (h.kind === 'avoid') return 'Dihindari';
  if (h.frequency.kind === 'weeklyTotal') return `${fmtNum(h.target)} ${h.unit} per minggu`;
  return frequencyLabel(h.frequency);
}

export function progressLabel(h: Habit, value: number) {
  if (h.frequency.kind === 'weeklyTotal') return `${fmtNum(value)}/${fmtNum(h.target)} ${h.unit} minggu ini`;
  if (h.target === 1 && (plainUnit(h.unit) || h.unit === '')) return value >= 1 ? 'Selesai' : 'Belum';
  return `${fmtNum(value)}/${fmtNum(h.target)} ${h.unit}`;
}

/** Jadwal dan jumlah kegiatan siap pakai: "3× per minggu, 20 menit". */
export function ideaSummary(h: Pick<Habit, 'kind' | 'frequency' | 'target' | 'unit'>) {
  if (h.kind === 'avoid') return 'Dihindari';
  return `${frequencyLabel(h.frequency)}${h.target > 1 || !plainUnit(h.unit) ? `, ${fmtNum(h.target)} ${h.unit}` : ''}`;
}

/** Nama warna palet, untuk label pembaca layar. */
export const COLOR_NAME: Record<string, string> = { '#1e6b47': 'zamrud', '#2f6fb0': 'safir', '#6d55c7': 'kecubung', '#c2415d': 'garnet', '#cf6a2c': 'tembaga', '#b7802f': 'emas', '#14857a': 'toska', '#56657a': 'batu tulis', '#d0662b': 'terakota' };

/** Satuan bawaan ("kali") tidak perlu disebut. Perangkat berbahasa Inggris menyimpannya sebagai "times". */
// i18n-off
export const plainUnit = (u: string) => u === 'kali' || u === 'times';
// i18n-on

/** Penulisan tanggal, jam, dan angka mengikuti bahasa aplikasi. */
export const LOCALE = lang === 'en' ? 'en-GB' : 'id-ID';
const NUM = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
/** 100.000 dan 0,25; dalam bahasa Inggris 100,000 dan 0.25. */
export const fmtNum = (n: number) => NUM.format(n);
/** Potong nama panjang di tengah kalimat. */
export const clip = (s: string, max = 24) => {
  const c = [...s];
  return c.length > max ? `${c.slice(0, max - 1).join('').trimEnd()}…` : s;
};
export const pct = (r: number | null) => (r === null ? '–' : `${Math.round(r * 100)}%`);

/** Pemicu kebiasaan: "Setelah sarapan". */
export const cueLabel = (h: Pick<Habit, 'cue'>) => (h.cue ? `Setelah ${h.cue}` : '');
/** Yang ditulis pengguna, tanpa kata "setelah" di depan karena sudah ada di labelnya. */
export const cleanCue = (s: string) => s.trim().replace(/^(setelah|after)\s+/i, '').trim();

/** Pemicu dan tempat: "Setelah sarapan, di teras". */
export const whereLabel = (h: Pick<Habit, 'cue' | 'place'>) => (h.cue ? `Setelah ${h.cue}${h.place ? `, di ${h.place}` : ''}` : h.place ? `Di ${h.place}` : '');
export const cleanPlace = (s: string) => s.trim().replace(/^(di|at)\s+/i, '').trim();

/** Hal yang disukai sebagai teman: "Sambil mendengar podcast". */
export const pairLabel = (h: Pick<Habit, 'pair'>) => (h.pair ? `Sambil ${h.pair}` : '');
export const cleanPair = (s: string) => s.trim().replace(/^(sambil|with)\s+/i, '').trim();

/** Rencana lengkap: "Setelah sarapan, saya akan membaca pukul 06:30 di teras, sambil minum teh." Kosong bila belum ada jam, tempat, atau pemicu. */
export function planSentence(h: Pick<Habit, 'name' | 'cue' | 'place' | 'pair'>, times: string[]) {
  const name = h.name.trim();
  if (!name || (!h.cue && !h.place && !times.length)) return '';
  // "Baca buku" di tengah kalimat menjadi "baca buku"; singkatan seperti "PR" tetap.
  const n = /^\p{Lu}\p{Ll}/u.test(name) ? name[0]!.toLowerCase() + name.slice(1) : name;
  const at = times.length ? ` pukul ${times.join(' dan ')}` : '';
  return `${h.cue ? `Setelah ${h.cue}, saya` : 'Saya'} akan ${n}${at}${h.place ? ` di ${h.place}` : ''}${h.pair ? `, sambil ${h.pair}` : ''}.`;
}

/** Identitas sebagai kalimat: "Saya orang yang rajin membaca". */
export const identityLabel = (h: Pick<Habit, 'identity'>) => (h.identity ? `Saya ${h.identity}` : '');
/** Yang ditulis pengguna, tanpa "Saya" di depan karena sudah ada di labelnya. */
export const cleanIdentity = (s: string) => s.trim().replace(/^(saya|aku|i am|i'm)\s+/i, '').trim();

/** Satu baris di bawah angka hari ini. Daftarnya sudah ada di layar, jadi cukup sebut yang berikutnya. */
export function nextLine(next: Pick<Habit, 'name' | 'reminder'> | undefined, total: number) {
  if (total === 0) return 'Tidak ada kebiasaan terjadwal.';
  if (!next) return total === 1 ? 'Satu-satunya kebiasaan hari ini selesai.' : `Semua ${total} kebiasaan selesai.`;
  return `Berikutnya: ${clip(next.name, 30)}${next.reminder ? `, ${next.reminder}` : ''}`;
}

/** Geser satu bulan; tanggalnya tetap bila ada di bulan itu. */
export function shiftMonth(date: string, dir: -1 | 1): string {
  const first = dir < 0 ? monthStart(addDays(monthStart(date), -1)) : addDays(monthEnd(date), 1);
  const same = `${first.slice(0, 8)}${date.slice(8)}`;
  const last = monthEnd(first);
  return same < last ? same : last;
}
