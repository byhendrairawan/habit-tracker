import { type DateKey, addDays, fromKey, weekStart, weekday } from '@habit/core';
import { useRef } from 'react';
import { DAY_SHORT, MONTHS } from '../lib/format';
import { Icon } from './Icon';

export function DateStrip({ selected, todayKey, ratioFor, onSelect }: {
  selected: DateKey; todayKey: DateKey; ratioFor: (d: DateKey) => number | null; onSelect: (d: DateKey) => void;
}) {
  const start = weekStart(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const a = fromKey(days[0]!);
  const b = fromKey(days[6]!);
  const month = a.getMonth() === b.getMonth()
    ? `${MONTHS[a.getMonth()]} ${a.getFullYear()}`
    : `${MONTHS[a.getMonth()]!.slice(0, 3)}${a.getFullYear() !== b.getFullYear() ? ` ${a.getFullYear()}` : ''} – ${MONTHS[b.getMonth()]!.slice(0, 3)} ${b.getFullYear()}`;
  const picker = useRef<HTMLInputElement>(null);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const openPicker = () => {
    const el = picker.current;
    if (!el) return;
    try { el.showPicker(); } catch { el.focus(); el.click(); }
  };
  return (
    <div className="date-nav">
    <div className="month-row">
      <span className="month-label" aria-live="polite">{month}</span>
      <button className="chip small" onClick={openPicker} aria-label="Pilih tanggal dari kalender">
        <Icon name="today" size={15} /> Kalender
      </button>
      <input
        ref={picker} type="date" className="visually-hidden" tabIndex={-1} aria-hidden="true" value={selected} max={todayKey}
        onChange={(e) => e.target.value && onSelect(e.target.value)}
      />
    </div>
    <div className="date-strip" role="group" aria-label="Pilih tanggal"
      onPointerDown={(e) => { if (e.pointerType !== 'mouse') swipe.current = { x: e.clientX, y: e.clientY }; }}
      onPointerUp={(e) => {
        const s0 = swipe.current;
        swipe.current = null;
        if (!s0) return;
        const dx = e.clientX - s0.x;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(e.clientY - s0.y) * 1.5) onSelect(addDays(selected, dx < 0 ? 7 : -7));
      }}
      onPointerCancel={() => { swipe.current = null; }}
    >
      <button className="icon-btn" onClick={() => onSelect(addDays(selected, -7))} aria-label="Minggu sebelumnya">
        <Icon name="left" />
      </button>
      <div className="days">
        {days.map((d) => {
          const r = d <= todayKey ? ratioFor(d) : null;
          const cls = ['day', d === selected && 'sel', d === todayKey && 'today', d > todayKey && 'future'].filter(Boolean).join(' ');
          return (
            <button key={d} className={cls} onClick={() => onSelect(d)} aria-pressed={d === selected} aria-label={`${DAY_SHORT[weekday(d)]} ${fromKey(d).getDate()}${r !== null ? `, ${Math.round(r * 100)}%` : ''}`}>
              <span className="dow">{DAY_SHORT[weekday(d)]}</span>
              <span className="day-ring">
                <svg width="38" height="38" viewBox="0 0 38 38" aria-hidden="true">
                  <circle cx="19" cy="19" r="17" fill="none" stroke="var(--ring-track)" strokeWidth="2.5" />
                  {r !== null && r > 0 && (
                    <circle cx="19" cy="19" r="17" fill="none" stroke={r >= 1 ? 'var(--primary)' : 'var(--accent)'} strokeWidth="2.5" strokeLinecap="round"
                      strokeDasharray={106.8} strokeDashoffset={106.8 * (1 - Math.min(1, r))} transform="rotate(-90 19 19)" />
                  )}
                </svg>
                <span className="dnum">{fromKey(d).getDate()}</span>
              </span>
            </button>
          );
        })}
      </div>
      <button className="icon-btn" onClick={() => onSelect(addDays(selected, 7))} aria-label="Minggu berikutnya">
        <Icon name="right" />
      </button>
    </div>
    </div>
  );
}
