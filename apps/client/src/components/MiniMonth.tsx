import { type Habit, dayScore, monthEnd, monthStart, addDays, weekday } from '@habit/core';
import { useEffect, useMemo, useState } from 'react';
import { DAY_SHORT, MONTHS, WEEK_ORDER, longDate, shiftMonth } from '../lib/format';
import { useData } from '../lib/hooks';
import { useSlide } from '../lib/motion';
import { Icon } from './Icon';
import { Ring } from './Ring';

/** Kalender kecil di kolom kanan: cincin tiap tanggal menunjukkan berapa yang selesai hari itu. */
export function MiniMonth({ habits, selected, todayKey, onSelect }: { habits: Habit[]; selected: string; todayKey: string; onSelect: (d: string) => void }) {
  const { idx } = useData();
  const [from, setFrom] = useState(monthStart(selected));
  useEffect(() => setFrom(monthStart(selected)), [selected]);
  const slide = useSlide<HTMLDivElement>(from);
  const days = useMemo(() => {
    const out: { date: string; r: number | null }[] = [];
    for (let k = from; k <= monthEnd(from); k = addDays(k, 1)) {
      const s = k <= todayKey ? dayScore(habits, idx, k) : null;
      out.push({ date: k, r: s?.due ? s.done / s.due : null });
    }
    return out;
  }, [habits, idx, from, todayKey]);
  return (
    <section className="card mini-month" aria-label={`Kalender ${MONTHS[Number(from.slice(5, 7)) - 1]}`}>
      <div className="ph">
        <h2 className="grow">{MONTHS[Number(from.slice(5, 7)) - 1]} {from.slice(0, 4)}</h2>
        <button className="icon-btn small" onClick={() => setFrom(shiftMonth(from, -1))} aria-label="Bulan sebelumnya"><Icon name="left" size={18} /></button>
        <button className="icon-btn small" onClick={() => setFrom(shiftMonth(from, 1))} aria-label="Bulan berikutnya"><Icon name="right" size={18} /></button>
      </div>
      <div className="cal num" ref={slide}>
        {WEEK_ORDER.map((d) => <span key={d} className="dw" aria-hidden="true">{DAY_SHORT[d]}</span>)}
        {Array.from({ length: (weekday(from) + 6) % 7 }, (_, i) => <span key={`x${i}`} />)}
        {days.map(({ date, r }) => (
          <button key={date} className={`cb${date === selected ? ' on' : ''}${date === todayKey ? ' now' : ''}${date > todayKey ? ' f' : ''}`} onClick={() => onSelect(date)} aria-pressed={date === selected} aria-label={`${longDate(date)}${r !== null ? `, ${Math.round(r * 100)}%` : ''}`}>
            <Ring value={r ?? 0} size={36} color="var(--primary)">{Number(date.slice(8))}</Ring>
          </button>
        ))}
      </div>
    </section>
  );
}
