import { type Frequency, HEALTH_INFO, type Habit, type HabitKind, type HealthSource, SALAT_STEPS, type TimeOfDay, buildSteps, catKey, liveCategories, remindersOf, supportsChallenge, today, validateHabit } from '@habit/core';
import { type FormEvent, useRef, useState } from 'react';
import { CategoryManager, CategoryPicker } from './Categories';
import { lazyPart } from '../lib/parts';
import { healthAvailable, requestHealth } from '../lib/health';
import { toast } from '../lib/toast';
import { COLOR_NAME, ideaSummary, cleanCue, cleanIdentity, cleanPair, cleanPlace, DAY_SHORT, TIME_LABEL, WEEK_ORDER, fmtNum, planSentence, shortDate } from '../lib/format';
import { keepSkips, stepFor } from '../lib/checkin';
import { type HabitInput, actions, getState, useStore } from '../lib/store';
import { ALL_IDEAS, type Idea, suggestIdeas } from '../lib/ideas';
import { COLORS, TEMPLATES } from '../lib/templates';
import { Glyph, HABIT_GLYPHS, HABIT_GLYPH_KEYS, HabitTile, habitGlyphKey } from './Glyph';
import { StepEditor, type StepRow } from './HabitSteps';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { NumberInput } from './NumberInput';
import { ReminderOff, enableReminders } from './ReminderOff';
import { SalatSettings, isSalatName } from './Salat';

const ExploreDialog = lazyPart(() => import('./ExploreDialog').then((m) => m.ExploreDialog));

export const ICONS = HABIT_GLYPH_KEYS;
type FreqKind = Frequency['kind'];
/** Kelompok di kontrol segmen; pilihan rinci ada di bawahnya. */
type FreqGroup = 'daily' | 'weekdays' | 'week' | 'other';
const GROUP_OF: Record<FreqKind, FreqGroup> = { daily: 'daily', weekdays: 'weekdays', perWeek: 'week', weeklyTotal: 'week', everyN: 'other', perMonth: 'other' };

const MAX_REMINDERS = 5;

/** Kata kunci nama -> ikon, untuk menyarankan ikon otomatis saat mengetik nama. */
// i18n-off
const ICON_HINTS: [string, string[]][] = [
  ['call', ['telepon', 'hubungi', 'telpon']],
  ['mosque', ['masjid', 'tahajud']],
  ['bed', ['kasur', 'seprai', 'tempat tidur']],
  ['laundry', ['cuci baju', 'mencuci baju', 'setrika', 'laundry']],
  ['trash', ['sampah']],
  ['dental', ['gigi', 'sikat', 'floss']],
  ['gift', ['sedekah', 'donasi', 'infak', 'zakat']],
  ['meal', ['puasa', 'sahur']],
  ['skincare', ['skincare', 'wajah', 'muka']],
  ['mail', ['email', 'surel']],
  ['camera', ['foto', 'memotret', 'potret']],
  ['headphones', ['podcast']],
  ['cart', ['belanja']],
  ['ball', ['futsal', 'bola', 'badminton', 'basket', 'tenis', 'voli']],
  ['stairs', ['tangga']],
  ['eye', ['mata']],
  ['pulse', ['tekanan darah', 'tensi', 'timbang']],
  ['wind', ['napas', 'nafas']],
  ['stretch', ['yoga', 'peregangan', 'pilates', 'stretching']],
  ['puzzle', ['catur', 'sudoku', 'teka']],
  ['smoke', ['rokok', 'merokok', 'vape']],
  ['sweet', ['gula', 'manis', 'permen', 'soda', 'ngemil']],
  ['cook', ['masak', 'memasak']],
  ['shower', ['mandi']],
  ['pet', ['kucing', 'anjing', 'hewan']],
  ['family', ['keluarga', 'orang tua', 'anak', 'istri', 'suami']],
  ['game', ['gim', 'game', 'ngegame']],
  ['water', ['minum', 'air', 'water']],
  ['meditate', ['meditasi', 'mindful']],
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
  ['tea', ['teh', 'kopi']],
  ['code', ['koding', 'coding', 'program', 'kode']],
  ['language', ['bahasa', 'inggris', 'english', 'kosakata', 'arab']],
  ['art', ['gambar', 'lukis', 'seni', 'desain', 'sketsa']],
  ['sun', ['bangun', 'matahari', 'jemur']],
  ['smile', ['senyum', 'mood']],
  ['home', ['rumah']],
];

// i18n-on

export function suggestIcon(name: string): string | null {
  const n = name.toLowerCase();
  for (const [icon, words] of ICON_HINTS) if (words.some((w) => new RegExp(`(^|[^a-z])${w}`).test(n))) return icon;
  return null;
}

/** Jumlah ikon yang tampil sebelum "Semua ikon" dibuka. */
const ICON_PEEK = 12;

/** Isian awal untuk kebiasaan baru, mis. dari kartu skor atau pustaka kegiatan. */
export type HabitPreset = Partial<HabitInput>;

export function HabitForm({ habit, preset, onAdded, onClose }: { habit?: Habit; preset?: HabitPreset; onAdded?: () => void; onClose: () => void }) {
  const from: HabitPreset | undefined = habit ?? preset;
  const [name, setName] = useState(from?.name ?? '');
  const [icon, setIcon] = useState(from?.icon ? habitGlyphKey(from.icon) ?? from.icon : suggestIcon(from?.name ?? '') ?? 'check');
  const [color, setColor] = useState(from?.color ?? COLORS[0]!);
  const [kind, setKind] = useState<FreqKind>(from?.frequency?.kind ?? 'daily');
  const [days, setDays] = useState<number[]>(from?.frequency?.kind === 'weekdays' ? from.frequency.days : [1, 2, 3, 4, 5]);
  const [times, setTimes] = useState(from?.frequency?.kind === 'perWeek' ? from.frequency.times : 3);
  const [monthTimes, setMonthTimes] = useState(from?.frequency?.kind === 'perMonth' ? from.frequency.times : 4);
  const [every, setEvery] = useState(from?.frequency?.kind === 'everyN' ? from.frequency.every : 2);
  const [habitKind, setHabitKind] = useState<HabitKind>(from?.kind ?? 'build');
  const [category, setCategory] = useState(from?.category ?? '');
  const picked = useRef<string | undefined>(undefined);
  const manage = () => {
    picked.current = liveCategories(getState().categories).find((c) => catKey(c.name) === catKey(category))?.id;
    setManaging(true);
  };
  /** Kategori terpilih yang diganti nama atau dihapus di pengelola ikut berubah di formulir ini. */
  const closeManager = () => {
    const c = picked.current ? getState().categories[picked.current] : undefined;
    if (c) setCategory(c.deleted ? '' : c.name);
    setManaging(false);
  };
  const [goalOn, setGoalOn] = useState(!!from?.goalDays);
  const [goalDays, setGoalDays] = useState(from?.goalDays ?? 30);
  const [target, setTarget] = useState(String(from?.target ?? 1));
  const [unit, setUnit] = useState(from?.unit ?? 'kali');
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(from?.timeOfDay ?? 'anytime');
  const [reminders, setReminders] = useState<string[]>(habit ? remindersOf(habit) : preset?.reminders ?? (preset?.reminder ? [preset.reminder] : []));
  const [startDate, setStartDate] = useState(from?.startDate || today());
  const [health, setHealth] = useState<HealthSource | ''>(from?.health ?? '');
  const [cue, setCue] = useState(from?.cue ?? '');
  const [place, setPlace] = useState(from?.place ?? '');
  const [pair, setPair] = useState(from?.pair ?? '');
  const [mini, setMini] = useState(from?.mini ?? '');
  const [identity, setIdentity] = useState(from?.identity ?? '');
  const [step, setStep] = useState(from?.step ? String(from.step) : '');
  const [steps, setSteps] = useState<StepRow[]>(from?.salat ? [] : from?.steps ?? []);
  const [draft, setDraft] = useState('');
  const [salat, setSalat] = useState(!!from?.salat);
  const [aimOn, setAimOn] = useState(!!from?.aim);
  const [aimTotal, setAimTotal] = useState(from?.aim ? String(from.aim.total) : '');
  const [aimBy, setAimBy] = useState(from?.aim?.by ?? '');
  const [managing, setManaging] = useState(false);
  const [explore, setExplore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [iconTouched, setIconTouched] = useState(!!from?.icon);
  const [allIcons, setAllIcons] = useState(false);
  const [more, setMore] = useState(!!habit || !!preset?.cue);

  const addReminder = () => {
    setReminders((cur) => [...cur, cur.length ? '20:00' : '07:00']);
    // Pengingat pertama di perangkat ini: minta izinnya sekarang. Bila sudah ada jam lain, pengingat memang sengaja dimatikan.
    const s = getState();
    const any = Object.values(s.habits).some((h) => !h.deleted && !h.archived && remindersOf(h).length > 0) || Object.values(s.tasks).some((x) => !x.deleted && !!x.time);
    if (!s.settings.reminders && !reminders.length && !any) void enableReminders();
  };

  const avoid = habitKind === 'avoid';
  const frequency: Frequency = avoid ? { kind: 'daily' }
    : kind === 'daily' ? { kind }
    : kind === 'weekdays' ? { kind, days: [...days].sort() }
    : kind === 'perWeek' ? { kind, times }
    : kind === 'perMonth' ? { kind, times: monthTimes }
    : kind === 'everyN' ? { kind, every }
    : { kind: 'weeklyTotal' };
  const canStep = !avoid && kind !== 'weeklyTotal' && !health;
  const perPrayer = salat && canStep && kind === 'daily';
  const offerSalat = canStep && kind === 'daily' && (salat || isSalatName(name));
  const stepList = perPrayer ? SALAT_STEPS : canStep ? buildSteps(draft.trim() ? [...steps, { text: draft }] : steps) : [];
  const stepped = stepList.length > 0;
  const multi = !avoid && !stepped && Number(target) > 1;
  const canMini = !avoid && kind !== 'weeklyTotal';
  const plan = avoid ? '' : planSentence({ name, cue: cleanCue(cue), place: cleanPlace(place), pair: cleanPair(pair) }, [...new Set(reminders.filter(Boolean))].sort());
  const group = GROUP_OF[kind];
  const setGroup = (g: FreqGroup) => setKind(g === 'daily' ? 'daily' : g === 'weekdays' ? 'weekdays' : g === 'week' ? 'perWeek' : 'everyN');
  const canGoal = supportsChallenge({ frequency });
  const pickHealth = (src: HealthSource | '') => {
    setHealth(src);
    if (!src) return;
    setSteps([]);
    setSalat(false);
    const info = HEALTH_INFO[src];
    setUnit(info.unit);
    setTarget(String(info.target));
    if (kind === 'weeklyTotal') setKind('daily');
    if (!iconTouched) setIcon(info.icon);
  };
  const cleanReminders = [...new Set(reminders.filter(Boolean))].sort();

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
    if (t.frequency.kind === 'perMonth') setMonthTimes(t.frequency.times);
    if (t.frequency.kind === 'everyN') setEvery(t.frequency.every);
    setTarget(String(t.target)); setUnit(t.unit); setTimeOfDay(t.timeOfDay); setReminders(t.reminder ? [t.reminder] : []);
    if (t.category) setCategory(t.category);
    setMini(t.mini ?? '');
    setSalat(!!t.salat);
    setSteps(t.salat ? [] : t.steps ?? []);
  };

  const hasHistory = useStore((st) => !!habit && Object.values(st.checkins).some((c) => c.habitId === habit.id && !c.deleted && c.value > 0));
  const catNames = useStore((st) => st.categories);
  const ideas = habit || iconTouched ? [] : suggestIdeas(name, avoid);
  const applyIdea = (i: Idea) => {
    const c = catNames[i.cat];
    applyTemplate({ ...i.habit, ...(c && !c.deleted && !category && { category: c.name }) });
  };

  const saving = useRef(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current) return; // menunggu izin Health Connect: Simpan kedua akan membuat dua kebiasaan
    const input: HabitInput = {
      name: name.trim(), icon, color, frequency, timeOfDay, startDate,
      ...(stepped ? { target: stepList.length, unit: perPrayer ? 'waktu' : 'langkah' } : { target: avoid ? 1 : Number(target), unit: avoid ? 'kali' : unit.trim() || 'kali' }),
      ...(perPrayer ? { reminder: null, reminders: [] } : { reminder: cleanReminders[0] ?? null, reminders: cleanReminders }),
      steps: stepped ? stepList : undefined, salat: perPrayer || undefined,
      // Tanggal akhir hanya dikenal jadwal per hari.
      endDate: ['daily', 'weekdays', 'everyN'].includes(frequency.kind) ? habit?.endDate : undefined,
      kind: habitKind, category: category.trim() || undefined, goalDays: goalOn && canGoal ? Math.round(goalDays) : undefined,
      health: health && !avoid ? health : undefined, cue: avoid ? undefined : cleanCue(cue) || undefined,
      place: avoid ? undefined : cleanPlace(place) || undefined, pair: avoid ? undefined : cleanPair(pair) || undefined,
      mini: canMini ? mini.trim() || undefined : undefined, identity: cleanIdentity(identity) || undefined,
      step: multi && step ? Number(step) : undefined,
      aim: aimOn && !avoid ? { total: Number(aimTotal), from: habit?.aim?.from ?? (startDate > today() ? startDate : today()), ...(aimBy && { by: aimBy }) } : undefined,
    };
    const probe = { ...input, id: 'x', archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted: false };
    // Tahun salah ketik (0202) lolos sebagai tanggal, tetapi membuat riwayat ribuan tahun.
    const err = validateHabit(probe) ?? (startDate < '1990' && startDate !== habit?.startDate ? 'startDate' : null);
    if (err) {
      const msg: Record<string, string> = {
        name: 'Nama wajib diisi (maks. 80 karakter).', target: 'Target harus lebih dari 0 dan paling banyak 100.000.', 'frequency.days': 'Pilih minimal satu hari.',
        startDate: 'Tanggal mulai tidak valid.', reminder: 'Jam pengingat tidak valid.', reminders: 'Jam pengingat tidak valid.',
        'frequency.every': 'Jarak hari harus 2–60.', 'frequency.times': 'Jumlah kali tidak valid.', goalDays: 'Lama tantangan 1–366 hari.', category: 'Kategori maks. 24 karakter.', cue: 'Pemicu maks. 60 karakter.', place: 'Tempat maks. 60 karakter.', pair: 'Teman kebiasaan maks. 60 karakter.', mini: 'Versi kecil maks. 60 karakter.', identity: 'Identitas maks. 60 karakter.', health: 'Sumber Health Connect tidak valid.', step: 'Jumlah sekali ketuk harus lebih dari 0.', aim: 'Sasaran harus lebih dari 0, dan tenggatnya tidak boleh sudah lewat.',
      };
      setError(msg[err] ?? `Data tidak valid (${err}).`);
      if (['target', 'startDate', 'goalDays', 'category', 'cue', 'place', 'pair', 'mini', 'identity', 'step', 'aim'].includes(err)) setMore(true);
      return;
    }
    saving.current = true;
    if (input.health && input.health !== habit?.health && !(await requestHealth([input.health]))) {
      toast({ title: 'Izin Health Connect belum diberikan', body: 'Progres tetap bisa diisi manual. Izinkan nanti lewat Pengaturan.', icon: 'alert', tone: 'gold' });
    }
    if (habit) {
      actions.updateHabit(habit.id, input);
      if (JSON.stringify(habit.frequency) !== JSON.stringify(frequency)) keepSkips(habit.id);
    }
    else {
      actions.addHabit(input);
      onAdded?.();
    }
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
      <form id="habit-form" className="form" onSubmit={(e) => void submit(e)} noValidate>
        <div className="name-row">
          <HabitTile icon={icon} color={color} size="lg" />
          <label className="field grow">
            <span>Nama</span>
            <input value={name} onChange={(e) => onName(e.target.value)} maxLength={80} placeholder="mis. Minum air" required enterKeyHint="done" />
          </label>
        </div>
        {ideas.length > 0 && (
          <ul className="name-ideas" aria-label="Saran kegiatan">
            {ideas.map((i) => (
              <li key={i.habit.name}><button type="button" onClick={() => applyIdea(i)}><HabitTile icon={i.habit.icon} color={i.habit.color} size="sm" /><span className="grow">{i.habit.name}</span><span className="muted small">{ideaSummary(i.habit)}</span></button></li>
            ))}
          </ul>
        )}
        <div className="segmented fill two" role="group" aria-label="Jenis kebiasaan">
          <button type="button" className={!avoid ? 'on' : ''} aria-pressed={!avoid} onClick={() => setHabitKind('build')}>Bangun kebiasaan</button>
          <button type="button" className={avoid ? 'on' : ''} aria-pressed={avoid} onClick={() => setHabitKind('avoid')}>Hindari kebiasaan</button>
        </div>
        {habit && habitKind !== (habit.kind ?? 'build') && hasHistory && <p className="muted small" role="note">{avoid ? 'Hari yang dulu dicentang akan dibaca sebagai kejadian.' : 'Kejadian yang dulu dicatat akan dibaca sebagai hari selesai.'} Untuk menjaga riwayat, arsipkan kebiasaan ini dan buat yang baru.</p>}
        {avoid && <p className="muted small">Contoh: tidak merokok, kurangi kopi. Setiap hari dihitung bersih kecuali kamu mencatat kejadian.</p>}
        {!habit && !name && !avoid && (
          <div className="templates" aria-label="Templat cepat">
            <span className="muted small templates-label">Atau mulai dari templat</span>
            {TEMPLATES.map((t) => (
              <button type="button" key={t.name} className="chip" onClick={() => applyTemplate(t)}><HabitTile icon={t.icon} color={t.color} size="sm" /> {t.name}</button>
            ))}
            <button type="button" className="link small-link" onClick={() => setExplore(true)}>Jelajahi {ALL_IDEAS.length} kebiasaan</button>
          </div>
        )}
        {offerSalat && (
          <div className="goal-row">
            <label className="goal-check">
              <input type="checkbox" checked={salat} onChange={(e) => setSalat(e.target.checked)} />
              <span>Centang tiap waktu, Subuh sampai Isya</span>
            </label>
          </div>
        )}
        {!avoid && !perPrayer && (
        <fieldset className="field">
          <legend>Frekuensi</legend>
          <div className="segmented fill">
            {([['daily', 'Setiap hari'], ['weekdays', 'Pilih hari'], ['week', 'Per minggu'], ['other', 'Lainnya']] as [FreqGroup, string][]).map(([g, l]) => (
              <button type="button" key={g} className={group === g ? 'on' : ''} aria-pressed={group === g} onClick={() => setGroup(g)}>{l}</button>
            ))}
          </div>
          {group === 'week' && (
            <div className="sub-pick" role="radiogroup" aria-label="Jenis target mingguan">
              <button type="button" role="radio" aria-checked={kind === 'perWeek'} className={`chip${kind === 'perWeek' ? ' on' : ''}`} onClick={() => setKind('perWeek')}>Jumlah hari</button>
              <button type="button" role="radio" aria-checked={kind === 'weeklyTotal'} className={`chip${kind === 'weeklyTotal' ? ' on' : ''}`} onClick={() => setKind('weeklyTotal')}>Total mingguan</button>
            </div>
          )}
          {group === 'other' && (
            <div className="sub-pick" role="radiogroup" aria-label="Pola jadwal">
              <button type="button" role="radio" aria-checked={kind === 'everyN'} className={`chip${kind === 'everyN' ? ' on' : ''}`} onClick={() => setKind('everyN')}>Setiap beberapa hari</button>
              <button type="button" role="radio" aria-checked={kind === 'perMonth'} className={`chip${kind === 'perMonth' ? ' on' : ''}`} onClick={() => setKind('perMonth')}>Per bulan</button>
            </div>
          )}
          {kind === 'weekdays' && (
            <div className="weekday-pick">
              {WEEK_ORDER.map((d) => (
                <button type="button" key={d} className={days.includes(d) ? 'on' : ''} aria-pressed={days.includes(d)} onClick={() => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))}>{DAY_SHORT[d]}</button>
              ))}
            </div>
          )}
          {kind === 'perWeek' && (
            <label className="inline">
              <NumberInput min={1} max={7} value={times} onChange={setTimes} /> hari per minggu
            </label>
          )}
          {kind === 'weeklyTotal' && <p className="muted small">Isi target total per minggu di "Opsi lain", mis. 150 menit. Setiap hari kamu menambah sedikit demi sedikit.</p>}
          {kind === 'everyN' && (
            <label className="inline">
              Setiap <NumberInput min={2} max={60} value={every} onChange={setEvery} /> hari, mulai dari tanggal mulai
            </label>
          )}
          {kind === 'perMonth' && (
            <label className="inline">
              <NumberInput min={1} max={31} value={monthTimes} onChange={setMonthTimes} /> kali per bulan
            </label>
          )}
        </fieldset>
        )}
        <fieldset className="field">
          <legend>Waktu</legend>
          <div className="segmented fill">
            {(Object.keys(TIME_LABEL) as TimeOfDay[]).map((t) => (
              <button type="button" key={t} className={timeOfDay === t ? 'on' : ''} aria-pressed={timeOfDay === t} onClick={() => setTimeOfDay(t)}>{TIME_LABEL[t]}</button>
            ))}
          </div>
        </fieldset>
        {perPrayer ? (
          <fieldset className="field">
            <legend>Jadwal salat</legend>
            <SalatSettings />
          </fieldset>
        ) : (
        <fieldset className="field">
          <legend>Pengingat (opsional)</legend>
          <div className="reminder-list">
            {reminders.map((r, i) => (
              <span className="reminder-item" key={i}>
                <input type="time" aria-label={`Jam pengingat ${i + 1}`} value={r} onChange={(e) => setReminders((cur) => cur.map((x, j) => (j === i ? e.target.value : x)))} />
                <button type="button" className="icon-btn small" aria-label={`Hapus pengingat ${i + 1}`} onClick={() => setReminders((cur) => cur.filter((_, j) => j !== i))}><Icon name="close" size={14} /></button>
              </span>
            ))}
            {reminders.length < MAX_REMINDERS && (
              <button type="button" className="chip" onClick={addReminder}>+ Tambah jam</button>
            )}
          </div>
          {reminders.length > 0 && <ReminderOff />}
        </fieldset>
        )}
        <details className="more" open={more} onToggle={(e) => setMore((e.currentTarget as HTMLDetailsElement).open)}>
          <summary>
            <span>Opsi lain</span>
            <span className="muted small">{[
              stepped && !perPrayer && `${stepList.length} langkah`,
              !avoid && !stepped && `Target ${target ? fmtNum(Number(target)) : '–'} ${unit || 'kali'}${kind === 'weeklyTotal' ? '/minggu' : ''}`,
              !avoid && cleanCue(cue) ? `setelah ${cleanCue(cue)}` : '',
              !avoid && cleanPlace(place) ? `di ${cleanPlace(place)}` : '',
              !avoid && cleanPair(pair) ? `sambil ${cleanPair(pair)}` : '',
              canMini && mini.trim() ? `versi kecil: ${mini.trim()}` : '',
              category, health && !avoid ? `otomatis: ${HEALTH_INFO[health].label.toLowerCase()}` : '', goalOn && canGoal ? `tantangan ${goalDays} hari` : '',
              !avoid && aimOn && Number(aimTotal) > 0 ? `sasaran ${fmtNum(Number(aimTotal))} ${unit || 'kali'}` : '',
            ].filter(Boolean).join(' · ')}</span>
          </summary>
          <fieldset className="field">
            <legend>Ikon <span className="muted small">· {HABIT_GLYPHS[icon]?.label ?? 'Ikon khusus'}{!iconTouched && name && suggestIcon(name) ? ' (disarankan)' : ''}</span></legend>
            <div className="icon-grid" style={{ ['--pick' as string]: color }}>
              {shownIcons.map((i) => (
                <button type="button" key={i} className={`icon-pick${i === icon ? ' on' : ''}`} onClick={() => pickIcon(i)} aria-pressed={i === icon} aria-label={`Ikon ${HABIT_GLYPHS[i]?.label ?? 'khusus'}`} title={HABIT_GLYPHS[i]?.label ?? 'Ikon khusus'}>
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
          {canStep && !perPrayer && (
            <fieldset className="field">
              <legend>Langkah (opsional)</legend>
              <StepEditor rows={steps} onChange={setSteps} draft={draft} onDraft={setDraft} />
            </fieldset>
          )}
          {!avoid && !stepped && (
          <div className="row-2">
            <label className="field">
              <span>{kind === 'weeklyTotal' ? 'Target per minggu' : 'Target per hari'}</span>
              <input type="number" min={1} step="any" inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} />
              {habit && Number(target) > 0 && Number(target) !== habit.target && kind !== 'weeklyTotal' && habit.startDate < today() && <small className="muted">Berlaku mulai hari ini. Hari sebelumnya tetap dinilai dengan {fmtNum(habit.target)} {habit.unit}.</small>}
            </label>
            <label className="field">
              <span>Satuan</span>
              <input value={unit} onChange={(e) => setUnit(e.target.value)} maxLength={24} list="units" />
              <datalist id="units">{['kali', 'menit', 'gelas', 'halaman', 'langkah', 'km', 'jam'].map((u) => <option key={u} value={u} />)}</datalist>
            </label>
          </div>
          )}
          {multi && (
            <label className="field">
              <span>Sekali ketuk menambah</span>
              <input type="number" min={0} step="any" inputMode="decimal" value={step} onChange={(e) => setStep(e.target.value)} placeholder={fmtNum(stepFor({ target: Number(target) }))} aria-label="Jumlah sekali ketuk" />
              <small className="muted">Kosongkan untuk memakai {fmtNum(stepFor({ target: Number(target) }))} {unit || 'kali'}. Tekan lama barisnya untuk langsung selesai.</small>
            </label>
          )}
          {!avoid && (
            <label className="field">
              <span>Pemicu (opsional)</span>
              <span className="prefix-input"><b>Setelah</b><input value={cue} onChange={(e) => setCue(e.target.value)} maxLength={60} placeholder="mis. menyikat gigi" aria-label="Pemicu, setelah" /></span>
              <small className="muted">Kebiasaan lebih mudah diingat bila menempel pada kegiatan yang sudah rutin.</small>
            </label>
          )}
          {!avoid && (
            <label className="field">
              <span>Tempat (opsional)</span>
              <span className="prefix-input"><b>Di</b><input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} placeholder="mis. teras rumah" aria-label="Tempat, di" /></span>
            </label>
          )}
          {plan && <p className="plan-line"><span className="muted small">Rencanamu</span>{plan}</p>}
          {!avoid && (
            <label className="field">
              <span>Pasangkan dengan yang disukai (opsional)</span>
              <span className="prefix-input"><b>Sambil</b><input value={pair} onChange={(e) => setPair(e.target.value)} maxLength={60} placeholder="mis. mendengar podcast favorit" aria-label="Pasangan, sambil" /></span>
              <small className="muted">Simpan kesenangan ini khusus untuk saat melakukan kebiasaannya, supaya ada yang ditunggu.</small>
            </label>
          )}
          {canMini && (
            <label className="field">
              <span>Versi kecil (opsional)</span>
              <input value={mini} onChange={(e) => setMini(e.target.value)} maxLength={60} placeholder="mis. baca 1 halaman" aria-label="Versi kecil" />
              <small className="muted">Cukup sekitar dua menit. Di hari sibuk, versi ini tetap menjaga streak.</small>
            </label>
          )}
          <label className="field">
            <span>Identitas (opsional)</span>
            <span className="prefix-input"><b>Saya</b><input value={identity} onChange={(e) => setIdentity(e.target.value)} maxLength={60} placeholder="mis. orang yang rajin membaca" aria-label="Identitas, saya" /></span>
            <small className="muted">{avoid ? 'Setiap hari bersih' : 'Setiap kali selesai'} dihitung sebagai satu suara untuk identitas ini.</small>
          </label>
          <fieldset className="field">
            <legend>Kategori</legend>
            <CategoryPicker value={category} onChange={setCategory} onManage={manage} />
          </fieldset>
          {!avoid && !stepped && healthAvailable() && (
            <label className="field">
              <span>Isi otomatis dari Health Connect</span>
              <select value={health} onChange={(e) => pickHealth(e.target.value as HealthSource | '')}>
                <option value="">Tidak, isi manual</option>
                {(Object.keys(HEALTH_INFO) as HealthSource[]).map((k) => <option key={k} value={k}>{HEALTH_INFO[k].label} ({HEALTH_INFO[k].unit})</option>)}
              </select>
              {health && <small className="muted">Progres diambil dari Health Connect saat aplikasi dibuka. Satuan: {HEALTH_INFO[health].unit}.</small>}
            </label>
          )}
          <label className="field">
            <span>Mulai tanggal</span>
            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
          </label>
          {canGoal && (
            <div className="goal-row">
              <label className="goal-check">
                <input type="checkbox" checked={goalOn} onChange={(e) => setGoalOn(e.target.checked)} />
                <span>Jadikan tantangan</span>
              </label>
              {goalOn && (
                <span className="goal-days">
                  selama <NumberInput min={1} max={366} value={goalDays} label="Lama tantangan (hari)" onChange={setGoalDays} /> hari
                </span>
              )}
            </div>
          )}
          {!avoid && (
            <div className="goal-row">
              <label className="goal-check">
                <input type="checkbox" checked={aimOn} onChange={(e) => setAimOn(e.target.checked)} />
                <span>Pasang sasaran total</span>
              </label>
              {aimOn && (
                <div className="aim-fields">
                  <label className="field"><span>Jumlah ({unit || 'kali'})</span><input type="number" min={1} step="any" inputMode="decimal" value={aimTotal} onChange={(e) => setAimTotal(e.target.value)} placeholder="mis. 1000" aria-label="Jumlah sasaran" /></label>
                  <label className="field"><span>Tenggat (opsional)</span><input type="date" min={today()} value={aimBy} onChange={(e) => setAimBy(e.target.value)} aria-label="Tenggat sasaran" /></label>
                  <p className="muted small">{habit?.aim ? `Dihitung sejak ${shortDate(habit.aim.from)}.` : 'Semua yang tercatat mulai hari ini dijumlahkan sampai angka ini tercapai.'}</p>
                </div>
              )}
            </div>
          )}
        </details>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
      {managing && <CategoryManager onClose={closeManager} />}
      {explore && <ExploreDialog onClose={(added) => { setExplore(false); if (added) onClose(); }} />}
    </Modal>
  );
}
