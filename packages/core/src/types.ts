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

/** Target yang berlaku sampai dan termasuk `until`, sebelum target diganti. */
export interface PastTarget {
  until: DateKey;
  target: number;
  /** Jumlah kali per periode saat itu (perWeek / perMonth). */
  times?: number;
}

/** Sasaran total: jumlah semua nilai sejak `from`, bila ada `by` sampai dan termasuk tanggal itu. */
export interface Aim {
  total: number;
  from: DateKey;
  by?: DateKey;
}

/** Satu langkah. `k` (0..29) tetap walau urutannya diganti, dan menjadi nomor bit di CheckIn.ticks. */
export interface HabitStep {
  k: number;
  text: string;
}

export type HabitRole = 'puasa' | 'tarawih' | 'khatam' | 'qadha';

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
  /** Tempat melakukannya, mis. "teras rumah" (dibaca "di teras rumah"). */
  place?: string;
  /** Hal yang disukai dan hanya dinikmati sambil melakukan ini, mis. "mendengar podcast". */
  pair?: string;
  /** Versi kecil sekitar dua menit untuk hari sibuk, mis. "baca 1 halaman". */
  mini?: string;
  /** Identitas yang didukung kebiasaan ini, tanpa kata "Saya": "orang yang rajin membaca". */
  identity?: string;
  /** Dijeda sampai dan termasuk tanggal ini; hari-harinya ditandai dilewati. */
  pausedUntil?: DateKey;
  /** Tantangan: jumlah hari target sejak startDate, mis. 30. */
  goalDays?: number;
  /** Target sebelumnya, urut dari yang terlama. Hari lama tetap dinilai dengan target saat itu. */
  past?: PastTarget[];
  /** Terakhir kali saran naik atau turun target dijawab. */
  tunedAt?: DateKey;
  /** Isi progres otomatis dari Health Connect (Android). Satuan mengikuti sumbernya. */
  health?: HealthSource;
  /** Jumlah yang ditambahkan sekali ketuk, mis. 250 (ml). Tanpa ini dipilihkan dari besarnya target. */
  step?: number;
  /** Sasaran total jangka panjang, mis. 1.000 km sampai akhir tahun. */
  aim?: Aim;
  /** Langkah di dalam kebiasaan. `target` selalu sama dengan jumlahnya, dan nilai hari itu = langkah yang dicentang. */
  steps?: HabitStep[];
  /** Salat lima waktu: langkahnya tetap (Subuh sampai Isya) dan pengingatnya mengikuti jadwal salat kota pengguna. */
  salat?: boolean;
  /** Hari terakhir kebiasaan ini berlaku (mis. akhir Ramadan). Sesudahnya tidak terjadwal lagi. */
  endDate?: DateKey;
  /** Peran di mode Ramadan. */
  role?: HabitRole;
  /** Terakhir kali saran jam pengingat dijawab. */
  timeAskedAt?: DateKey;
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
  /** Langkah yang dicentang, sebagai bit menurut HabitStep.k. Tanpa ini, `value` langkah pertama dianggap dicentang. */
  ticks?: number;
  /** Foto pada catatan hari itu: id gambar di penyimpanan foto. */
  photo?: string;
  /** Hanya di permintaan sinkron: `ticks` terakhir yang diketahui server, supaya centang dari dua perangkat digabung. */
  baseTicks?: number;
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

/** Tinjauan bulanan: satu record per bulan, id 'YYYY-MM'. */
export interface Review extends SyncFields {
  /** Yang berjalan baik. */
  good: string;
  /** Yang belum berjalan. */
  hard: string;
  /** Yang akan diubah bulan depan. */
  change: string;
}

export type Rating = 'good' | 'neutral' | 'bad';

/** Satu baris kartu skor: kegiatan sehari-hari yang dinilai, belum tentu dilacak. */
export interface ScoreItem extends SyncFields {
  text: string;
  rating: Rating;
  sortOrder: number;
}

export type RepeatUnit = 'day' | 'weekday' | 'week' | 'month' | 'year';

/** Pola tugas berulang. `from` menetapkan harinya, jadi tanggal 31 kembali ke 31 setelah Februari. */
export interface TaskRepeat {
  every: RepeatUnit;
  from: DateKey;
}

export interface TaskStep {
  text: string;
  done: boolean;
}

/** Tugas. Tidak dihitung dalam persentase kebiasaan. */
export interface Task extends SyncFields {
  text: string;
  /** Tanggal dijadwalkan. Bila lewat dan belum selesai, tampil di hari ini. */
  date: DateKey;
  /** Jam pengingat HH:MM pada `date`. */
  time?: string;
  /** Tanggal diselesaikan. */
  doneOn?: DateKey;
  /** Setelah selesai, giliran berikutnya dibuat sebagai tugas baru (id: akar~tanggal). */
  repeat?: TaskRepeat;
  /** Langkah-langkah kecil di dalam tugas. */
  steps?: TaskStep[];
  createdAt: number;
}

/** Catatan satu hari, terpisah dari catatan per kebiasaan; id = tanggalnya. */
export interface DayNote extends SyncFields {
  note: string;
  /** Suasana hati 1–5. */
  mood?: number;
  photo?: string;
}

/** Angka yang dipantau naik turunnya (berat badan, tabungan, jam tidur). Bukan kebiasaan: tidak ada selesai atau belum. */
export interface Metric extends SyncFields {
  name: string;
  unit: string;
  icon: string;
  color: string;
  /** Angka yang dituju. */
  goal?: number;
  sortOrder: number;
}

/** Satu catatan angka per hari; id = metricId:tanggal. */
export interface Point extends SyncFields {
  metricId: string;
  date: DateKey;
  value: number;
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
  reviews?: Review[];
  scores?: ScoreItem[];
  tasks?: Task[];
  days?: DayNote[];
  metrics?: Metric[];
  points?: Point[];
}

export interface SyncResponse {
  cursor: number;
  /** Token baru bila yang dipakai sudah lebih dari sehari (sejak v1.14.3). */
  token?: string;
  habits: Habit[];
  checkins: CheckIn[];
  categories: Category[];
  prefs: PrefsDoc[];
  /** Tidak ada di server lama (reviews/scores sebelum v1.11, tasks/days sebelum v1.12, metrics/points sebelum v1.21): klien menahan record jenis ini sampai server diperbarui. */
  reviews?: Review[];
  scores?: ScoreItem[];
  tasks?: Task[];
  days?: DayNote[];
  metrics?: Metric[];
  points?: Point[];
}

/** Isi file cadangan / titik pemulihan. */
export interface BackupData {
  habits: Habit[];
  checkins: CheckIn[];
  categories?: Category[];
  prefs?: PrefsDoc[];
  reviews?: Review[];
  scores?: ScoreItem[];
  tasks?: Task[];
  days?: DayNote[];
  metrics?: Metric[];
  points?: Point[];
}

export const TIME_OF_DAY_ORDER: TimeOfDay[] = ['morning', 'afternoon', 'evening', 'anytime'];
