import { type CheckInIndex, type Habit, addDays, dayScore, fromKey, monthEnd, monthStart, weekday } from '@habit/core';
import { useMemo } from 'react';
import { DAY_LONG, DAY_SHORT, MONTHS, WEEK_ORDER, fmtNum, shiftMonth, shortDate } from '../lib/format';
import { useStore } from '../lib/store';
import { Icon } from './Icon';
import { MOODS } from './NoteDialog';

/** Satu bulan sebagai kalender: berapa yang selesai, suasana hati, dan tugas tiap hari. Ketuk untuk membuka harinya. */
export function MonthView({ habits, idx, selected, todayKey, onMove, onSelect }: { habits: Habit[]; idx: CheckInIndex; selected: string; todayKey: string; onMove: (d: string) => void; onSelect: (d: string) => void }) {
  const from = monthStart(selected);
  const to = monthEnd(selected);
  const notes = useStore((s) => s.days);
  const taskMap = useStore((s) => s.tasks);
  // Tugas selesai dihitung di hari selesainya, yang belum di tanggal jadwalnya (yang terlewat: hari ini).
  const tasks = useMemo(() => {
    const by = new Map<string, { open: number; done: number }>();
    for (const x of Object.values(taskMap)) {
      if (x.deleted) continue;
      const k = x.doneOn ?? (x.date < todayKey ? todayKey : x.date);
      const c = by.get(k) ?? { open: 0, done: 0 };
      if (x.doneOn) c.done++; else c.open++;
      by.set(k, c);
    }
    return by;
  }, [taskMap, todayKey]);
  const days = useMemo(() => {
    const out: { date: string; done: number; due: number }[] = [];
    for (let k = from; k <= to; k = addDays(k, 1)) {
      const s = k <= todayKey ? dayScore(habits, idx, k) : { done: 0, due: 0 };
      out.push({ date: k, done: s.done, due: s.due });
    }
    return out;
  }, [habits, idx, from, to, todayKey]);
  const past = days.filter((d) => d.due > 0);
  const due = past.reduce((a, d) => a + d.due, 0);
  const rate = due ? Math.round((past.reduce((a, d) => a + d.done, 0) / due) * 100) : null;
  const moods = days.flatMap((d) => { const n = notes[d.date]; return n && !n.deleted && n.mood ? [n.mood] : []; });
  const mood = moods.length ? moods.reduce((a, b) => a + b, 0) / moods.length : null;
  const doneTasks = days.reduce((a, d) => a + (tasks.get(d.date)?.done ?? 0), 0);
  const d0 = fromKey(from);
  const title = `${MONTHS[d0.getMonth()]} ${d0.getFullYear()}`;
  return (
    <section className="card month-view" aria-label={`Kalender ${title}`}>
      <div className="mv-head">
        <h2 className="card-title">{title}</h2>
        <button className="icon-btn" onClick={() => onMove(shiftMonth(selected, -1))} aria-label="Bulan sebelumnya"><Icon name="left" size={18} /></button>
        <button className="icon-btn" onClick={() => onMove(shiftMonth(selected, 1))} aria-label="Bulan berikutnya"><Icon name="right" size={18} /></button>
      </div>
      <div className="mv-grid">
        {WEEK_ORDER.map((d) => <span key={d} className="mv-dow" aria-hidden="true">{DAY_SHORT[d]}</span>)}
        {Array.from({ length: (weekday(from) + 6) % 7 }, (_, i) => <span key={`x${i}`} />)}
        {days.map((d) => {
          const n = notes[d.date];
          const m = n && !n.deleted ? n.mood : undefined;
          const note = !!n && !n.deleted && !!n.note;
          const tk = tasks.get(d.date);
          const r = d.due ? d.done / d.due : 0;
          const text = [
            `${DAY_LONG[weekday(d.date)]} ${shortDate(d.date)}`, d.due ? `${d.done} dari ${d.due} kebiasaan selesai` : '', m ? `suasana hati ${MOODS[m - 1]!.label.toLowerCase()}` : '',
            tk?.open ? `${tk.open} tugas` : '', tk?.done ? `${tk.done} tugas selesai` : '', note ? 'ada catatan' : '',
          ].filter(Boolean).join(', ');
          return (
            <button key={d.date} className={`mv-day${d.date === todayKey ? ' today' : ''}${d.date === selected ? ' sel' : ''}${d.date > todayKey ? ' future' : ''}${d.due && r >= 1 ? ' full' : ''}`} onClick={() => onSelect(d.date)} aria-label={text} title={text}>
              <span className="mv-top"><span className="num">{Number(d.date.slice(8))}</span>{m && <span className="mood-face" aria-hidden="true">{MOODS[m - 1]!.face}</span>}</span>
              <span className="mv-marks" aria-hidden="true">{tk?.open ? <i className="t-open" /> : tk?.done ? <i className="t-done" /> : null}{note && <Icon name="note" size={12} />}</span>
              <span className="mv-bar" aria-hidden="true">{d.due > 0 && <i style={{ width: `${r * 100}%` }} />}</span>
            </button>
          );
        })}
      </div>
      <dl className="mv-sum">
        <div><dt>Kebiasaan selesai</dt><dd>{rate === null ? '–' : `${rate}%`}</dd></div>
        <div><dt>Hari sempurna</dt><dd>{past.filter((d) => d.done >= d.due).length} <small>dari {past.length}</small></dd></div>
        <div><dt>Tugas selesai</dt><dd>{doneTasks}</dd></div>
        <div><dt>Suasana hati</dt><dd>{mood === null ? '–' : <>{MOODS[Math.round(mood) - 1]!.label} <small>{fmtNum(Math.round(mood * 10) / 10)} dari 5</small></>}</dd></div>
      </dl>
    </section>
  );
}
