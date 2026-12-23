/** Tanggal lokal dalam format YYYY-MM-DD. */
export type DateKey = string;

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';

export type Frequency =
  | { kind: 'daily' }
  /** Hari tertentu dalam seminggu, 0 = Minggu ... 6 = Sabtu. */
  | { kind: 'weekdays'; days: number[] }
  /** Fleksibel: N kali per minggu (minggu dimulai Senin). */
  | { kind: 'perWeek'; times: number }
  /** Setiap N hari sekali, dihitung dari tanggal mulai. */
  | { kind: 'everyN'; every: number }
  /** Fleksibel: N kali per bulan kalender. */
  | { kind: 'perMonth'; times: number }
  /** Total mingguan: jumlah nilai (habit.target) dalam satu minggu, mis. 150 menit. */
  | { kind: 'weeklyTotal' };

/** build = kebiasaan yang dibangun; avoid = kebiasaan yang dihindari (dicatat saat terjadi). */
export type HabitKind = 'build' | 'avoid';

/** Kolom yang dibutuhkan sinkronisasi pada setiap record. */
export interface SyncFields {
  id: string;
  /** Epoch milidetik perubahan terakhir (dipakai last-write-wins). */
  updatedAt: number;
  /** Soft delete agar penghapusan ikut tersinkron. */
  deleted: boolean;
}

export interface Habit extends SyncFields {
  name: string;
  icon: string;
  color: string;
  frequency: Frequency;
  /** Target per hari, mis. 1 kali atau 10 menit. */
  target: number;
  unit: string;
  timeOfDay: TimeOfDay;
  /** Jam pengingat HH:MM, atau null. Untuk klien lama: sama dengan reminders[0]. */
  reminder: string | null;
  /** Semua jam pengingat (maks. 5). Bila tidak ada, pakai `reminder`. */
  reminders?: string[];
  /** Jenis kebiasaan; default 'build'. */
  kind?: HabitKind;
  /** Kategori / area hidup, mis. "Kesehatan". */
  category?: string;
  /** Pemicu: kegiatan yang mendahului kebiasaan ini, mis. "menyeduh kopi" (dibaca "Setelah menyeduh kopi"). */
  cue?: string;
  /** Versi kecil sekitar dua menit untuk hari sibuk, mis. "baca 1 halaman". */
  mini?: string;
  /** Identitas yang didukung kebiasaan ini, tanpa kata "Saya": "orang yang rajin membaca". */
  identity?: string;
  /** Dijeda sampai dan termasuk tanggal ini; hari-harinya ditandai dilewati. */
  pausedUntil?: DateKey;
  /** Tantangan: jumlah hari target sejak startDate, mis. 30. */
  goalDays?: number;
  /** Isi progres otomatis dari Health Connect (Android). Satuan mengikuti sumbernya. */
  health?: HealthSource;
  archived: boolean;
  sortOrder: number;
  startDate: DateKey;
  createdAt: number;
}

export interface CheckIn extends SyncFields {
  habitId: string;
  date: DateKey;
  /** Nilai progres hari itu; selesai bila value >= habit.target. */
  value: number;
  /** Catatan singkat hari itu (maks. 280 karakter). */
  note?: string;
  /** Suasana hati 1–5. */
  mood?: number;
  /** Versi kecil dilakukan hari itu: dihitung selesai walau `value` di bawah target. */
  mini?: boolean;
  /**
   * Hanya di permintaan sinkron: nilai terakhir yang diketahui server sebelum perubahan lokal.
   * Server memakainya untuk menggabungkan hitungan dari dua perangkat (bukan saling menimpa).
   */
  base?: number;
}

/** Sumber data Health Connect yang bisa mengisi progres kebiasaan. */
export type HealthSource = 'steps' | 'distance' | 'calories' | 'sleep' | 'mindfulness' | 'exercise';

/** Kategori / area hidup dengan ikon dan warna. Kebiasaan merujuk lewat nama (Habit.category). */
export interface Category extends SyncFields {
  name: string;
  icon: string;
  color: string;
  sortOrder: number;
}

/** Preferensi yang ikut tersinkron antar perangkat (satu record, id 'prefs'). */
export interface PrefsDoc extends SyncFields {
  data: Record<string, unknown>;
}

export interface SyncRequest {
  cursor: number;
  habits: Habit[];
  checkins: CheckIn[];
  categories?: Category[];
  prefs?: PrefsDoc[];
}

export interface SyncResponse {
  cursor: number;
  habits: Habit[];
  checkins: CheckIn[];
  categories: Category[];
  prefs: PrefsDoc[];
}

/** Isi file cadangan / titik pemulihan. */
export interface BackupData {
  habits: Habit[];
  checkins: CheckIn[];
  categories?: Category[];
  prefs?: PrefsDoc[];
}

export const TIME_OF_DAY_ORDER: TimeOfDay[] = ['morning', 'afternoon', 'evening', 'anytime'];
