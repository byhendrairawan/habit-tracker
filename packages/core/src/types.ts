/** Tanggal lokal dalam format YYYY-MM-DD. */
export type DateKey = string;

export type TimeOfDay = 'morning' | 'afternoon' | 'evening' | 'anytime';

export type Frequency =
  | { kind: 'daily' }
  /** Hari tertentu dalam seminggu, 0 = Minggu ... 6 = Sabtu. */
  | { kind: 'weekdays'; days: number[] }
  /** Fleksibel: N kali per minggu (minggu dimulai Senin). */
  | { kind: 'perWeek'; times: number };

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
  /** Jam pengingat HH:MM, atau null. */
  reminder: string | null;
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
}

export interface SyncRequest {
  cursor: number;
  habits: Habit[];
  checkins: CheckIn[];
}

export interface SyncResponse {
  cursor: number;
  habits: Habit[];
  checkins: CheckIn[];
}

export const TIME_OF_DAY_ORDER: TimeOfDay[] = ['morning', 'afternoon', 'evening', 'anytime'];
