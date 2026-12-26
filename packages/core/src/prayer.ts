import { fromKey } from './dates';
import type { DateKey, HabitStep } from './types';

/** Lima waktu salat; urutannya = nomor langkah (HabitStep.k) pada kebiasaan salat. */
export const PRAYERS = ['subuh', 'dzuhur', 'asar', 'magrib', 'isya'] as const;
export type Prayer = (typeof PRAYERS)[number];

export const SALAT_STEPS: HabitStep[] = ['Subuh', 'Dzuhur', 'Asar', 'Magrib', 'Isya'].map((text, k) => ({ k, text }));

/**
 * Tinggi matahari untuk Subuh dan Isya. Kemenag memakai -20 dan -18 derajat;
 * Muhammadiyah memakai -18 untuk keduanya sejak 2021.
 */
export const PRAYER_METHODS = {
  kemenag: { label: 'Kemenag', fajr: 20, isha: 18 },
  muhammadiyah: { label: 'Muhammadiyah', fajr: 18, isha: 18 },
  mwl: { label: 'Liga Dunia Muslim', fajr: 18, isha: 17 },
} as const;
export type PrayerMethod = keyof typeof PRAYER_METHODS;

export interface PrayerPlace {
  lat: number;
  lng: number;
  method: PrayerMethod;
  /** Koreksi menit per waktu, urut seperti PRAYERS. */
  adjust?: number[];
}

/** Waktu dalam epoch milidetik. */
export type PrayerTimes = Record<Prayer | 'imsak' | 'terbit', number>;

const RAD = Math.PI / 180;
const sin = (d: number) => Math.sin(d * RAD);
const cos = (d: number) => Math.cos(d * RAD);
const MIN = 60_000;
/** Pengaman (ihtiyat) yang ditambahkan pada tiap waktu, menit. Dicocokkan dengan jadwal Bimas Islam untuk Jakarta. */
const IHTIYAT = 2;
const IHTIYAT_NOON = 3;
/** Matahari terbenam dengan sedikit tambahan untuk ketinggian tempat. */
const SUNSET = -0.95;
const IMSAK_BEFORE = 10;

/** Deklinasi matahari (derajat) dan perata waktu (jam) pada tanggal Julian. */
function sun(jd: number) {
  const d = jd - 2451545;
  const g = 357.529 + 0.98560028 * d;
  const q = 280.459 + 0.98564736 * d;
  const l = q + 1.915 * sin(g) + 0.02 * sin(2 * g);
  const e = 23.439 - 0.00000036 * d;
  const ra = Math.atan2(cos(e) * sin(l), cos(l)) / RAD / 15;
  const eq = q / 15 - ra;
  return { decl: Math.asin(sin(e) * sin(l)) / RAD, eq: eq - 24 * Math.round(eq / 24) };
}

/**
 * Jadwal salat satu tanggal di satu tempat, dihitung di perangkat tanpa internet.
 * null bila matahari tidak terbit atau tidak terbenam hari itu (dekat kutub).
 */
export function prayerTimes(date: DateKey, p: PrayerPlace): PrayerTimes | null {
  const m = PRAYER_METHODS[p.method] ?? PRAYER_METHODS.kemenag;
  const day = fromKey(date);
  const midnight = Date.UTC(day.getFullYear(), day.getMonth(), day.getDate());
  const jd = midnight / 86_400_000 + 2440587.5;
  const shift = p.lng / 15;
  /** Tengah hari matahari (jam UTC) dan sudut jam saat matahari setinggi `alt`. */
  const at = (hour: number) => sun(jd + (hour - shift) / 24);
  const noonAt = (hour: number) => 12 - at(hour).eq - shift;
  const angle = (alt: number, hour: number) => {
    const { decl } = at(hour);
    const x = (sin(alt) - sin(p.lat) * sin(decl)) / (cos(p.lat) * cos(decl));
    return Math.abs(x) > 1 ? NaN : Math.acos(x) / RAD / 15;
  };
  const sunrise = noonAt(6) - angle(-0.8333, 6);
  const sunset = noonAt(18) + angle(SUNSET, 18);
  if (Number.isNaN(sunrise) || Number.isNaN(sunset)) return null;
  const asrDecl = at(15).decl;
  const asrAlt = Math.atan(1 / (1 + Math.tan(Math.abs(p.lat - asrDecl) * RAD))) / RAD;
  // Di lintang tinggi pada musim panas langit tidak pernah segelap itu: pakai sepertujuh malam.
  const seventh = (24 - (sunset - sunrise)) / 7;
  const fajr = noonAt(5) - angle(-m.fajr, 5);
  const isha = noonAt(19) + angle(-m.isha, 19);
  const raw: Record<Prayer, number> = {
    subuh: Number.isNaN(fajr) ? sunrise - seventh : fajr,
    dzuhur: noonAt(12),
    asar: noonAt(15) + angle(asrAlt, 15),
    magrib: sunset,
    isya: Number.isNaN(isha) ? sunset + seventh : isha,
  };
  const out = {} as PrayerTimes;
  PRAYERS.forEach((k, i) => {
    out[k] = Math.ceil((midnight + raw[k] * 3_600_000) / MIN + (k === 'dzuhur' ? IHTIYAT_NOON : IHTIYAT)) * MIN + Math.round(p.adjust?.[i] ?? 0) * MIN;
  });
  out.imsak = out.subuh - IMSAK_BEFORE * MIN;
  out.terbit = Math.floor((midnight + sunrise * 3_600_000) / MIN - IHTIYAT) * MIN;
  return out;
}

/** Kota dengan koordinat, untuk memilih jadwal tanpa izin lokasi. [nama, lintang, bujur] */
export const CITIES: readonly (readonly [string, number, number])[] = [
  ['Ambon', -3.695, 128.181], ['Balikpapan', -1.268, 116.829], ['Banda Aceh', 5.548, 95.323], ['Bandar Lampung', -5.429, 105.262],
  ['Bandung', -6.918, 107.619], ['Banjarmasin', -3.319, 114.591], ['Banyuwangi', -8.219, 114.369], ['Batam', 1.13, 104.053],
  ['Batu', -7.867, 112.524], ['Bekasi', -6.238, 106.976], ['Bengkulu', -3.792, 102.261], ['Bima', -8.46, 118.727],
  ['Blitar', -8.095, 112.161], ['Bogor', -6.595, 106.816], ['Bontang', 0.133, 117.5], ['Bukittinggi', -0.305, 100.369],
  ['Ciamis', -7.326, 108.354], ['Cianjur', -6.817, 107.142], ['Cilacap', -7.726, 109.009], ['Cilegon', -6.003, 106.011],
  ['Cirebon', -6.732, 108.552], ['Denpasar', -8.65, 115.217], ['Depok', -6.402, 106.794], ['Dumai', 1.667, 101.443],
  ['Garut', -7.228, 107.909], ['Gorontalo', 0.544, 123.057], ['Gresik', -7.157, 112.655], ['Jakarta', -6.182, 106.829],
  ['Jambi', -1.61, 103.613], ['Jayapura', -2.533, 140.717], ['Jember', -8.172, 113.7], ['Jombang', -7.546, 112.233],
  ['Karawang', -6.306, 107.302], ['Kebumen', -7.671, 109.652], ['Kediri', -7.817, 112.012], ['Kendari', -3.972, 122.515],
  ['Klaten', -7.706, 110.606], ['Kudus', -6.805, 110.841], ['Kupang', -10.178, 123.597], ['Lhokseumawe', 5.18, 97.151],
  ['Lubuklinggau', -3.294, 102.861], ['Madiun', -7.63, 111.524], ['Magelang', -7.477, 110.218], ['Makassar', -5.148, 119.432],
  ['Malang', -7.966, 112.633], ['Mamuju', -2.681, 118.887], ['Manado', 1.475, 124.842], ['Manokwari', -0.861, 134.062],
  ['Mataram', -8.583, 116.117], ['Medan', 3.595, 98.672], ['Merauke', -8.499, 140.404], ['Metro', -5.113, 105.307],
  ['Nabire', -3.367, 135.483], ['Padang', -0.947, 100.417], ['Palangka Raya', -2.21, 113.914], ['Palembang', -2.977, 104.776],
  ['Palopo', -2.993, 120.196], ['Palu', -0.898, 119.871], ['Pangkalpinang', -2.129, 106.114], ['Parepare', -4.013, 119.626],
  ['Pasuruan', -7.645, 112.908], ['Pati', -6.755, 111.038], ['Pekalongan', -6.889, 109.675], ['Pekanbaru', 0.507, 101.448],
  ['Pematangsiantar', 2.959, 99.069], ['Ponorogo', -7.871, 111.462], ['Pontianak', -0.028, 109.343], ['Probolinggo', -7.754, 113.216],
  ['Purwakarta', -6.557, 107.443], ['Purwokerto', -7.425, 109.238], ['Samarinda', -0.502, 117.154], ['Semarang', -6.967, 110.42],
  ['Serang', -6.12, 106.15], ['Sidoarjo', -7.446, 112.718], ['Singkawang', 0.909, 108.985], ['Solo', -7.566, 110.823],
  ['Sorong', -0.876, 131.256], ['Subang', -6.571, 107.763], ['Sukabumi', -6.923, 106.929], ['Sumedang', -6.859, 107.92],
  ['Surabaya', -7.257, 112.752], ['Tangerang', -6.178, 106.631], ['Tangerang Selatan', -6.289, 106.718], ['Tanjung Selor', 2.837, 117.366],
  ['Tanjungpinang', 0.918, 104.466], ['Tarakan', 3.313, 117.591], ['Tasikmalaya', -7.327, 108.22], ['Tegal', -6.869, 109.125],
  ['Ternate', 0.791, 127.384], ['Timika', -4.546, 136.887], ['Tuban', -6.898, 112.05], ['Wonosobo', -7.363, 109.9], ['Yogyakarta', -7.797, 110.37],
];
