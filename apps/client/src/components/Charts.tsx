import { type DayScore, fromKey, weekday } from '@habit/core';
import { useEffect, useId, useRef } from 'react';
import { DAY_SHORT, shortDate } from '../lib/format';

/** Batang 7 hari: tinggi = jadwal, isi = selesai. */
export function WeekBars({ data }: { data: DayScore[] }) {
  const max = Math.max(1, ...data.map((d) => d.due));
  return (
    <div className="bars" role="img" aria-label={`Penyelesaian 7 hari: ${data.map((d) => `${DAY_SHORT[weekday(d.date)]} ${d.done} dari ${d.due}`).join(', ')}`}>
      {data.map((d, i) => (
        <div className={`bar-col${i === data.length - 1 ? ' is-today' : ''}`} key={d.date}>
          <div className="bar-track" style={{ height: `${(d.due / max) * 100}%` }} title={`${shortDate(d.date)}: ${d.done}/${d.due}`}>
            <div className="bar-fill" style={{ height: d.due ? `${(d.done / d.due) * 100}%` : 0 }} />
          </div>
          <span className="bar-label">{DAY_SHORT[weekday(d.date)]}</span>
        </div>
      ))}
    </div>
  );
}

/** Garis tren persentase harian (mis. 30 hari). */
export function TrendLine({ data, height = 120 }: { data: DayScore[]; height?: number }) {
  const gid = `tg${useId().replace(/:/g, '')}`;
  const w = 600;
  const h = height;
  const pts = data.map((d, i) => {
    const r = d.due ? d.done / d.due : null;
    return { x: data.length > 1 ? (i / (data.length - 1)) * w : w / 2, y: r === null ? null : h - 8 - r * (h - 16), d };
  });
  const valid = pts.filter((p) => p.y !== null) as { x: number; y: number }[];
  const path = valid.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = valid.length ? `${path} L${valid[valid.length - 1]!.x},${h} L${valid[0]!.x},${h} Z` : '';
  const avg = valid.length ? data.reduce((a, d) => a + (d.due ? d.done / d.due : 0), 0) / data.filter((d) => d.due).length : 0;
  return (
    <svg className="trend" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Tren ${data.length} hari, rata-rata ${Math.round(avg * 100)}%`}>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--primary)" stopOpacity=".28" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((g) => (
        <line key={g} x1="0" x2={w} y1={h - 8 - g * (h - 16)} y2={h - 8 - g * (h - 16)} className="grid" />
      ))}
      {area && <path d={area} fill={`url(#${gid})`} />}
      {path && <path d={path} className="trend-line" vectorEffect="non-scaling-stroke" />}
    </svg>
  );
}

/** Heatmap kalender: kolom = minggu (Senin di atas). */
export function Heatmap({ data }: { data: DayScore[] }) {
  if (!data.length) return null;
  const first = data[0]!;
  const lead = (weekday(first.date) + 6) % 7;
  const cells: (DayScore | null)[] = [...Array(lead).fill(null), ...data];
  const weeks: (DayScore | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const scroller = useRef<HTMLDivElement>(null);
  // Tampilkan minggu terbaru (kanan) saat kalender lebih lebar dari layar.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [data.length]);
  const level = (d: DayScore) => (!d.due ? 0 : d.done === 0 ? 1 : d.done / d.due < 0.5 ? 2 : d.done < d.due ? 3 : 4);
  return (
    <div className="heatmap-wrap">
      <div className="heat-days" aria-hidden="true">
        {['S', '', 'R', '', 'J', '', 'M'].map((l, i) => <span key={i}>{l}</span>)}
      </div>
      <div className="heatmap" ref={scroller} role="img" aria-label={`Kalender aktivitas ${data.length} hari`}>
        {weeks.map((w, i) => (
          <div className="heat-col" key={i}>
            {w.map((d, j) =>
              d ? <span key={j} className={`heat l${level(d)}`} title={`${shortDate(d.date)} ${fromKey(d.date).getFullYear()}: ${d.done}/${d.due}`} /> : <span key={j} className="heat empty" />,
            )}
          </div>
        ))}
      </div>
      <div className="heat-legend" aria-hidden="true">
        Sedikit <span className="heat l1" /><span className="heat l2" /><span className="heat l3" /><span className="heat l4" /> Penuh
      </div>
    </div>
  );
}
