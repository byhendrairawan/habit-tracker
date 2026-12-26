import { addDays, diffDays, isValidKey } from './dates';
import { SKIP_VALUE, checkInId, isAvoid, targetOn } from './schedule';
import type { CheckIn, Frequency, Habit, HabitKind } from './types';

/** Kebiasaan hasil baca file impor (belum punya id). */
export interface ImportedHabit {
  key: string;
  name: string;
  target: number;
  unit: string;
  frequency: Frequency;
  kind: HabitKind;
  archived: boolean;
  color?: string;
  category?: string;
}

export type ImportValue = number | 'done' | 'skip';

export interface ImportedEntry {
  key: string;
  date: string;
  value: ImportValue;
  note?: string;
  mood?: number;
  /** Hari itu diselesaikan lewat versi kecil. */
  mini?: boolean;
}

export interface ImportResult {
  source: 'loop' | 'csv';
  habits: ImportedHabit[];
  entries: ImportedEntry[];
}

/* ---------------- CSV ---------------- */

/** Pembaca CSV sederhana (RFC 4180): kutip ganda, koma/titik koma/tab otomatis. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => first.split(ch).length - 1;
  const delim = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0]!;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (q) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** Batas yang sama dengan validasi: di atas ini record ditolak server dan tidak pernah tersinkron. */
const MAX_TARGET = 100_000;
const MAX_VALUE = 1_000_000;

/** Ekspor CSV memberi tanda petik di depan teks seperti "-5 menit" supaya tidak dibaca sebagai rumus. */
const unquote = (s: string) => s.replace(/^'(?=[=+\-@\t\r])/, '');

const norm = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
// i18n-off
const DONE_WORDS = new Set(['x', 'v', '✓', '✔', 'y', 'ya', 'yes', 'true', 'selesai', 'done', 'yes manual', 'sudah']);
const SKIP_WORDS = new Set(['skip', 'dilewati', 'lewati', 'skipped']);
const EMPTY_WORDS = new Set(['', 'no', 'tidak', 'false', 'unknown', 'yes auto', '-', 'n', 'belum']);
const DATE_COLS = ['tanggal', 'date', 'day', 'hari', 'tgl'];
// i18n-on

/** Tanggal dari berbagai format umum: 2025-01-31, 31/01/2025, 31-01-2025, 2025/01/31. */
export function parseDate(s: string): string | null {
  const t = s.trim();
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(t);
  let k: string | null = null;
  if (m) k = `${m[1]}-${m[2]!.padStart(2, '0')}-${m[3]!.padStart(2, '0')}`;
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(t))) k = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
  // Tahun salah ketik (1025, 0202) membuat riwayat ratusan tahun yang harus dihitung setiap kali layar digambar.
  return k && k >= '1990' && isValidKey(k) ? k : null;
}

function parseValue(raw: string): ImportValue | null {
  const v = norm(raw);
  if (DONE_WORDS.has(v)) return 'done';
  if (SKIP_WORDS.has(v)) return 'skip';
  if (EMPTY_WORDS.has(v)) return null;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_VALUE) : null;
}

const findCol = (head: string[], names: string[]) => head.findIndex((h) => names.includes(norm(h)));

/**
 * CSV umum. Dua bentuk didukung:
 * - panjang: satu baris per tanggal per kebiasaan (kolom tanggal, kebiasaan, nilai; termasuk ekspor CSV aplikasi ini);
 * - lebar: kolom tanggal lalu satu kolom per kebiasaan (mis. Checkmarks.csv dari Loop).
 */
export function parseGenericCsv(text: string): ImportResult {
  const rows = parseCsv(text);
  const head = rows[0] ?? [];
  const iDate = findCol(head, DATE_COLS);
  if (iDate < 0) throw new Error('Kolom tanggal tidak ditemukan (beri judul "tanggal" atau "date").');
  const iHabit = findCol(head, ['kebiasaan', 'habit', 'name', 'nama', 'habit name']);
  const habits = new Map<string, ImportedHabit>();
  const entries: ImportedEntry[] = [];
  /** Baris terbaru per kebiasaan: targetnya yang berlaku sekarang, bukan target pada baris pertama. */
  const newest = new Map<string, string>();
  const habitFor = (name: string, extra: Partial<ImportedHabit> = {}) => {
    const key = name.trim().toLowerCase();
    let h = habits.get(key);
    if (!h) {
      h = { key, name: name.trim().slice(0, 80), target: 1, unit: 'kali', frequency: { kind: 'daily' }, kind: 'build', archived: false, ...extra };
      habits.set(key, h);
    }
    return h;
  };

  if (iHabit >= 0) {
    const iVal = findCol(head, ['nilai', 'value', 'jumlah', 'count', 'progress', 'progres']);
    const iTarget = findCol(head, ['target']);
    const iUnit = findCol(head, ['satuan', 'unit']);
    const iCat = findCol(head, ['kategori', 'category']);
    const iKind = findCol(head, ['jenis', 'type', 'kind']);
    const iStatus = findCol(head, ['status']);
    const iMood = findCol(head, ['suasana hati', 'mood']);
    const iNote = findCol(head, ['catatan', 'note', 'notes']);
    for (const r of rows.slice(1)) {
      const date = parseDate(r[iDate] ?? '');
      const name = unquote((r[iHabit] ?? '').trim());
      if (!date || !name) continue;
      const target = Number((r[iTarget] ?? '').replace(',', '.'));
      const avoid = /hindar|avoid/.test(norm(r[iKind] ?? ''));
      const h = habitFor(name, {
        ...(target > 0 && { target: Math.min(target, MAX_TARGET) }),
        ...(iUnit >= 0 && r[iUnit]?.trim() && { unit: unquote(r[iUnit]!.trim()).slice(0, 24) }),
        ...(iCat >= 0 && r[iCat]?.trim() && { category: unquote(r[iCat]!.trim()).slice(0, 24) }),
        ...(avoid && { kind: 'avoid' as const }),
      });
      if (target > 0 && date >= (newest.get(h.key) ?? '')) {
        h.target = Math.min(target, MAX_TARGET);
        newest.set(h.key, date);
      }
      const status = norm(r[iStatus] ?? '');
      const value: ImportValue | null = SKIP_WORDS.has(status) ? 'skip' : iVal >= 0 ? parseValue(r[iVal] ?? '') : 'done';
      const note = iNote >= 0 ? unquote((r[iNote] ?? '').trim()).slice(0, 280) : '';
      const mood = Math.round(Number(r[iMood] ?? ''));
      const mini = status === 'versi kecil';
      if (value === null && !note && !mini) continue;
      entries.push({ key: h.key, date, value: value ?? 0, ...(mini && { mini }), ...(note && { note }), ...(mood >= 1 && mood <= 5 && { mood }) });
    }
  } else {
    const cols = head.map((h, i) => ({ i, name: h.trim() })).filter((c) => c.i !== iDate && c.name);
    if (!cols.length) throw new Error('Tidak ada kolom kebiasaan.');
    for (const c of cols) habitFor(c.name);
    for (const r of rows.slice(1)) {
      const date = parseDate(r[iDate] ?? '');
      if (!date) continue;
      for (const c of cols) {
        const raw = r[c.i] ?? '';
        const v = /^[A-Z_]+$/.test(raw.trim()) ? parseLoopValue(raw, false) : parseValue(raw);
        if (v !== null) entries.push({ key: c.name.toLowerCase(), date, value: v });
      }
    }
  }
  return { source: 'csv', habits: [...habits.values()], entries };
}

/* ---------------- Loop Habit Tracker ---------------- */

/** Nilai Loop: YES_MANUAL/2 = selesai, SKIP/3 = dilewati, YES_AUTO/1, NO/0, UNKNOWN/-1 = kosong. Angka kebiasaan numerik ×1000. */
function parseLoopValue(raw: string, numerical: boolean): ImportValue | null {
  const v = raw.trim().toUpperCase();
  if (v === 'YES_MANUAL') return 'done';
  if (v === 'SKIP') return 'skip';
  if (['YES_AUTO', 'NO', 'UNKNOWN', ''].includes(v)) return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  if (numerical) return n > 0 ? Math.min(Math.round(n) / 1000, MAX_VALUE) : null;
  return n === 2 ? 'done' : n === 3 ? 'skip' : null;
}

function loopFrequency(num: number, den: number): Frequency {
  if (!(num > 0 && den > 0) || num >= den) return { kind: 'daily' };
  if (den === 7) return { kind: 'perWeek', times: Math.min(6, num) };
  if (num === 1 && den >= 2 && den <= 60) return { kind: 'everyN', every: den };
  if (den >= 28 && den <= 31) return { kind: 'perMonth', times: Math.min(31, num) };
  return { kind: 'perWeek', times: Math.max(1, Math.min(6, Math.round((num / den) * 7))) };
}

/**
 * Ekspor ZIP Loop Habit Tracker: Habits.csv + folder "001 Nama/Checkmarks.csv" (Date,Value,Notes),
 * atau hanya Checkmarks.csv gabungan. `files` = nama file di ZIP -> isi teks.
 */
export function parseLoopExport(files: Record<string, string>): ImportResult {
  const name = (p: string) => p.replace(/\\/g, '/').split('/').pop()!;
  const habitsCsv = Object.entries(files).find(([p]) => name(p) === 'Habits.csv' && !p.replace(/\\/g, '/').includes('/'))?.[1]
    ?? Object.entries(files).find(([p]) => name(p) === 'Habits.csv')?.[1];
  if (!habitsCsv) throw new Error('Habits.csv tidak ada di file ZIP. Pastikan memakai "Ekspor sebagai CSV" dari Loop.');
  const rows = parseCsv(habitsCsv);
  const head = rows[0] ?? [];
  const col = (n: string) => head.findIndex((h) => h.trim().toLowerCase() === n.toLowerCase());
  const iPos = col('Position'), iName = col('Name'), iType = col('Type'), iNum = col('FrequencyNumerator'), iDen = col('FrequencyDenominator');
  const iRep = col('NumRepetitions'), iInt = col('Interval'), iColor = col('Color'), iUnit = col('Unit'), iTarget = col('Target Value');
  const iArch = col('Archived?'), iCat = col('Category');
  const habits: (ImportedHabit & { pos: string; numerical: boolean })[] = [];
  for (const r of rows.slice(1)) {
    const nm = (r[iName] ?? '').trim();
    if (!nm) continue;
    const numerical = /NUMERICAL/i.test(r[iType] ?? '');
    const num = Number(r[iNum >= 0 ? iNum : iRep] ?? 1);
    const den = Number(r[iDen >= 0 ? iDen : iInt] ?? 1);
    const target = Number((r[iTarget] ?? '').replace(',', '.'));
    const color = (r[iColor] ?? '').trim();
    habits.push({
      key: `loop:${r[iPos] ?? habits.length + 1}`, pos: (r[iPos] ?? '').trim(), numerical,
      name: nm.slice(0, 80), kind: 'build', archived: /true/i.test(r[iArch] ?? ''),
      frequency: loopFrequency(num, den),
      target: numerical && target > 0 ? Math.min(target, MAX_TARGET) : 1,
      unit: numerical && (r[iUnit] ?? '').trim() ? r[iUnit]!.trim().slice(0, 24) : 'kali',
      ...(/^#[0-9a-f]{6}$/i.test(color) && { color: color.toLowerCase() }),
      ...((r[iCat] ?? '').trim() && { category: r[iCat]!.trim().slice(0, 24) }),
    });
  }
  const entries: ImportedEntry[] = [];
  const perHabit = Object.entries(files).filter(([p]) => /(^|\/)(\d{3}) [^/]*\/Checkmarks\.csv$/.test(p.replace(/\\/g, '/')));
  if (perHabit.length) {
    for (const [p, text] of perHabit) {
      const pos = /(^|\/)(\d{3}) [^/]*\/Checkmarks\.csv$/.exec(p.replace(/\\/g, '/'))![2]!;
      const h = habits.find((x) => x.pos === pos);
      if (!h) continue;
      for (const r of parseCsv(text).slice(1)) {
        const date = parseDate(r[0] ?? '');
        const v = parseLoopValue(r[1] ?? '', h.numerical);
        const note = (r[2] ?? '').trim().slice(0, 280);
        if (!date || (v === null && !note)) continue;
        entries.push({ key: h.key, date, value: v ?? 0, ...(note && { note }) });
      }
    }
  } else {
    const root = Object.entries(files).find(([p]) => name(p) === 'Checkmarks.csv')?.[1];
    if (root) {
      const rs = parseCsv(root);
      const hd = rs[0] ?? [];
      for (const r of rs.slice(1)) {
        const date = parseDate(r[0] ?? '');
        if (!date) continue;
        hd.forEach((hn, i) => {
          if (i === 0 || !hn.trim()) return;
          const h = habits.find((x) => x.name === hn.trim());
          const v = h ? parseLoopValue(r[i] ?? '', h.numerical) : null;
          if (h && v !== null) entries.push({ key: h.key, date, value: v });
        });
      }
    }
  }
  return { source: 'loop', habits: habits.map(({ pos: _p, numerical: _n, ...h }) => h), entries };
}

/* ---------------- Ke record aplikasi ---------------- */

export interface BuildImportOptions {
  existing: Habit[];
  existingCheckins: Record<string, CheckIn>;
  uid: () => string;
  now: number;
  todayKey: string;
  iconFor: (name: string) => string;
  colorFor: (i: number, hint?: string) => string;
}

/**
 * Majukan tanggal mulai kebiasaan yang sudah ada bila riwayat yang diimpor lebih lama; tanpa ini riwayatnya tidak tampil.
 * Tantangan dihitung dari tanggal mulai, jadi tidak digeser; jadwal "setiap N hari" digeser dengan kelipatannya.
 */
function startingBy(h: Habit, first: string | undefined, now: number): Habit {
  if (!first || first >= h.startDate || h.goalDays) return h;
  const every = h.frequency.kind === 'everyN' ? h.frequency.every : 1;
  const back = Math.ceil(diffDays(h.startDate, first) / every) * every;
  return { ...h, startDate: addDays(h.startDate, -back), updatedAt: Math.max(now, h.updatedAt + 1) };
}

/**
 * Ubah hasil baca menjadi Habit + CheckIn. Kebiasaan dengan nama sama dipakai ulang.
 * Nilai yang sudah ada tidak diturunkan (impor hanya menambah).
 */
export function buildImport(r: ImportResult, o: BuildImportOptions) {
  const byName = new Map(o.existing.filter((h) => !h.deleted).map((h) => [h.name.trim().toLowerCase(), h]));
  const firstDate = new Map<string, string>();
  for (const e of r.entries) if (!firstDate.has(e.key) || e.date < firstDate.get(e.key)!) firstDate.set(e.key, e.date);
  const maxOrder = Math.max(-1, ...o.existing.map((h) => h.sortOrder));
  const made = new Map<string, Habit>();
  let matched = 0;
  const idOf = new Map<string, Habit>();
  r.habits.forEach((ih, i) => {
    const ex = byName.get(ih.name.toLowerCase());
    if (ex) {
      matched++;
      const h = startingBy(ex, firstDate.get(ih.key), o.now);
      if (h !== ex) {
        made.set(h.id, h);
        // Dua kebiasaan di file bisa bernama sama: yang kedua melanjutkan dari hasil yang pertama.
        byName.set(ih.name.toLowerCase(), h);
      }
      idOf.set(ih.key, h);
      return;
    }
    const h: Habit = {
      id: o.uid(), name: ih.name, icon: o.iconFor(ih.name), color: o.colorFor(i, ih.color), frequency: ih.frequency,
      target: ih.target, unit: ih.unit, timeOfDay: 'anytime', reminder: null, archived: ih.archived, sortOrder: maxOrder + 1 + i,
      startDate: firstDate.get(ih.key) ?? o.todayKey, createdAt: o.now, updatedAt: o.now, deleted: false,
      ...(ih.kind === 'avoid' && { kind: 'avoid' as const }),
      ...(ih.category && { category: ih.category }),
    };
    made.set(h.id, h);
    idOf.set(ih.key, h);
  });
  const checkins = new Map<string, CheckIn>();
  let skipped = 0;
  for (const e of r.entries) {
    const h = idOf.get(e.key);
    if (!h || e.date > o.todayKey) {
      skipped++;
      continue;
    }
    const id = checkInId(h.id, e.date);
    const value = e.value === 'done' ? targetOn(h, e.date) : e.value === 'skip' ? SKIP_VALUE : e.value;
    const prev = checkins.get(id) ?? o.existingCheckins[id];
    const prevLive = prev && !prev.deleted ? prev : undefined;
    const nextValue = prevLive && prevLive.value >= value ? prevLive.value : value;
    const note = e.note || prevLive?.note;
    const mood = e.mood || prevLive?.mood;
    const mini = nextValue >= 0 && !!(e.mini || prevLive?.mini) && !isAvoid(h) && h.frequency.kind !== 'weeklyTotal';
    if (prevLive && mini === !!prevLive.mini && nextValue === prevLive.value && note === prevLive.note && mood === prevLive.mood) continue;
    checkins.set(id, {
      id, habitId: h.id, date: e.date, value: nextValue, updatedAt: Math.max(o.now, (prev?.updatedAt ?? 0) + 1), deleted: nextValue === 0 && !note && !mood && !mini,
      ...(note && { note }), ...(mood && { mood }), ...(mini && { mini }),
    });
  }
  const habits = [...made.values()];
  const known = new Set(o.existing.map((h) => h.id));
  return { habits, created: habits.filter((h) => !known.has(h.id)).length, checkins: [...checkins.values()], matched, skipped };
}
