import { type CheckInIndex, type DotState, type Habit, dayDots, isAvoid, targetOn, valueOn } from '@habit/core';
import { memo, useCallback, useState } from 'react';
import { canFill, commit, quickSet } from '../lib/checkin';
import { fmtNum, shortDate } from '../lib/format';
import { actions } from '../lib/store';
import { ValueDialog } from './ValueDialog';

const CLS: Record<DotState, string> = { done: 'y', partial: 'p', missed: '', skip: 's', off: 'x', pending: '', future: 'f' };
const LABEL: Record<DotState, string> = { done: 'selesai', partial: 'sebagian', missed: 'terlewat', skip: 'dilewati', off: 'tidak terjadwal', pending: 'belum', future: 'mendatang' };

/** Satu kotak per hari: penuh = selesai, terisi dari bawah = sebagian, titik = bukan jadwalnya. */
export const Squares = memo(function Squares({ habit: h, idx, from, to, today, onPick, numbers }: {
  habit: Habit; idx: CheckInIndex; from: string; to: string; today: string; onPick?: (h: Habit, date: string) => void; numbers?: boolean;
}) {
  const avoid = isAvoid(h);
  return (
    <>
      {dayDots(h, idx, from, to, today).map(({ date, state }) => {
        const part = state === 'partial' ? Math.min(0.9, Math.max(0.12, valueOn(idx, h.id, date) / targetOn(h, date))) : 0;
        const label = avoid && state === 'done' ? 'bersih' : avoid && state === 'missed' ? 'terjadi' : LABEL[state];
        const off = !onPick || h.archived || !canFill(h, date);
        return (
          <button
            key={date} type="button" tabIndex={numbers ? undefined : -1} disabled={off}
            className={`ce ${CLS[state]}${avoid && state === 'missed' ? ' bad' : ''}${date === today ? ' now' : ''}`}
            style={part ? { ['--f' as string]: `${Math.round(part * 100)}%` } : undefined}
            aria-label={`${h.name}, ${shortDate(date)}, ${label}`} title={`${shortDate(date)}, ${label}`}
            onClick={off ? undefined : () => onPick(h, date)}
          ><i>{numbers ? Number(date.slice(8)) : null}</i></button>
        );
      })}
    </>
  );
});

/** Isi satu hari dari kotaknya: sekali ketuk selesai, yang berjumlah menanyakan angkanya. */
export function useFill() {
  const [ask, setAsk] = useState<{ h: Habit; date: string } | null>(null);
  const pick = useCallback((h: Habit, date: string) => {
    if (!canFill(h, date) || h.archived) return;
    if (h.target > 1 || h.frequency.kind === 'weeklyTotal') setAsk({ h, date });
    else quickSet(h, date);
  }, []);
  const dialog = ask && (
    <ValueDialog habit={ask.h} date={ask.date} weekly={ask.h.frequency.kind === 'weeklyTotal'} value={Math.max(0, actions.valueOf(ask.h.id, ask.date))} onClose={() => setAsk(null)}
      onSave={(v) => { commit(ask.h, ask.date, v, `${ask.h.name}: ${fmtNum(v)} ${ask.h.unit}, ${shortDate(ask.date)}`); setAsk(null); }} />
  );
  return { pick, dialog };
}
