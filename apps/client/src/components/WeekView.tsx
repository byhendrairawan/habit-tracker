import { type CheckIn, type DotState, type Habit, addDays, checkInId, dayDots, fromKey, habitOn, isAvoid, weekStart, weekday } from '@habit/core';
import { memo, useState } from 'react';
import { canFill, commit, quickSet } from '../lib/checkin';
import { soloIndex } from '../lib/data';
import { DAY_LONG, DAY_SHORT, fmtNum, progressLabel, shortDate } from '../lib/format';
import { useData } from '../lib/hooks';
import { actions, useStore } from '../lib/store';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { ValueDialog } from './ValueDialog';

const LABEL: Record<DotState, string> = { done: 'selesai', partial: 'sebagian', missed: 'terlewat', skip: 'dilewati', off: 'tidak terjadwal', pending: 'belum diisi', future: 'mendatang' };
const AVOID_LABEL: Partial<Record<DotState, string>> = { done: 'bersih', missed: 'terjadi', pending: 'bersih sejauh ini' };

/** Satu minggu dalam satu tabel: baris = kebiasaan, kolom = Senin sampai Minggu. Ketuk kotak untuk mengisi. */
export function WeekView({ habits, selected, todayKey, onSelect }: { habits: Habit[]; selected: string; todayKey: string; onSelect: (d: string) => void }) {
  const start = weekStart(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const { idx } = useData();
  const [ask, setAsk] = useState<{ habit: Habit; date: string } | null>(null);
  const shown = habits.filter((h) => !h.archived && h.startDate <= days[6]!);
  if (!shown.length) return <p className="muted center pad">Belum ada kebiasaan pada minggu ini.</p>;
  return (
    <div className="week-view">
      <table>
        <caption className="sr-only">Minggu {shortDate(days[0]!)} sampai {shortDate(days[6]!)}. Ketuk kotak untuk mengisi atau mengosongkan.</caption>
        <thead>
          <tr>
            <th scope="col"><span className="sr-only">Kebiasaan</span></th>
            {days.map((d) => (
              <th key={d} scope="col" className={d === todayKey ? 'today' : ''}>
                <button onClick={() => onSelect(d)} aria-label={`Buka ${DAY_LONG[weekday(d)]}, ${shortDate(d)}`}>{DAY_SHORT[weekday(d)]}<b className="num">{fromKey(d).getDate()}</b></button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {shown.map((h) => <WeekRow key={h.id} habit={h} days={idx.get(h.id)} start={start} todayKey={todayKey} onAsk={setAsk} />)}
        </tbody>
      </table>
      {ask && (
        <ValueDialog
          habit={ask.habit} date={ask.date} weekly value={Math.max(0, actions.valueOf(ask.habit.id, ask.date))}
          onClose={() => setAsk(null)}
          onSave={(v) => { commit(ask.habit, ask.date, v, `${ask.habit.name}: ${fmtNum(v)} ${ask.habit.unit}, ${shortDate(ask.date)}`); setAsk(null); }}
        />
      )}
    </div>
  );
}

const WeekRow = memo(function WeekRow({ habit, days, start, todayKey, onAsk }: { habit: Habit; days: Map<string, CheckIn> | undefined; start: string; todayKey: string; onAsk: (a: { habit: Habit; date: string }) => void }) {
  const dots = dayDots(habit, soloIndex(habit.id, days), start, addDays(start, 6), todayKey);
  const avoid = isAvoid(habit);
  return (
    <tr style={{ ['--habit' as string]: habit.color }}>
      <th scope="row"><span className="wk-name"><HabitTile icon={habit.icon} color={habit.color} size="sm" /><span>{habit.name}</span></span></th>
      {dots.map((d) => <WeekCell key={d.date} habit={habit} date={d.date} state={d.state} label={(avoid && AVOID_LABEL[d.state]) || LABEL[d.state]} onAsk={onAsk} />)}
    </tr>
  );
});

function WeekCell({ habit, date, state, label, onAsk }: { habit: Habit; date: string; state: DotState; label: string; onAsk: (a: { habit: Habit; date: string }) => void }) {
  const value = useStore((s) => { const c = s.checkins[checkInId(habit.id, date)]; return c && !c.deleted ? c.value : 0; });
  const avoid = isAvoid(habit);
  const then = habitOn(habit, date);
  const part = state === 'partial' ? Math.round(Math.min(1, value / then.target) * 100) : 0;
  const text = `${habit.name}, ${DAY_LONG[weekday(date)]} ${shortDate(date)}: ${label}${value > 0 && then.target > 1 ? ` (${progressLabel(then, value)})` : ''}`;
  return (
    <td className={state === 'future' ? 'future' : ''}>
      <button
        className={`wk ${avoid ? 'avoid ' : ''}${state}`} disabled={!canFill(habit, date)} title={text} aria-label={text} style={{ ['--part' as string]: `${part}%` }}
        onClick={() => (habit.frequency.kind === 'weeklyTotal' ? onAsk({ habit, date }) : quickSet(habit, date))}
      >
        {(state === 'done' || (avoid && state === 'pending')) && <Icon name={avoid ? 'shield' : 'check'} size={15} strokeWidth={avoid ? 1.6 : 2.6} />}
        {state === 'missed' && avoid && <Icon name="close" size={14} strokeWidth={2.4} />}
        {state === 'skip' && <Icon name="skip" size={13} />}
      </button>
    </td>
  );
}
