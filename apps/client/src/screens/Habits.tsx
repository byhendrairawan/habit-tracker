import { type Habit, addDays, completionRate, habitStreak, series } from '@habit/core';
import { useMemo, useState } from 'react';
import { Heatmap } from '../components/Charts';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { TIME_LABEL, frequencyLabel, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { actions } from '../lib/store';

export function Habits({ onAdd, onEdit }: { onAdd: () => void; onEdit: (h: Habit) => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const [showArchived, setShowArchived] = useState(false);
  const [detail, setDetail] = useState<Habit | null>(null);
  const list = habits.filter((h) => h.archived === showArchived);
  const archivedCount = habits.filter((h) => h.archived).length;

  return (
    <section className="screen habits">
      <header className="screen-head">
        <div>
          <p className="eyebrow">{habits.length - archivedCount} aktif · {archivedCount} diarsipkan</p>
          <h1 className="title">Kebiasaan</h1>
        </div>
        <button className="btn primary" onClick={onAdd}><Icon name="plus" size={18} /> Baru</button>
      </header>
      <div className="segmented small" role="group" aria-label="Filter">
        <button className={!showArchived ? 'on' : ''} aria-pressed={!showArchived} onClick={() => setShowArchived(false)}>Aktif</button>
        <button className={showArchived ? 'on' : ''} aria-pressed={showArchived} onClick={() => setShowArchived(true)}>Arsip</button>
      </div>
      {list.length === 0 ? (
        <p className="muted center pad">{showArchived ? 'Tidak ada kebiasaan diarsipkan.' : 'Belum ada kebiasaan. Tekan "Baru" untuk memulai.'}</p>
      ) : (
        <ul className="manage-list">
          {list.map((h, i) => {
            const st = habitStreak(h, idx, t);
            const rate = completionRate([h], idx, addDays(t, -29), t);
            return (
              <li key={h.id} className="card manage-row" style={{ ['--habit' as string]: h.color }}>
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
                <span className="manage-actions">
                  {!showArchived && (
                    <>
                      <button className="icon-btn small" disabled={i === 0} onClick={() => actions.moveHabit(h.id, -1)} aria-label={`Naikkan ${h.name}`}><Icon name="up" size={16} /></button>
                      <button className="icon-btn small" disabled={i === list.length - 1} onClick={() => actions.moveHabit(h.id, 1)} aria-label={`Turunkan ${h.name}`}><Icon name="down" size={16} /></button>
                    </>
                  )}
                  <button className="icon-btn small" onClick={() => actions.updateHabit(h.id, { archived: !h.archived })} aria-label={h.archived ? `Pulihkan ${h.name}` : `Arsipkan ${h.name}`} title={h.archived ? 'Pulihkan' : 'Arsipkan'}><Icon name="archive" size={16} /></button>
                  <button className="icon-btn small" onClick={() => onEdit(h)} aria-label={`Ubah ${h.name}`}><Icon name="edit" size={16} /></button>
                </span>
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
