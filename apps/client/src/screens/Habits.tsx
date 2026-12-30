import { type CheckIn, type Habit, TIME_OF_DAY_ORDER, addDays, catName, catKey, habitStreak, isAvoid, rateToDate } from '@habit/core';
import { memo, useMemo, useRef, useState } from 'react';
import { CatFilter, CategoryManager, useUsedCategories } from '../components/Categories';
import { EmptyState } from '../components/EmptyState';
import { Glyph } from '../components/Glyph';
import { Head } from '../components/Head';
import { HabitDetail, STREAK_UNIT } from '../components/HabitDetail';
import { Icon } from '../components/Icon';
import { SearchField } from '../components/Journal';
import { Menu } from '../components/Menu';
import { PauseDialog, pauseItem } from '../components/PauseDialog';
import { CardHead, HabitRing, TIME_ICON } from '../components/Ring';
import { isPaused } from '../lib/checkin';
import { soloIndex } from '../lib/data';
import { TIME_LABEL, clip, fmtNum, habitScheduleLabel, pct, shortDate } from '../lib/format';
import { SIDE_PANE, useData, useMedia, useToday } from '../lib/hooks';
import { ALL_IDEAS } from '../lib/ideas';
import { useFlip } from '../lib/motion';
import { lazyPart } from '../lib/parts';
import { haptic } from '../lib/platform';
import { useShell } from '../lib/shell';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';

const PackDialog = lazyPart(() => import('../components/PackDialog').then((m) => m.PackDialog));
const ScoreCard = lazyPart(() => import('../components/ScoreCard').then((m) => m.ScoreCard));

export function Habits({ onExplore, onEdit }: { onAdd: () => void; onExplore: () => void; onEdit: (h: Habit) => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const [showArchived, setShowArchived] = useState(false);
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
  const listRef = useFlip<HTMLUListElement>(`${activeCat}|${showArchived}`);
  const { openHabit, picked } = useShell();
  const wide = useMedia(SIDE_PANE);
  const shown = habits.find((h) => h.id === picked && !h.deleted) ?? list[0];
  const live = habits.filter((h) => !h.archived);
  const counts = (name: string) => habits.filter((h) => h.archived === showArchived && (!name || (!!h.category && catKey(h.category) === catKey(name)))).length;
  const routines = TIME_OF_DAY_ORDER.filter((x) => x !== 'anytime').map((x) => ({ key: x, items: live.filter((h) => h.timeOfDay === x && !isAvoid(h)) })).filter((g) => g.items.length > 1);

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
        return ev.clientY >= b.top && ev.clientY <= b.bottom && ev.clientX >= b.left && ev.clientX <= b.right;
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
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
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
      <Head title="Kebiasaan">
        <Menu label="Pilihan layar Kebiasaan" items={[
          { label: 'Jelajahi kebiasaan', icon: <Icon name="search" size={16} />, run: () => onExplore() },
          { label: 'Kategori', icon: <Icon name="tag" size={16} />, run: () => setManaging(true) },
          { label: 'Paket', icon: <Icon name="habits" size={16} />, run: () => setPacks(true) },
          { label: 'Kartu skor', icon: <Icon name="note" size={16} />, run: () => setScoring(true) },
        ]} />
      </Head>
      <div className={wide && shown ? 'cols' : undefined}>
      <div className="col">
      {habits.length > 0 && <div className="toolbar">
      <div className="segmented small" role="group" aria-label="Filter">
        <button className={!showArchived ? 'on' : ''} aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Aktif <span className="num">{habits.length - archivedCount}</span></button>
        <button className={showArchived ? 'on' : ''} aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Arsip{archivedCount > 0 && <> <span className="num">{archivedCount}</span></>}</button>
      </div>
      {habits.length > 6 && <SearchField value={q} onChange={setQ} label="Cari kebiasaan" />}
      {canSort && (
        <button className={`btn ghost sort-btn icon-on-phone${sort ? ' on' : ''}`} aria-pressed={sort} onClick={() => setSorting(!sort)}>{sort ? <Icon name="check" size={18} /> : <Icon name="sort" size={18} />}<span>{sort ? 'Selesai' : 'Urutkan'}</span></button>
      )}
      </div>}
      <CatFilter cats={cats} value={activeCat} onChange={setCat} count={counts} />
      {sort && <p className="muted small hint-line">Seret <Icon name="grip" size={14} strokeWidth={3} /> untuk mengubah urutan.</p>}
      {!habits.length ? (
        <EmptyState text="Kebiasaan yang kamu buat tersusun di sini." action={<button className="btn primary" onClick={() => onExplore()}>Jelajahi {ALL_IDEAS.length} kebiasaan</button>} />
      ) : list.length === 0 ? (
        <p className="muted center pad">{needle ? 'Tidak ada kebiasaan dengan nama itu.' : showArchived ? 'Tidak ada kebiasaan diarsipkan.' : 'Tidak ada kebiasaan aktif.'}</p>
      ) : (
        <ul className="manage-list" ref={listRef}>
          {list.map((h, i) => {
            return (
              <li key={h.id} data-id={h.id} className={`manage-row${dragId === h.id ? ' dragging' : ''}${wide && shown?.id === h.id ? ' picked' : ''}`} style={{ ['--habit' as string]: h.color }}>
                {sort && (
                  <button className="drag-handle" aria-label={`Urutkan ${h.name} (panah atas/bawah)`} title="Seret untuk mengurutkan"
                    onPointerDown={(e) => startDrag(h, e)} onKeyDown={(e) => onHandleKey(h, i, e)}>
                    <Icon name="grip" size={18} strokeWidth={3} />
                  </button>
                )}
                <RowBody habit={h} today={t} days={idx.get(h.id)} onOpen={openHabit} />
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
      )}
      {!showArchived && !activeCat && !needle && !sort && routines.length > 0 && (
        <div className="routines">
          {routines.map((g) => (
            <section key={g.key} className="pn" data-time={g.key} aria-label={`Rutinitas ${TIME_LABEL[g.key].toLowerCase()}`}>
              <CardHead icon={TIME_ICON[g.key]!} title={`Rutinitas ${TIME_LABEL[g.key].toLowerCase()}`} />
              <ul>
                {g.items.map((h) => (
                  <li key={h.id} style={{ ['--habit' as string]: h.color }}><button onClick={(e) => openHabit(h.id, e.currentTarget)}><Glyph name={h.icon} size={19} strokeWidth={1.7} /><span className="grow">{h.name}</span>{h.reminder && <span className="muted small num">{h.reminder}</span>}</button></li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      </div>
      {wide && shown && <aside className="col side" aria-label="Rincian"><HabitDetail habit={shown} /></aside>}
      </div>
      {pausing && <PauseDialog habit={pausing} onClose={() => setPausing(null)} />}
      {packs && <PackDialog onClose={() => setPacks(false)} />}
      {scoring && <ScoreCard onClose={() => setScoring(false)} />}
      {managing && <CategoryManager onClose={() => setManaging(false)} />}
    </section>
  );
}


/** Isi satu kartu; hanya digambar ulang bila kebiasaan itu sendiri yang berubah. */
const RowBody = memo(function RowBody({ habit: h, today: t, days, onOpen }: { habit: Habit; today: string; days: Map<string, CheckIn> | undefined; onOpen: (id: string, from?: Element | null) => void }) {
  const idx = soloIndex(h.id, days);
  const st = habitStreak(h, idx, t);
  const rate = rateToDate([h], idx, addDays(t, -29), t);
  const amount = isAvoid(h) || h.frequency.kind === 'weeklyTotal' || h.target <= 1 ? '' : `${fmtNum(h.target)} ${h.unit}`;
  return (
    <button className="habit-main" onClick={(e) => onOpen(h.id, e.currentTarget.parentElement)} aria-label={`Detail ${h.name}`}>
      <HabitRing icon={h.icon} color={h.color} value={rate ?? 0} size={56} />
      <span className="habit-text">
        <span className="habit-name">{h.name}</span>
        <span className="habit-meta">
          {isPaused(h, t) && <span className="paused">Dijeda sampai {shortDate(h.pausedUntil!)}</span>}
          <span>{habitScheduleLabel(h)}</span>
          {amount && <span>{amount}</span>}
          <span>{TIME_LABEL[h.timeOfDay].toLowerCase()}</span>
          {h.category && <span className="extra">{catName(h.category)}</span>}
        </span>
      </span>
      <span className="manage-stats" aria-label={`Streak ${st.current} ${STREAK_UNIT[st.unit]}, ${pct(rate)} dalam 30 hari`}>
        <b className="num" title="Selesai dalam 30 hari">{pct(rate)}</b>
        <span className="muted" title="Streak saat ini">{st.current} {STREAK_UNIT[st.unit]}</span>
      </span>
    </button>
  );
});
