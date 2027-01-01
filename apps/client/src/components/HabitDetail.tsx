import { type Habit, addDays, aimOf, catName, challengeOf, dayItems, habitStreak, identityOf, isAvoid, isDoneOn, monthEnd, monthStart, rateToDate, remindersOf, valueOn, volumeStats, weekday } from '@habit/core';
import { useMemo, useState } from 'react';
import { canFill } from '../lib/checkin';
import { DAY_SHORT, MONTHS, WEEK_ORDER, fmtNum, fullDate, habitScheduleLabel, identityLabel, longDate, pairLabel, pct, planSentence, progressLabel, shiftMonth, shortDate, whereLabel } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { useSlide } from '../lib/motion';
import { useShell } from '../lib/shell';
import { useStore } from '../lib/store';
import { AimBar } from './AimCard';
import { VolumeBars } from './Charts';
import { Glyph } from './Glyph';
import { useHabitDay } from './HabitRow';
import { Icon } from './Icon';
import { LevelCard } from './LevelCard';
import { Menu } from './Menu';
import { Page } from './Modal';
import { MOODS } from './NoteDialog';
import { PhotoThumb } from './Photo';
import { Coins, HabitRing } from './Ring';
import { Squares, useFill } from './Squares';
import { StrengthCard } from './Strength';
import { TimeCard } from './TimeCard';

export const STREAK_UNIT: Record<string, string> = { days: 'hari', weeks: 'minggu', months: 'bulan' };

/** Rincian sebagai halaman (HP) atau laci (layar lebar). Tertutup sendiri bila kebiasaannya dihapus. */
export function HabitPage({ id, from, onClose }: { id: string; from: DOMRect | null; onClose: () => void }) {
  const { habits } = useData();
  const h = habits.find((x) => x.id === id); // selalu versi terbaru, juga setelah diubah dari perangkat lain
  if (!h) return null;
  return <Page title={h.name} from={from} onClose={onClose} plain><HabitDetail habit={h} /></Page>;
}

/** Blok atas: cincin besar, keadaan hari itu, dan tombol mencatatnya. */
function Hero({ habit, date }: { habit: Habit; date: string }) {
  const { habits, idx } = useData();
  const { editHabit } = useShell();
  const t = useToday();
  const item = useMemo(() => dayItems(habits, idx, date).items.find((i) => i.habit.id === habit.id), [habits, idx, date, habit.id]);
  const locked = !canFill(habit, date) || habit.archived;
  const d = useHabitDay({ habit, value: item?.value ?? Math.max(0, valueOn(idx, habit.id, date)), done: item?.done ?? isDoneOn(habit, idx, date), mini: item?.mini, skipped: item?.skipped, date, locked, onEdit: editHabit });
  const avoid = d.avoid;
  const state = item?.skipped ? 'dilewati' : avoid ? (d.slips ? `terjadi ${fmtNum(d.slips)}×` : 'bersih') : d.done ? 'selesai' : d.multi ? progressLabel(d.habit, d.shownValue) : item ? 'belum' : 'tidak terjadwal';
  const act = avoid ? 'Catat kejadian' : d.done ? 'Batalkan' : d.upNext ? `Centang ${d.upNext.text}` : d.multi ? `Tambah ${fmtNum(d.step)} ${d.habit.unit}` : 'Tandai selesai';
  return (
    <div className="d-hero">
      <HabitRing icon={habit.icon} color={habit.color} value={d.ratio} size={104} />
      <strong className="d-name">{habit.name}</strong>
      <span className="muted small">{habitScheduleLabel(habit)}{avoid || habit.frequency.kind === 'weeklyTotal' || habit.target <= 1 ? '' : `, ${fmtNum(habit.target)} ${habit.unit}`}</span>
      {habit.archived ? <span className="muted small">Diarsipkan</span> : <span className="d-state">{date === t ? 'Hari ini' : shortDate(date)}: {state}</span>}
      {!locked && (
        <div className="d-acts">
          <button className={`btn${d.done && !avoid ? '' : ' primary'}`} {...d.press} onContextMenu={(e) => d.multi && e.preventDefault()} aria-label={d.mainLabel}>{act}</button>
          {d.canSkip && !d.done && (d.skipsLeft > 0 || item?.skipped) && <button className="btn" onClick={d.skip}>{item?.skipped ? 'Batalkan lewati' : 'Lewati'}</button>}
        </div>
      )}
      {!locked && (
        <div className="d-links">
          <button className="link-btn" onClick={() => d.setAskNote(true)}><Icon name="note" size={16} /> {d.note || d.mood || d.photo ? 'Ubah catatan' : 'Tulis catatan'}</button>
          {d.countable && <button className="link-btn" onClick={d.openTally}><Icon name="count" size={16} /> Penghitung</button>}
          <button className="link-btn" onClick={() => editHabit(habit)} aria-label="Ubah"><Icon name="edit" size={16} /> Ubah</button>
        </div>
      )}
      {locked && <div className="d-links"><button className="link-btn" onClick={() => editHabit(habit)} aria-label="Ubah"><Icon name="edit" size={16} /> Ubah</button></div>}
      {!locked && <Menu label={`Pilihan lain untuk ${habit.name}`} items={d.menu.filter((x) => x && x.label !== 'Ubah kebiasaan' && x.label !== 'Penghitung')} />}
      {d.dialogs}
    </div>
  );
}

/** Sebulan kotak yang bisa diisi, dengan angka tanggalnya. */
function MonthSquares({ habit }: { habit: Habit }) {
  const { idx } = useData();
  const t = useToday();
  const { pick, dialog } = useFill();
  const [at, setAt] = useState(monthStart(t));
  const slide = useSlide<HTMLDivElement>(at);
  const from = monthStart(at);
  const now = monthStart(t);
  return (
    <section className="card" aria-label="Kalender">
      <div className="ph">
        <h2 className="grow">{MONTHS[Number(from.slice(5, 7)) - 1]} {from.slice(0, 4)}</h2>
        <button className="icon-btn small" onClick={() => setAt(shiftMonth(from, -1))} disabled={from <= monthStart(habit.startDate)} aria-label="Bulan sebelumnya"><Icon name="left" size={18} /></button>
        <button className="icon-btn small" onClick={() => setAt(shiftMonth(from, 1))} disabled={from >= now} aria-label="Bulan berikutnya"><Icon name="right" size={18} /></button>
      </div>
      <div className="cg num" ref={slide}>
        {WEEK_ORDER.map((d) => <span key={d} className="dw" aria-hidden="true">{DAY_SHORT[d]}</span>)}
        {Array.from({ length: (weekday(from) + 6) % 7 }, (_, i) => <span key={`x${i}`} />)}
        <Squares habit={habit} idx={idx} from={from} to={monthEnd(from)} today={t} onPick={habit.archived ? undefined : pick} numbers />
      </div>
      {!habit.archived && <p className="muted small">Ketuk tanggal untuk mengisi atau mengosongkan</p>}
      {dialog}
    </section>
  );
}

export function HabitDetail({ habit, date }: { habit: Habit; /** Hari yang dicatat tombol utama; bawaan hari ini. */ date?: string }) {
  const { habits, idx } = useData();
  const t = useToday();
  const who = useMemo(() => identityOf(habit, habits, idx, t), [habit, habits, idx, t]);
  const checkins = useStore((s) => s.checkins);
  const d = useMemo(() => ({
    st: habitStreak(habit, idx, t),
    r30: rateToDate([habit], idx, addDays(t, -29), t),
    r90: rateToDate([habit], idx, addDays(t, -89), t),
    ch: challengeOf(habit, idx, t),
    aim: aimOf(habit, idx, t),
  }), [habit, idx, t]);
  const notes = useMemo(
    () => Object.values(checkins).filter((c) => c.habitId === habit.id && !c.deleted && (c.note || c.mood || c.photo)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20),
    [checkins, habit.id],
  );
  const counted = !isAvoid(habit) && (habit.target > 1 || habit.frequency.kind === 'weeklyTotal');
  const vol = useMemo(() => (counted ? volumeStats(habit, idx, t) : null), [counted, habit, idx, t]);
  const unit = STREAK_UNIT[d.st.unit] ?? 'hari';
  const avoid = isAvoid(habit);
  const plan = avoid ? '' : planSentence(habit, remindersOf(habit));
  return (
    <div className="detail" style={{ ['--habit' as string]: habit.color }}>
      <Hero key={`${habit.id}|${date ?? t}`} habit={habit} date={date ?? t} />
      <dl className="facts">
        <div><dt>{avoid ? 'Hari bersih' : `Streak (${unit})`}</dt><dd className="num">{d.st.current}</dd></div>
        <div><dt>Terbaik ({unit})</dt><dd className="num">{d.st.best}</dd></div>
        <div title={`90 hari: ${pct(d.r90)}`}><dt>{avoid ? 'Bersih 30 hari' : '30 hari'}</dt><dd className="num">{pct(d.r30)}</dd></div>
      </dl>
      {!habit.archived && <LevelCard habit={habit} />}
      {!habit.archived && <TimeCard habit={habit} />}
      {d.ch && (
        <div className="challenge" role="group" aria-label="Tantangan">
          <strong>{d.ch.status === 'won' ? 'Tantangan selesai' : d.ch.status === 'over' ? 'Tantangan berakhir' : `Tantangan hari ke-${d.ch.day} dari ${habit.goalDays}`}</strong>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={d.ch.goal} aria-valuenow={d.ch.done}><i style={{ width: `${(d.ch.done / d.ch.goal) * 100}%` }} /></div>
          <span className="muted small">{d.ch.done} dari {d.ch.goal} hari terjadwal tercapai, berakhir {longDate(d.ch.end)}</span>
        </div>
      )}
      {d.aim && <div className="challenge aim" role="group" aria-label="Sasaran" style={{ ['--habit' as string]: habit.color }}><AimBar habit={habit} p={d.aim} /></div>}
      <MonthSquares key={habit.id} habit={habit} />
      <section className="card coins-card">
        <div className="grow"><h2 className="card-title">Lencana</h2><p className="muted small">Beruntun 7, 21, dan 66</p></div>
        <Coins best={d.st.best} />
      </section>
      {!avoid && <StrengthCard habit={habit} idx={idx} today={t} />}
      {vol && vol.days > 0 && (
        <section className="card volume" aria-label="Jumlah">
          <h3 className="card-title">Jumlah per minggu</h3>
          <VolumeBars weeks={vol.weeks} unit={habit.unit} />
          <p className="muted small">Total {fmtNum(vol.total)} {habit.unit} dalam {vol.days} hari, rata-rata {fmtNum(Math.round(vol.average * 10) / 10)} per hari yang diisi. Terbanyak {fmtNum(vol.max!.value)} pada {longDate(vol.max!.date)}.</p>
        </section>
      )}
      <section className="card" aria-label="Catatan">
      <h2 className="card-title">Catatan</h2>
      {notes.length === 0 ? <p className="muted small">Belum ada catatan. </p> : (
        <ul className="notes-list">
          {notes.map((c) => (
            <li key={c.id}>
              {c.mood ? <span className="mood-face" title={MOODS[c.mood - 1]!.label}>{MOODS[c.mood - 1]!.face}</span> : <Glyph name="note" size={20} />}
              <div><strong className="small">{longDate(c.date)}</strong>{c.note && <p className="small">{c.note}</p>}{c.photo && <PhotoThumb id={c.photo} label={`Foto ${longDate(c.date)}`} />}</div>
            </li>
          ))}
        </ul>
      )}
      </section>
      <section className="card about" aria-label="Tentang kebiasaan ini">
        <p className="muted small">{habit.category ? `${catName(habit.category)}, dimulai` : 'Dimulai'} {fullDate(habit.startDate)}</p>
        <p className="muted small">90 hari terakhir: {pct(d.r90)}</p>
        {(plan || whereLabel(habit) || habit.pair) && <p className="muted small">{plan || whereLabel(habit) || pairLabel(habit)}</p>}
        {habit.mini && <p className="muted small">Versi kecil: {habit.mini}</p>}
        {who && <p className="muted small">{identityLabel(habit)}: {fmtNum(who.total)} suara, {fmtNum(who.week)} sejak Senin</p>}
      </section>
    </div>
  );
}
