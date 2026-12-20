import type { Habit } from '@habit/core';
import { frequencyLabel, progressLabel } from '../lib/format';
import { celebrate } from '../lib/platform';
import { actions } from '../lib/store';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { ProgressRing } from './ProgressRing';

export const stepFor = (h: Habit) => (h.target >= 20 ? 5 : 1);

export function HabitRow({ habit, value, done, date, locked, onEdit }: {
  habit: Habit; value: number; done: boolean; date: string; locked?: boolean; onEdit: (h: Habit) => void;
}) {
  const multi = habit.target > 1;
  const step = stepFor(habit);
  const onMain = () => {
    if (locked) return;
    if (!multi || done) actions.toggle(habit.id, date);
    else actions.setValue(habit.id, date, Math.min(habit.target, value + step));
    if (!done && (!multi || value + step >= habit.target)) celebrate(habit.id, date);
  };
  const mainLabel = done
    ? `Batalkan ${habit.name}`
    : multi
      ? `Tambah ${step} ${habit.unit} untuk ${habit.name}`
      : `Tandai ${habit.name} selesai`;
  return (
    <li className={`habit-row${done ? ' is-done' : ''}`} style={{ ['--habit' as string]: habit.color }}>
      <button className="habit-main" onClick={() => onEdit(habit)} aria-label={`Ubah ${habit.name}`}>
        <HabitTile icon={habit.icon} color={habit.color} done={done} />
        <span className="habit-text">
          <span className="habit-name">{habit.name}</span>
          <span className="habit-sub">
            {multi && <span className="mini-bar" aria-hidden="true"><i style={{ width: `${Math.min(100, (value / habit.target) * 100)}%` }} /></span>}
            {multi ? progressLabel(habit, value) : frequencyLabel(habit.frequency)}
            {habit.reminder && <><i className="sep" aria-hidden="true" /><span className="rem"><Icon name="bell" size={12} /> {habit.reminder}</span></>}
          </span>
        </span>
      </button>
      <div className="habit-actions">
        {multi && value > 0 && !done && !locked && (
          <button className="icon-btn small" onClick={() => actions.setValue(habit.id, date, Math.max(0, value - step))} aria-label={`Kurangi ${step} ${habit.unit}`}>
            <Icon name="minus" size={16} />
          </button>
        )}
        <button className={`check-btn${done ? ' on' : ''}`} onClick={onMain} disabled={locked} aria-pressed={done} aria-label={mainLabel} title={locked ? 'Tidak bisa mengisi tanggal mendatang' : mainLabel}>
          {multi && !done ? (
            <ProgressRing value={value / habit.target} size={42} stroke={3.5} color="var(--habit)" track="var(--ring-track)" label={progressLabel(habit, value)}>
              <Icon name="plus" size={16} />
            </ProgressRing>
          ) : (
            <Icon name="check" size={20} strokeWidth={2.4} />
          )}
        </button>
      </div>
    </li>
  );
}
