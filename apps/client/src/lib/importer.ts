import { type ImportResult, buildImport, parseGenericCsv, parseLoopExport, today } from '@habit/core';
import { SPORT_WORDS } from './ideas';
import { COLORS } from './templates';
import { actions, getState, uid } from './store';

/** Tebak ikon dari nama kebiasaan (impor dari aplikasi lain tidak membawa ikon kita). */
const ICON_WORDS: [RegExp, string][] = [
  [/air|water|minum|drink/i, 'water'], [/medit|napas|breath|mindful/i, 'meditate'], [/lari|run|jog/i, 'run'],
  [/gym|olahraga|workout|exercise|push|squat|angkat/i, 'strength'], [/baca|read|buku|book/i, 'read'], [/jalan|walk|langkah|step/i, 'walk'],
  [/sayur|buah|makan|eat|diet|fruit|veg/i, 'nutrition'], [/tidur|sleep|bangun|wake/i, 'sleep'], [/jurnal|journal|tulis|write|diary/i, 'journal'],
  [/musik|music|gitar|piano|guitar/i, 'music'], [/bersih|clean|rapi|tidy|cuci/i, 'clean'], [/vitamin|obat|pill|medic/i, 'vitamin'],
  [/syukur|grat/i, 'gratitude'], [/sholat|salat|doa|pray|ngaji|quran|ibadah|dzikir/i, 'pray'], [/tanam|siram|plant|garden/i, 'grow'],
  [/gawai|hp|phone|sosmed|social media|screen/i, 'detox'], [/belajar|study|learn|kursus|course/i, 'learn'], [/tabung|hemat|uang|save|money|budget/i, 'save'],
  [/gigi|floss|teeth|dental/i, 'dental'], [/sepeda|bike|cycl/i, 'bike'], [/teh|tea|kopi|coffee/i, 'tea'], [/kode|code|program/i, 'code'],
  [/bahasa|language|duolingo|english|inggris/i, 'language'], [/gambar|draw|art|lukis|paint/i, 'art'], [/renang|swim/i, 'swim'],
];
// Kata ini harus berdiri sendiri: "art" bukan bagian dari "start", "air" bukan bagian dari "chair".
const ALONE = /(?<=^|\|)(air|run|eat|hp|art|tea|teh)(?=\||$)/g;
const WHOLE = ICON_WORDS.map(([re, icon]) => [new RegExp(re.source.replace(ALONE, '\\b$1(?:s|n?ing)?\\b'), 'i'), icon] as const);
const SPORT_ICONS = SPORT_WORDS.map(([icon, words]) => [new RegExp(`(?:^|[^a-z])(?:${words.join('|')})`, 'i'), icon] as const);
export const guessIcon = (name: string) => SPORT_ICONS.find(([re]) => re.test(name))?.[1] ?? WHOLE.find(([re]) => re.test(name))?.[1] ?? 'target';

/** Baca file impor: ZIP cadangan Loop Habit Tracker, CSV (Loop/umum/ekspor kita). */
export async function readImportFile(file: File): Promise<ImportResult> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.zip')) {
    const { unzipSync, strFromU8 } = await import('fflate');
    const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => f.name.toLowerCase().endsWith('.csv') && f.originalSize < 20 * 1024 * 1024 });
    const files: Record<string, string> = {};
    for (const [name, data] of Object.entries(entries)) files[name] = strFromU8(data);
    if (!Object.keys(files).length) throw new Error('ZIP tidak berisi file CSV.');
    return parseLoopExport(files);
  }
  const text = await file.text();
  // Habits.csv dari Loop (tanpa zip) berisi daftar kebiasaan saja.
  if (/^\uFEFF?Position,Name,/i.test(text)) return parseLoopExport({ 'Habits.csv': text });
  return parseGenericCsv(text);
}

export function planImport(r: ImportResult) {
  const s = getState();
  return buildImport(r, {
    existing: Object.values(s.habits),
    existingCheckins: s.checkins,
    uid,
    now: Date.now(),
    todayKey: today(),
    iconFor: guessIcon,
    colorFor: (i, hint) => (hint && /^#[0-9a-f]{6}$/i.test(hint) ? hint : COLORS[i % COLORS.length]!),
  });
}

export function applyImport(plan: ReturnType<typeof planImport>) {
  return actions.importData({ habits: plan.habits, checkins: plan.checkins });
}
