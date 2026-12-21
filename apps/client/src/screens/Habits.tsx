import { type Habit, addDays, completionRate, habitStreak, series } from '@habit/core';
import { useMemo, useRef, useState } from 'react';
import { Heatmap } from '../components/Charts';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { TIME_LABEL, frequencyLabel, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { haptic } from '../lib/platform';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';
import { Menu } from '../components/Menu';

export function Habits({ onAdd, onEdit }: { onAdd: () => void; onEdit: (h: Habit) => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const [showArchived, setShowArchived] = useState(false);
  const [detail, setDetail] = useState<Habit | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const list = habits.filter((h) => h.archived === showArchived);
  const archivedCount = habits.filter((h) => h.archived).length;
  const listRef = useRef<HTMLUListElement>(null);

  const archive = (h: Habit) => {
    actions.updateHabit(h.id, { archived: !h.archived });
    toast({ title: h.archived ? `${h.name} dipulihkan` : `${h.name} diarsipkan`, icon: 'undo', action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { archived: h.archived }) } });
  };
  const remove = (h: Habit) => {
    actions.deleteHabit(h.id);
    toast({ title: `${h.name} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { deleted: false }) } });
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
        <div>
          <p className="eyebrow">{habits.length - archivedCount} aktif · {archivedCount} diarsipkan</p>
          <h1 className="title">Kebiasaan</h1>
        </div>
        <button className="btn primary wide-only" onClick={onAdd}><Icon name="plus" size={18} /> Baru</button>
      </header>
      <div className="segmented small" role="group" aria-label="Filter">
        <button className={!showArchived ? 'on' : ''} aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Aktif</button>
        <button className={showArchived ? 'on' : ''} aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Arsip</button>
      </div>
      {!showArchived && list.length > 1 && <p className="muted small hint-line">Seret <Icon name="grip" size={14} strokeWidth={3} /> untuk mengubah urutan.</p>}
      {list.length === 0 ? (
        <p className="muted center pad">{showArchived ? 'Tidak ada kebiasaan diarsipkan.' : 'Belum ada kebiasaan. Tekan + untuk memulai.'}</p>
      ) : (
        <ul className="manage-list" ref={listRef}>
          {list.map((h, i) => {
            const st = habitStreak(h, idx, t);
            const rate = completionRate([h], idx, addDays(t, -29), t);
            return (
              <li key={h.id} data-id={h.id} className={`card manage-row${dragId === h.id ? ' dragging' : ''}`} style={{ ['--habit' as string]: h.color }}>
                {!showArchived && (
                  <button className="drag-handle" aria-label={`Urutkan ${h.name} (panah atas/bawah)`} title="Seret untuk mengurutkan"
                    onPointerDown={(e) => startDrag(h, e)} onKeyDown={(e) => onHandleKey(h, i, e)}>
                    <Icon name="grip" size={18} strokeWidth={3} />
                  </button>
                )}
                <button className="habit-main" onClick={() => setDetail(h)} aria-label={`Detail ${h.name}`}>
                  <HabitTile icon={h.icon} color={h.color} />
                  <span className="habit-text">
                    <span className="habit-name">{h.name}</span>
                    <span className="habit-sub">{frequencyLabel(h.frequency)}<i className="sep" aria-hidden="true" />{TIME_LABEL[h.timeOfDay]}<i className="sep" aria-hidden="true" />{h.target} {h.unit}</span>
                  </span>
                </button>
                <span className="manage-stats" aria-label={`Streak ${st.current}, 30 hari ${pct(rate)}`}>
                  <span><Glyph name="flame" size={16} /> {st.current}</span>
                  <span className="muted">{pct(rate)}</span>
                </span>
                <Menu
                  label={`Pilihan untuk ${h.name}`}
                  items={[
                    { label: 'Ubah', icon: <Icon name="edit" size={16} />, run: () => onEdit(h) },
                    { label: h.archived ? 'Pulihkan' : 'Arsipkan', icon: <Icon name="archive" size={16} />, run: () => archive(h) },
                    { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: () => remove(h) },
                  ]}
                />
              </li>
            );
          })}
        </ul>
      )}
      {detail && <HabitDetail habit={detail} onClose={() => setDetail(null)} onEdit={() => { setDetail(null); onEdit(detail); }} />}
    </section>
  );
}

function HabitDetail({ habit, onClose, onEdit }: { habit: Habit; onClose: () => void; onEdit: () => void }) {
  const { idx } = useData();
  const t = useToday();
  const d = useMemo(() => ({
    st: habitStreak(habit, idx, t),
    r30: completionRate([habit], idx, addDays(t, -29), t),
    r90: completionRate([habit], idx, addDays(t, -89), t),
    heat: series([{ ...habit, archived: false }], idx, addDays(t, -7 * 17 + 1), t),
  }), [habit, idx, t]);
  const unit = d.st.unit === 'days' ? 'hari' : 'minggu';
  return (
    <Modal title={habit.name} onClose={onClose} wide footer={<><span className="spacer" /><button className="btn primary" onClick={onEdit}><Icon name="edit" size={16} /> Ubah</button></>}>
      <div className="form-preview" style={{ marginBottom: 16 }}>
        <HabitTile icon={habit.icon} color={habit.color} size="lg" />
        <div><strong>{habit.name}</strong><p className="muted small">{frequencyLabel(habit.frequency)} · target {habit.target} {habit.unit}</p></div>
      </div>
      <div className="stats-grid four">
        <div className="card stat"><strong className="stat-value num">{d.st.current}</strong><span className="muted small">Streak ({unit})</span></div>
        <div className="card stat"><strong className="stat-value num">{d.st.best}</strong><span className="muted small">Terbaik ({unit})</span></div>
        <div className="card stat"><strong className="stat-value num">{pct(d.r30)}</strong><span className="muted small">30 hari</span></div>
        <div className="card stat"><strong className="stat-value num">{pct(d.r90)}</strong><span className="muted small">90 hari</span></div>
      </div>
      <h3 className="card-title"><Glyph name="today" size={18} /> Kalender 17 minggu</h3>
      <Heatmap data={d.heat} />
      <p className="muted small">{frequencyLabel(habit.frequency)} · target {habit.target} {habit.unit} · mulai {habit.startDate}</p>
    </Modal>
  );
}
