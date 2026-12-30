import type { Category, Habit, HealthSource } from './types';

/**
 * Kategori bawaan. Id-nya tetap (bukan acak) dan updatedAt = 1, jadi setiap perangkat
 * memunculkan record yang sama tanpa bentrok; perubahan pengguna (nama, ikon, hapus)
 * selalu lebih baru sehingga menang saat sinkron.
 */
export const DEFAULT_CATEGORIES: Category[] = [
  ['kesehatan', 'Kesehatan', 'vitamin', '#c2415d'],
  ['kebugaran', 'Kebugaran', 'run', '#cf6a2c'],
  ['olahraga', 'Olahraga', 'strength', '#1e6b47'],
  ['pikiran', 'Pikiran', 'meditate', '#14857a'],
  ['belajar', 'Belajar', 'learn', '#6d55c7'],
  ['produktivitas', 'Produktivitas', 'target', '#2f6fb0'],
  ['keuangan', 'Keuangan', 'save', '#b7802f'],
  ['rumah', 'Rumah', 'clean', '#56657a'],
  ['sosial', 'Sosial', 'smile', '#d0662b'],
  ['rohani', 'Rohani', 'pray', '#1e6b47'],
].map(([id, name, icon, color], i) => ({
  id: `cat-${id}`, name: name!, icon: icon!, color: color!,
  // Olahraga menyusul setelah versi pertama: disisipkan di 1,5 supaya urutan yang sudah tersimpan tidak bergeser.
  sortOrder: i < 2 ? i : i === 2 ? 1.5 : i - 1, updatedAt: 1, deleted: false,
}));

// i18n-off
/** Nama bawaan dalam bahasa Inggris dianggap sama dengan yang Indonesia, supaya kategori tetap cocok setelah ganti bahasa. */
const SAME: Record<string, string> = { health: 'kesehatan', fitness: 'kebugaran', exercise: 'olahraga', mind: 'pikiran', study: 'belajar', productivity: 'produktivitas', finance: 'keuangan', home: 'rumah', social: 'sosial', spiritual: 'rohani' };
// i18n-on
export const catKey = (name: string) => {
  const k = name.trim().toLocaleLowerCase('id');
  return Object.hasOwn(SAME, k) ? SAME[k]! : k;
};
/** Nama kategori untuk ditampilkan: yang bawaan mengikuti bahasa tampilan. */
export const catName = (name: string) => DEFAULT_CATEGORIES.find((c) => catKey(c.name) === catKey(name))?.name ?? name;

/**
 * Kategori aktif, urut. Kategori bawaan yang belum pernah diubah mengalah pada kategori buatan pengguna
 * bernama sama, supaya bawaan yang datang belakangan (Olahraga) tidak tampil kembar.
 */
export function liveCategories(cats: Record<string, Category> | Category[]): Category[] {
  const live = Object.values(cats).filter((c) => !c.deleted);
  const own = new Set(live.filter((c) => c.updatedAt > 1).map((c) => catKey(c.name)));
  return live.filter((c) => c.updatedAt > 1 || !own.has(catKey(c.name))).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Kategori untuk nama kebiasaan; kategori teks lama tanpa record tetap tampil netral. */
export function categoryOf(name: string | undefined, cats: Category[]): Category | null {
  if (!name) return null;
  const k = catKey(name);
  return cats.find((c) => catKey(c.name) === k) ?? { id: `orphan:${k}`, name: name.trim(), icon: 'tag', color: '#56657a', sortOrder: 999, updatedAt: 0, deleted: false };
}

/** Nama-nama kategori yang dipakai kebiasaan, urut seperti daftar kategori lalu abjad. */
export function usedCategories(habits: Habit[], cats: Category[]): Category[] {
  const seen = new Map<string, Category>();
  for (const h of habits) {
    if (!h.category) continue;
    const c = categoryOf(h.category, cats)!;
    if (!seen.has(catKey(c.name))) seen.set(catKey(c.name), c);
  }
  return [...seen.values()].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
}

/** Satuan dan target bawaan per sumber Health Connect. */
export const HEALTH_INFO: Record<HealthSource, { label: string; unit: string; target: number; icon: string }> = {
  steps: { label: 'Langkah', unit: 'langkah', target: 8000, icon: 'walk' },
  distance: { label: 'Jarak', unit: 'km', target: 5, icon: 'run' },
  calories: { label: 'Kalori aktif', unit: 'kkal', target: 300, icon: 'strength' },
  sleep: { label: 'Tidur', unit: 'jam', target: 7, icon: 'sleep' },
  mindfulness: { label: 'Mindfulness', unit: 'menit', target: 10, icon: 'meditate' },
  exercise: { label: 'Olahraga', unit: 'menit', target: 30, icon: 'strength' },
};
