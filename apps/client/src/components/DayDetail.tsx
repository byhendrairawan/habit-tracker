import { type DateKey, dayItems, habitOn, isAvoid, tasksOn } from '@habit/core';
import { useMemo } from 'react';
import { longDate, progressLabel, shortDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { actions, setState, useStore } from '../lib/store';
import { HabitTile, Glyph } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { MOODS } from './NoteDialog';
import { PhotoThumb } from './Photo';

/** Rincian satu tanggal dari kalender aktivitas: kebiasaan terjadwal, status, catatan. */
export function DayDetail({ date, onClose }: { date: DateKey; onClose: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const checkins = useStore((s) => s.checkins);
  const note = useStore((s) => { const d = s.days[date]; return d && !d.deleted ? d : undefined; });
  const taskMap = useStore((s) => s.tasks);
  const tasks = useMemo(() => tasksOn(Object.values(taskMap), date, t), [taskMap, date, t]);
  const day = useMemo(() => dayItems(habits.filter((h) => !h.archived), idx, date, t), [habits, idx, date, t]);
  const open = () => {
    setState({ selectedDate: date }, false);
    actions.setSettings({ todayView: 'day' });
    location.hash = '#hari-ini';
    onClose();
  };
  return (
    <Modal
      title={longDate(date)}
      onClose={onClose}
      footer={<><span className="muted small">{day.total ? `${day.done} dari ${day.total} selesai` : day.items.length ? 'Tidak ada yang wajib' : 'Tidak ada jadwal'}</span><span className="spacer" /><button className="btn primary" onClick={open}><Icon name="today" size={16} /> Buka di Hari Ini</button></>}
    >
      {day.items.length === 0 ? <p className="muted">Tidak ada kebiasaan terjadwal pada tanggal ini.</p> : (
        <ul className="day-detail">
          {day.items.map(({ habit: h, value, done, mini, skipped, flexible }) => {
            const c = checkins[`${h.id}:${date}`];
            const own = c && !c.deleted ? c : undefined;
            const avoid = isAvoid(h);
            const state = skipped ? 'Dilewati' : avoid ? (value > 0 ? `Terjadi ${value}×` : 'Bersih') : mini ? 'Versi kecil' : done ? 'Selesai' : value > 0 ? progressLabel(habitOn(h, date), value) : flexible ? 'Fleksibel' : 'Belum';
            return (
              <li key={h.id} className={done && !avoid ? 'ok' : skipped ? 'skip' : avoid && value > 0 ? 'bad' : ''}>
                <HabitTile icon={h.icon} color={h.color} size="sm" done={done && !avoid} />
                <span className="grow">
                  <strong>{h.name}</strong>
                  {own?.note && <span className="muted small dd-note">{own.note}</span>}
                  {own?.photo && <PhotoThumb id={own.photo} label={`Foto ${h.name}`} />}
                </span>
                {own?.mood ? <span className="mood-face" title={MOODS[own.mood - 1]!.label}>{MOODS[own.mood - 1]!.face}</span> : null}
                <span className="dd-state">{done && !avoid && <Glyph name="check" size={14} />} {state}</span>
              </li>
            );
          })}
        </ul>
      )}
      {tasks.length > 0 && (
        <>
          <h3 className="card-title dd-head">Tugas</h3>
          <ul className="day-detail">
            {tasks.map((x) => <li key={x.id} className={x.doneOn ? 'ok' : ''}><span className="grow">{x.text}</span><span className="dd-state">{x.doneOn && <Glyph name="check" size={14} />} {x.doneOn ? 'Selesai' : 'Belum'}</span></li>)}
          </ul>
        </>
      )}
      {note && (
        <>
          <h3 className="card-title dd-head">Catatan hari {note.mood ? <span className="mood-face" role="img" aria-label={MOODS[note.mood - 1]!.label} title={MOODS[note.mood - 1]!.label}>{MOODS[note.mood - 1]!.face}</span> : null}</h3>
          {note.note && <p className="day-note-text">{note.note}</p>}
          {note.photo && <PhotoThumb id={note.photo} label={`Foto ${shortDate(date)}`} />}
        </>
      )}
    </Modal>
  );
}
