import { type DayScore, fromKey, weekday } from '@habit/core';
import { useEffect, useId, useRef } from 'react';
import { DAY_SHORT, MONTHS, shortDate } from '../lib/format';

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

/** Rata-rata bergerak 7 hari (hanya hari yang punya jadwal); null bila belum ada data. */
export function movingAverage(data: DayScore[], window = 7): (number | null)[] {
  return data.map((_, i) => {
    let due = 0;
    let done = 0;
    for (let j = Math.max(0, i - window + 1); j <= i; j++) {
      due += data[j]!.due;
      done += data[j]!.done;
    }
    return due ? done / due : null;
  });
}

/** Tren: garis utama = rata-rata 7 hari, titik samar = nilai harian. */
export function TrendLine({ data, height = 120 }: { data: DayScore[]; height?: number }) {
  const gid = `tg${useId().replace(/:/g, '')}`;
  const w = 600;
  const h = height;
  const x = (i: number) => (data.length > 1 ? (i / (data.length - 1)) * w : w / 2);
  const y = (r: number) => h - 8 - r * (h - 16);
  const ma = movingAverage(data);
  const valid = ma.map((r, i) => (r === null ? null : { x: x(i), y: y(r) })).filter(Boolean) as { x: number; y: number }[];
  const path = valid.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = valid.length ? `${path} L${valid[valid.length - 1]!.x},${h} L${valid[0]!.x},${h} Z` : '';
  const dots = data.map((d, i) => (d.due ? `M${x(i).toFixed(1)},${y(d.done / d.due).toFixed(1)}h0` : '')).join('');
  const withDue = data.filter((d) => d.due);
  const avg = withDue.length ? withDue.reduce((a, d) => a + d.done / d.due, 0) / withDue.length : 0;
  const last = [...ma].reverse().find((r) => r !== null) ?? null;
  return (
    <figure className="trend-fig">
      <svg className="trend" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Tren ${data.length} hari, rata-rata ${Math.round(avg * 100)}%${last !== null ? `, rata-rata 7 hari terakhir ${Math.round(last * 100)}%` : ''}`}>
        <defs>
          <linearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="var(--primary)" stopOpacity=".22" />
            <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((g) => (
          <line key={g} x1="0" x2={w} y1={y(g)} y2={y(g)} className="grid" vectorEffect="non-scaling-stroke" />
        ))}
        {area && <path d={area} fill={`url(#${gid})`} />}
        {dots && <path d={dots} className="trend-dots" vectorEffect="non-scaling-stroke" />}
        {path && <path d={path} className="trend-line" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="trend-axis" aria-hidden="true"><span>100%</span><span>50%</span><span>0%</span></div>
      <figcaption className="trend-legend">
        <span><i className="lg-line" /> Rata-rata 7 hari{last !== null && <b className="num"> {Math.round(last * 100)}%</b>}</span>
        <span><i className="lg-dot" /> Harian</span>
      </figcaption>
    </figure>
  );
}

/** Label bulan di atas kolom minggu yang memuat tanggal 1 (atau kolom pertama). */
function monthLabel(w: (DayScore | null)[], i: number) {
  const days = w.filter(Boolean) as DayScore[];
  const first = days.find((d) => fromKey(d.date).getDate() === 1) ?? (i === 0 && fromKey(days[0]!.date).getDate() <= 21 ? days[0] : undefined);
  return first ? MONTHS[fromKey(first.date).getMonth()]!.slice(0, 3) : '';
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
        {['', 'Sen', '', 'Rab', '', 'Jum', '', 'Min'].map((l, i) => <span key={i}>{l}</span>)}
      </div>
      <div className="heatmap" ref={scroller} role="img" aria-label={`Kalender aktivitas ${data.length} hari`}>
        {weeks.map((w, i) => (
          <div className="heat-col" key={i}>
            <span className="heat-month">{monthLabel(w, i)}</span>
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
