import { type Frequency, type Habit, type TimeOfDay, today, validateHabit } from '@habit/core';
import { type FormEvent, useState } from 'react';
import { toast } from '../lib/toast';
import { DAY_SHORT, TIME_LABEL, WEEK_ORDER } from '../lib/format';
import { type HabitInput, actions } from '../lib/store';
import { Glyph, HABIT_GLYPHS, HABIT_GLYPH_KEYS, HabitTile, habitGlyphKey } from './Glyph';
import { Modal } from './Modal';

export const ICONS = HABIT_GLYPH_KEYS;
/** Palet permata: zamrud, safir, kecubung, garnet, tembaga, emas, toska, batu tulis. */
export const COLORS = ['#1e6b47', '#2f6fb0', '#6d55c7', '#c2415d', '#cf6a2c', '#b7802f', '#14857a', '#56657a'];
const COLOR_NAME: Record<string, string> = { '#1e6b47': 'zamrud', '#2f6fb0': 'safir', '#6d55c7': 'kecubung', '#c2415d': 'garnet', '#cf6a2c': 'tembaga', '#b7802f': 'emas', '#14857a': 'toska', '#56657a': 'batu tulis' };

export const TEMPLATES: HabitInput[] = [
  { name: 'Minum air', icon: 'water', color: '#2f6fb0', frequency: { kind: 'daily' }, target: 8, unit: 'gelas', timeOfDay: 'anytime', reminder: null, startDate: '' },
  { name: 'Meditasi', icon: 'meditate', color: '#1e6b47', frequency: { kind: 'daily' }, target: 10, unit: 'menit', timeOfDay: 'morning', reminder: '06:30', startDate: '' },
  { name: 'Olahraga', icon: 'strength', color: '#cf6a2c', frequency: { kind: 'weekdays', days: [1, 3, 5] }, target: 1, unit: 'kali', timeOfDay: 'morning', reminder: '07:00', startDate: '' },
  { name: 'Membaca', icon: 'read', color: '#6d55c7', frequency: { kind: 'daily' }, target: 10, unit: 'halaman', timeOfDay: 'evening', reminder: '20:00', startDate: '' },
  { name: 'Jalan kaki', icon: 'walk', color: '#14857a', frequency: { kind: 'perWeek', times: 3 }, target: 20, unit: 'menit', timeOfDay: 'afternoon', reminder: null, startDate: '' },
];

type FreqKind = Frequency['kind'];

/** Kata kunci nama -> ikon, untuk menyarankan ikon otomatis saat mengetik nama. */
const ICON_HINTS: [string, string[]][] = [
  ['water', ['minum', 'air', 'water']],
  ['meditate', ['meditasi', 'napas', 'nafas', 'yoga', 'mindful']],
  ['run', ['lari', 'jogging', 'run']],
  ['swim', ['renang', 'berenang', 'swim']],
  ['bike', ['sepeda', 'gowes', 'bike']],
  ['walk', ['jalan', 'langkah', 'walk']],
  ['strength', ['olahraga', 'gym', 'angkat', 'push', 'workout', 'fitness', 'latihan', 'plank']],
  ['read', ['baca', 'membaca', 'buku', 'read']],
  ['nutrition', ['makan', 'sayur', 'buah', 'diet', 'sarapan']],
  ['sleep', ['tidur', 'sleep', 'istirahat']],
  ['journal', ['jurnal', 'menulis', 'tulis', 'catat', 'diary']],
  ['music', ['musik', 'gitar', 'piano', 'nyanyi']],
  ['clean', ['bersih', 'beres', 'rapi', 'cuci']],
  ['vitamin', ['vitamin', 'obat', 'suplemen', 'pil']],
  ['gratitude', ['syukur', 'bersyukur', 'terima kasih']],
  ['pray', ['sholat', 'salat', 'shalat', 'doa', 'ngaji', 'mengaji', 'ibadah', 'quran', 'dzikir']],
  ['grow', ['tanam', 'siram', 'kebun']],
  ['detox', ['hp', 'gawai', 'sosmed', 'medsos', 'layar']],
  ['learn', ['belajar', 'kursus', 'study']],
  ['save', ['tabung', 'nabung', 'menabung', 'uang', 'hemat']],
  ['dental', ['gigi', 'sikat', 'floss']],
  ['tea', ['teh', 'kopi']],
  ['code', ['koding', 'coding', 'program', 'kode']],
  ['language', ['bahasa', 'inggris', 'english', 'kosakata', 'arab']],
  ['art', ['gambar', 'lukis', 'seni', 'desain', 'sketsa']],
  ['sun', ['bangun', 'matahari', 'jemur']],
  ['smile', ['senyum', 'mood']],
];

export function suggestIcon(name: string): string | null {
  const n = name.toLowerCase();
  for (const [icon, words] of ICON_HINTS) if (words.some((w) => new RegExp(`(^|[^a-z])${w}`).test(n))) return icon;
  return null;
}

/** Jumlah ikon yang tampil sebelum "Semua ikon" dibuka. */
const ICON_PEEK = 12;

export function HabitForm({ habit, onClose }: { habit?: Habit; onClose: () => void }) {
  const [name, setName] = useState(habit?.name ?? '');
  const [icon, setIcon] = useState(habit ? habitGlyphKey(habit.icon) ?? habit.icon : 'check');
  const [color, setColor] = useState(habit?.color ?? COLORS[0]!);
  const [kind, setKind] = useState<FreqKind>(habit?.frequency.kind ?? 'daily');
  const [days, setDays] = useState<number[]>(habit?.frequency.kind === 'weekdays' ? habit.frequency.days : [1, 2, 3, 4, 5]);
  const [times, setTimes] = useState(habit?.frequency.kind === 'perWeek' ? habit.frequency.times : 3);
  const [target, setTarget] = useState(String(habit?.target ?? 1));
  const [unit, setUnit] = useState(habit?.unit ?? 'kali');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(habit?.timeOfDay ?? 'anytime');
  const [reminder, setReminder] = useState(habit?.reminder ?? '');
  const [startDate, setStartDate] = useState(habit?.startDate ?? today());
  const [error, setError] = useState<string | null>(null);
  const [iconTouched, setIconTouched] = useState(!!habit);
  const [allIcons, setAllIcons] = useState(false);
  const [more, setMore] = useState(!!habit);

  const frequency: Frequency = kind === 'daily' ? { kind } : kind === 'weekdays' ? { kind, days: [...days].sort() } : { kind, times };

  const onName = (v: string) => {
    setName(v);
    if (!iconTouched) setIcon(suggestIcon(v) ?? 'check');
  };
  const pickIcon = (i: string) => { setIcon(i); setIconTouched(true); };
  const peek = ICONS.slice(0, ICON_PEEK);
  const shownIcons = allIcons ? ICONS : peek.includes(icon) ? peek : [...peek.slice(0, ICON_PEEK - 1), icon];

  const applyTemplate = (t: HabitInput) => {
    setIconTouched(true);
    setName(t.name); setIcon(t.icon); setColor(t.color); setKind(t.frequency.kind);
    if (t.frequency.kind === 'weekdays') setDays(t.frequency.days);
    if (t.frequency.kind === 'perWeek') setTimes(t.frequency.times);
    setTarget(String(t.target)); setUnit(t.unit); setTimeOfDay(t.timeOfDay); setReminder(t.reminder ?? '');
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const input: HabitInput = { name: name.trim(), icon, color, frequency, target: Number(target), unit: unit.trim() || 'kali', timeOfDay, reminder: reminder || null, startDate };
    const probe = { ...input, id: 'x', archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted: false };
    const err = validateHabit(probe);
    if (err) {
      const msg: Record<string, string> = {
        name: 'Nama wajib diisi (maks. 80 karakter).', target: 'Target harus angka lebih dari 0.', 'frequency.days': 'Pilih minimal satu hari.',
        startDate: 'Tanggal mulai tidak valid.', reminder: 'Jam pengingat tidak valid.',
      };
      setError(msg[err] ?? `Data tidak valid (${err}).`);
      if (['target', 'startDate', 'reminder'].includes(err)) setMore(true);
      return;
    }
    if (habit) actions.updateHabit(habit.id, input);
    else actions.addHabit(input);
    onClose();
  };

  const footer = (
    <>
      {habit && (
        <button type="button" className="btn ghost danger-text" onClick={() => {
          actions.deleteHabit(habit.id);
          toast({ title: `${habit.name} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.updateHabit(habit.id, { deleted: false }) } });
          onClose();
        }}>Hapus</button>
      )}
      <span className="spacer" />
      <button type="button" className="btn ghost" onClick={onClose}>Batal</button>
      <button type="submit" form="habit-form" className="btn primary">{habit ? 'Simpan' : 'Tambah'}</button>
    </>
  );

  return (
    <Modal title={habit ? 'Ubah kebiasaan' : 'Kebiasaan baru'} onClose={onClose} footer={footer}>
      <form id="habit-form" className="form" onSubmit={submit} noValidate>
        <div className="name-row">
          <HabitTile icon={icon} color={color} size="lg" />
          <label className="field grow">
            <span>Nama</span>
            <input value={name} onChange={(e) => onName(e.target.value)} maxLength={80} placeholder="mis. Minum air" required enterKeyHint="done" />
          </label>
        </div>
        {!habit && !name && (
          <div className="templates" aria-label="Templat cepat">
            <span className="muted small templates-label">Atau mulai dari templat</span>
            {TEMPLATES.map((t) => (
              <button type="button" key={t.name} className="chip" onClick={() => applyTemplate(t)}><HabitTile icon={t.icon} color={t.color} size="sm" /> {t.name}</button>
            ))}
          </div>
        )}
        <fieldset className="field">
          <legend>Ikon <span className="muted small">· {HABIT_GLYPHS[icon]?.label ?? 'Ikon khusus'}{!iconTouched && name && suggestIcon(name) ? ' (disarankan)' : ''}</span></legend>
          <div className="icon-grid" style={{ ['--pick' as string]: color }}>
            {shownIcons.map((i) => (
              <button type="button" key={i} className={`icon-pick${i === icon ? ' on' : ''}`} onClick={() => pickIcon(i)} aria-pressed={i === icon} aria-label={`Ikon ${HABIT_GLYPHS[i]!.label}`} title={HABIT_GLYPHS[i]!.label}>
                <Glyph name={i} size={22} />
              </button>
            ))}
          </div>
          <button type="button" className="link small-link" onClick={() => setAllIcons((v) => !v)} aria-expanded={allIcons}>{allIcons ? 'Tampilkan lebih sedikit' : `Semua ikon (${ICONS.length})`}</button>
        </fieldset>
        <fieldset className="field">
          <legend>Warna <span className="muted small">· {COLOR_NAME[color] ?? 'warna khusus'}</span></legend>
          <div className="swatches">
            {COLORS.map((c) => (
              <button type="button" key={c} className={`swatch${c === color ? ' on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-pressed={c === color} aria-label={`Warna ${COLOR_NAME[c]}`} />
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Frekuensi</legend>
          <div className="segmented">
            {([['daily', 'Setiap hari'], ['weekdays', 'Hari tertentu'], ['perWeek', 'X kali/minggu']] as [FreqKind, string][]).map(([k, l]) => (
              <button type="button" key={k} className={kind === k ? 'on' : ''} aria-pressed={kind === k} onClick={() => setKind(k)}>{l}</button>
            ))}
          </div>
          {kind === 'weekdays' && (
            <div className="weekday-pick">
              {WEEK_ORDER.map((d) => (
                <button type="button" key={d} className={days.includes(d) ? 'on' : ''} aria-pressed={days.includes(d)} onClick={() => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))}>{DAY_SHORT[d]}</button>
              ))}
            </div>
          )}
          {kind === 'perWeek' && (
            <label className="inline">
              <input type="number" min={1} max={7} value={times} onChange={(e) => setTimes(Math.max(1, Math.min(7, Number(e.target.value) || 1)))} /> kali per minggu
            </label>
          )}
        </fieldset>
        <fieldset className="field">
          <legend>Waktu</legend>
          <div className="segmented">
            {(Object.keys(TIME_LABEL) as TimeOfDay[]).map((t) => (
              <button type="button" key={t} className={timeOfDay === t ? 'on' : ''} aria-pressed={timeOfDay === t} onClick={() => setTimeOfDay(t)}>{TIME_LABEL[t]}</button>
            ))}
          </div>
        </fieldset>
        <details className="more" open={more} onToggle={(e) => setMore((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>
            <span>Opsi lain</span>
            <span className="muted small">Target {target || '–'} {unit || 'kali'}{reminder ? ` · pengingat ${reminder}` : ''}</span>
          </summary>
          <div className="row-2">
            <label className="field">
              <span>Target per hari</span>
              <input type="number" min={1} step="any" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
            </label>
            <label className="field">
              <span>Satuan</span>
              <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} list="units" />
              <datalist id="units">{['kali', 'menit', 'gelas', 'halaman', 'langkah', 'km', 'jam'].map((u) => <option key={u} value={u} />)}</datalist>
            </label>
          </div>
          <div className="row-2">
            <label className="field">
              <span>Pengingat (opsional)</span>
              <input type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} />
            </label>
            <label className="field">
              <span>Mulai tanggal</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
          </div>
        </details>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
