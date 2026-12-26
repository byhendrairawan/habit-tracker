import { type CheckIn, type CheckInIndex, type DotState, type Habit, addDays, aimOf, challengeOf, rateToDate, dayDots, habitStreak, identityOf, isAvoid, remindersOf, series, volumeStats, weekday, catName } from '@habit/core';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { SearchField } from '../components/Journal';
import { ValueDialog } from '../components/ValueDialog';
import { canFill, commit, isPaused, quickSet } from '../lib/checkin';
import { AimBar } from '../components/AimCard';
import { ActivityCalendar, VolumeBars } from '../components/Charts';
import { EmptyState } from '../components/EmptyState';
import { Flame } from '../components/Flame';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { soloIndex } from '../lib/data';
import { DAY_SHORT, TIME_LABEL, clip, fmtNum, fullDate, habitScheduleLabel, identityLabel, longDate, pairLabel, pct, planSentence, shortDate, whereLabel } from '../lib/format';
import { MOODS } from '../components/NoteDialog';
import { PhotoThumb } from '../components/Photo';
import { ALL_IDEAS } from '../lib/ideas';
import { useData, useToday } from '../lib/hooks';
import { lazyPart } from '../lib/parts';
import { haptic } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Menu } from '../components/Menu';
import { PauseDialog, pauseItem } from '../components/PauseDialog';
import { LevelCard } from '../components/LevelCard';
import { TimeCard } from '../components/TimeCard';
import { StrengthCard } from '../components/Strength';
import { CatFilter, CategoryManager, useUsedCategories } from '../components/Categories';
import { catKey } from '@habit/core';

const PackDialog = lazyPart(() => import('../components/PackDialog').then((m) => m.PackDialog));
const ScoreCard = lazyPart(() => import('../components/ScoreCard').then((m) => m.ScoreCard));

export function Habits({ onAdd, onExplore, onEdit, openId, onOpened }: { onAdd: () => void; onExplore: () => void; onEdit: (h: Habit) => void; openId?: string | null; onOpened?: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const [showArchived, setShowArchived] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const detail = habits.find((h) => h.id === detailId); // selalu versi terbaru, juga setelah diubah dari perangkat lain
  // Dibuka dari pencarian: langsung tampilkan rinciannya.
  useEffect(() => {
    if (!openId) return;
    setDetailId(openId);
    onOpened?.();
  }, [openId, onOpened]);
  const [dragId, setDragId] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  const [pausing, setPausing] = useState<Habit | null>(null);
  const [cat, setCat] = useState('');
  const [managing, setManaging] = useState(false);
  const [scoring, setScoring] = useState(false);
  const [packs, setPacks] = useState(false);
  const cats = useUsedCategories(habits);
  const activeCat = cats.some((c) => catKey(c.name) === catKey(cat)) ? cat : '';
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const list = habits.filter((h) => h.archived === showArchived && (!needle || h.name.toLowerCase().includes(needle)) && (!activeCat || (!!h.category && catKey(h.category) === catKey(activeCat))));
  const archivedCount = habits.filter((h) => h.archived).length;
  const canSort = !showArchived && !activeCat && !needle && list.length > 1;
  const sort = sorting && canSort;
  const listRef = useRef<HTMLUListElement>(null);

  const archive = (h: Habit) => {
    actions.updateHabit(h.id, { archived: !h.archived });
    toast({ title: h.archived ? `${h.name} dipulihkan` : `${h.name} diarsipkan`, icon: 'undo', action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { archived: h.archived }) } });
  };
  const remove = (h: Habit) => {
    actions.deleteHabit(h.id);
    toast({ title: `${h.name} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { deleted: false }) } });
  };

  const duplicate = (h: Habit) => {
    const { id: _i, createdAt: _c, updatedAt: _u, deleted: _d, sortOrder: _s, archived: _a, pausedUntil: _p, past: _t, tunedAt: _n, aim: _m, ...input } = h;
    const copy = actions.addHabit({ ...input, name: `${clip(h.name, 60)} (salinan)`, startDate: t });
    onEdit(copy);
  };

  /** Seret pegangan: setiap kali penunjuk melewati kartu lain, urutan langsung ditukar. */
  const startDrag = (h: Habit, e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);
    setDragId(h.id);
    let order = list.map((x) => x.id);
    const move = (ev: PointerEvent) => {
      const rows = [...(listRef.current?.querySelectorAll<HTMLElement>('li[data-id]') ?? [])];
      const over = rows.find((r) => {
        const b = r.getBoundingClientRect();
        return ev.clientY >= b.top && ev.clientY <= b.bottom;
      });
      const overId = over?.dataset.id;
      if (!overId || overId === h.id) return;
      const from = order.indexOf(h.id);
      const to = order.indexOf(overId);
      order = [...order];
      order.splice(from, 1);
      order.splice(to, 0, h.id);
      actions.reorder(order);
    };
    const end = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', end);
      handle.removeEventListener('pointercancel', end);
      setDragId(null);
      haptic();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', end);
    handle.addEventListener('pointercancel', end);
  };

  const onHandleKey = (h: Habit, i: number, e: React.KeyboardEvent<HTMLButtonElement>) => {
    const dir = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!dir) return;
    e.preventDefault();
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const order = list.map((x) => x.id);
    order.splice(i, 1);
    order.splice(j, 0, h.id);
    actions.reorder(order);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`li[data-id="${h.id}"] .drag-handle`)?.focus());
  };

  return (
    <section className="screen habits">
      <header className="screen-head">
        <h1 className="title">Kebiasaan</h1>
        <div className="head-actions">
          {canSort && (
            <button className={`btn ghost${sort ? ' on' : ''}`} aria-pressed={sort} onClick={() => setSorting(!sort)}>{sort ? 'Selesai' : 'Urutkan'}</button>
          )}
          <button className="btn primary wide-only" onClick={onAdd}><Icon name="plus" size={18} /> Baru</button>
          <Menu label="Pilihan layar Kebiasaan" items={[
            { label: 'Jelajahi kebiasaan', icon: <Icon name="search" size={16} />, run: () => onExplore() },
            { label: 'Kategori', icon: <Icon name="tag" size={16} />, run: () => setManaging(true) },
            { label: 'Paket', icon: <Icon name="habits" size={16} />, run: () => setPacks(true) },
            { label: 'Kartu skor', icon: <Icon name="note" size={16} />, run: () => setScoring(true) },
          ]} />
        </div>
      </header>
      {habits.length > 0 && <div className="toolbar">
      <div className="segmented small" role="group" aria-label="Filter">
        <button className={!showArchived ? 'on' : ''} aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Aktif <span className="num">{habits.length - archivedCount}</span></button>
        <button className={showArchived ? 'on' : ''} aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Arsip{archivedCount > 0 && <> <span className="num">{archivedCount}</span></>}</button>
      </div>
      {habits.length > 6 && <SearchField value={q} onChange={setQ} label="Cari kebiasaan" />}
      </div>}
      <CatFilter cats={cats} value={activeCat} onChange={setCat} />
      {sort && <p className="muted small hint-line">Seret <Icon name="grip" size={14} strokeWidth={3} /> untuk mengubah urutan.</p>}
      {!habits.length ? (
        <EmptyState text="Kebiasaan yang kamu buat tersusun di sini." action={<button className="btn primary" onClick={() => onExplore()}>Jelajahi {ALL_IDEAS.length} kebiasaan</button>} />
      ) : list.length === 0 ? (
        <p className="muted center pad">{needle ? 'Tidak ada kebiasaan dengan nama itu.' : showArchived ? 'Tidak ada kebiasaan diarsipkan.' : 'Tidak ada kebiasaan aktif.'}</p>
      ) : (
        <>
        <div className="manage-head" aria-hidden="true">
          {!showArchived && <span className="mh-dots">7 hari terakhir</span>}
          <span className="mh-stats"><span>Streak</span><span>30 hari</span></span>
        </div>
        <ul className="manage-list" ref={listRef}>
          {list.map((h, i) => {
            return (
              <li key={h.id} data-id={h.id} className={`manage-row${dragId === h.id ? ' dragging' : ''}`} style={{ ['--habit' as string]: h.color }}>
                {sort && (
                  <button className="drag-handle" aria-label={`Urutkan ${h.name} (panah atas/bawah)`} title="Seret untuk mengurutkan"
                    onPointerDown={(e) => startDrag(h, e)} onKeyDown={(e) => onHandleKey(h, i, e)}>
                    <Icon name="grip" size={18} strokeWidth={3} />
                  </button>
                )}
                <RowBody habit={h} today={t} days={idx.get(h.id)} onOpen={setDetailId} />
                <Menu
                  label={`Pilihan untuk ${h.name}`}
                  items={[
                    { label: 'Ubah', icon: <Icon name="edit" size={16} />, run: () => onEdit(h) },
                    { label: 'Duplikat', icon: <Icon name="copy" size={16} />, run: () => duplicate(h) },
                    !h.archived && !isAvoid(h) && pauseItem(h, () => setPausing(h)),
                    { label: h.archived ? 'Pulihkan' : 'Arsipkan', icon: <Icon name="archive" size={16} />, run: () => archive(h) },
                    { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: () => remove(h) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
        </>
      )}
      {pausing && <PauseDialog habit={pausing} onClose={() => setPausing(null)} />}
      {packs && <PackDialog onClose={() => setPacks(false)} />}
      {scoring && <ScoreCard onClose={() => setScoring(false)} />}
      {managing && <CategoryManager onClose={() => setManaging(false)} />}
      {detail && <HabitDetail habit={detail} onClose={() => setDetailId(null)} onEdit={() => { setDetailId(null); onEdit(detail); }} />}
    </section>
  );
}

/** Isi satu baris; hanya digambar ulang bila kebiasaan itu sendiri yang berubah. */
const RowBody = memo(function RowBody({ habit: h, today: t, days, onOpen }: { habit: Habit; today: string; days: Map<string, CheckIn> | undefined; onOpen: (id: string) => void }) {
  const idx = soloIndex(h.id, days);
  const st = habitStreak(h, idx, t);
  const rate = rateToDate([h], idx, addDays(t, -29), t);
  return (
    <button className="habit-main" onClick={() => onOpen(h.id)} aria-label={`Detail ${h.name}`}>
      <HabitTile icon={h.icon} color={h.color} />
      <span className="habit-text">
        <span className="habit-name">{h.name}</span>
        <span className="habit-meta">
          {isPaused(h, t) && <span className="paused">Dijeda sampai {shortDate(h.pausedUntil!)}</span>}
          <span>{habitScheduleLabel(h)}</span>
          {isAvoid(h) || h.frequency.kind === 'weeklyTotal' || h.target <= 1 ? null : <span>{fmtNum(h.target)} {h.unit}</span>}
          <span className="extra">{TIME_LABEL[h.timeOfDay].toLowerCase()}</span>
          {h.category && <span className="extra">{catName(h.category)}</span>}
        </span>
        {!h.archived && <WeekDots habit={h} idx={idx} today={t} />}
      </span>
      <span className="manage-stats" aria-label={`Streak ${st.current} ${UNIT[st.unit]}, ${pct(rate)} dalam 30 hari`}>
        <span title="Streak saat ini"><Flame n={st.current} size={17} /> {st.current} {UNIT[st.unit]}</span>
        <span className="muted rate"><b>{pct(rate)}</b></span>
      </span>
    </button>
  );
});

const UNIT: Record<string, string> = { days: 'hari', weeks: 'minggu', months: 'bulan' };

const DOT_LABEL: Record<DotState, string> = { done: 'selesai', partial: 'sebagian', missed: 'terlewat', skip: 'dilewati', off: 'tidak terjadwal', pending: 'belum', future: '' };

/** Tujuh titik untuk 7 hari terakhir: pola terlihat tanpa membuka detail. */
function WeekDots({ habit, idx, today }: { habit: Habit; idx: CheckInIndex; today: string }) {
  const dots = dayDots(habit, idx, addDays(today, -6), today, today);
  const avoid = isAvoid(habit);
  const label = `7 hari terakhir: ${dots.map((d) => `${shortDate(d.date)} ${avoid && d.state === 'done' ? 'bersih' : avoid && d.state === 'missed' ? 'terjadi' : DOT_LABEL[d.state]}`).join(', ')}`;
  return (
    <span className={`week-dots${avoid ? ' avoid' : ''}`} role="img" aria-label={label}>
      {dots.map((d) => (
        <span key={d.date} className={`wd ${d.state}${d.date === today ? ' is-today' : ''}`}>
          <i />
          <small>{DAY_SHORT[weekday(d.date)]!.slice(0, 1)}</small>
        </span>
      ))}
    </span>
  );
}

function HabitDetail({ habit, onClose, onEdit }: { habit: Habit; onClose: () => void; onEdit: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const who = useMemo(() => identityOf(habit, habits, idx, t), [habit, habits, idx, t]);
  const checkins = useStore((s) => s.checkins);
  const d = useMemo(() => ({
    st: habitStreak(habit, idx, t),
    r30: rateToDate([habit], idx, addDays(t, -29), t),
    r90: rateToDate([habit], idx, addDays(t, -89), t),
    heat: series([{ ...habit, archived: false }], idx, addDays(t, -7 * 17 + 1), t),
    ch: challengeOf(habit, idx, t),
    aim: aimOf(habit, idx, t),
  }), [habit, idx, t]);
  const notes = useMemo(
    () => Object.values(checkins).filter((c) => c.habitId === habit.id && !c.deleted && (c.note || c.mood || c.photo)).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 20),
    [checkins, habit.id],
  );
  // Isi hari yang terlupa langsung dari kalender.
  const [ask, setAsk] = useState<string | null>(null);
  const pick = (date: string) => {
    if (!canFill(habit, date) || habit.archived) return;
    if (habit.target > 1 || habit.frequency.kind === 'weeklyTotal') setAsk(date);
    else quickSet(habit, date);
  };
  const counted = !isAvoid(habit) && (habit.target > 1 || habit.frequency.kind === 'weeklyTotal');
  const vol = useMemo(() => (counted ? volumeStats(habit, idx, t) : null), [counted, habit, idx, t]);
  const unit = UNIT[d.st.unit] ?? 'hari';
  const avoid = isAvoid(habit);
  const plan = avoid ? '' : planSentence(habit, remindersOf(habit));
  return (
    <Modal title={habit.name} onClose={onClose} wide footer={<><span className="spacer" /><button className="btn primary" onClick={onEdit}><Icon name="edit" size={16} /> Ubah</button></>}>
      <div className="form-preview" style={{ marginBottom: 16 }}>
        <HabitTile icon={habit.icon} color={habit.color} size="lg" />
        <div>
          <p className="muted small">{habitScheduleLabel(habit)}{avoid || habit.frequency.kind === 'weeklyTotal' ? '' : `, ${fmtNum(habit.target)} ${habit.unit}`}</p>
          <p className="muted small">{habit.category ? `${catName(habit.category)}, dimulai` : 'Dimulai'} {fullDate(habit.startDate)}</p>
          {(plan || whereLabel(habit) || habit.pair) && <p className="muted small">{plan || whereLabel(habit) || pairLabel(habit)}</p>}
          {habit.mini && <p className="muted small">Versi kecil: {habit.mini}</p>}
          {who && <p className="muted small">{identityLabel(habit)}: {fmtNum(who.total)} suara, {fmtNum(who.week)} sejak Senin</p>}
        </div>
      </div>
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
      <div className="stats-grid four">
        <div className="card stat"><strong className="stat-value num">{d.st.current}</strong><span className="muted small">{avoid ? 'Hari bersih' : `Streak (${unit})`}</span></div>
        <div className="card stat"><strong className="stat-value num">{d.st.best}</strong><span className="muted small">Terbaik ({unit})</span></div>
        <div className="card stat"><strong className="stat-value num">{pct(d.r30)}</strong><span className="muted small">{avoid ? 'Bersih 30 hari' : '30 hari'}</span></div>
        <div className="card stat"><strong className="stat-value num">{pct(d.r90)}</strong><span className="muted small">{avoid ? 'Bersih 90 hari' : '90 hari'}</span></div>
      </div>
      {!avoid && <StrengthCard habit={habit} idx={idx} today={t} />}
      <h3 className="card-title">Kalender</h3>
      <ActivityCalendar data={d.heat} todayKey={t} onPick={habit.archived ? undefined : pick} hint="Ketuk tanggal untuk mengisi atau mengosongkan" />
      {vol && vol.days > 0 && (
        <section className="volume" aria-label="Jumlah">
          <h3 className="card-title">Jumlah per minggu</h3>
          <VolumeBars weeks={vol.weeks} unit={habit.unit} />
          <p className="muted small">Total {fmtNum(vol.total)} {habit.unit} dalam {vol.days} hari, rata-rata {fmtNum(Math.round(vol.average * 10) / 10)} per hari yang diisi. Terbanyak {fmtNum(vol.max!.value)} pada {longDate(vol.max!.date)}.</p>
        </section>
      )}
      {ask && (
        <ValueDialog habit={habit} date={ask} weekly={habit.frequency.kind === 'weeklyTotal'} value={Math.max(0, actions.valueOf(habit.id, ask))} onClose={() => setAsk(null)}
          onSave={(v) => { commit(habit, ask, v, `${habit.name}: ${fmtNum(v)} ${habit.unit}, ${shortDate(ask)}`); setAsk(null); }} />
      )}
      <h3 className="card-title" style={{ marginTop: 16 }}>Catatan</h3>
      {notes.length === 0 ? <p className="muted small">Belum ada catatan. Tambahkan lewat menu ⋯ di layar Hari Ini.</p> : (
        <ul className="notes-list">
          {notes.map((c) => (
            <li key={c.id}>
              {c.mood ? <span className="mood-face" title={MOODS[c.mood - 1]!.label}>{MOODS[c.mood - 1]!.face}</span> : <Glyph name="note" size={20} />}
              <div><strong className="small">{longDate(c.date)}</strong>{c.note && <p className="small">{c.note}</p>}{c.photo && <PhotoThumb id={c.photo} label={`Foto ${longDate(c.date)}`} />}</div>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
