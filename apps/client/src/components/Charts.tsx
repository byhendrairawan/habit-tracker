import { type DayScore, fromKey, weekday } from '@habit/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { DAY_LONG, DAY_SHORT, MONTHS, fmtNum, shortDate } from '../lib/format';
import { Icon } from './Icon';

/** Batang 7 hari: isi = bagian yang selesai, dengan persentasenya di atas batang. */
export function WeekBars({ data }: { data: DayScore[] }) {
  return (
    <div className="bars" role="img" aria-label={`Penyelesaian 7 hari: ${data.map((d) => `${DAY_SHORT[weekday(d.date)]} ${d.done} dari ${d.due}`).join(', ')}`}>
      {data.map((d, i) => (
        <div className={`bar-col${i === data.length - 1 ? ' is-today' : ''}`} key={d.date}>
          <span className="bar-num num">{d.due ? `${Math.round((d.done / d.due) * 100)}%` : '–'}</span>
          <div className="bar-track" title={`${shortDate(d.date)}: ${d.done}/${d.due}`}>
            <div className="bar-fill" style={{ height: d.due ? `${(d.done / d.due) * 100}%` : 0 }} />
          </div>
          <span className="bar-label">{DAY_SHORT[weekday(d.date)]}</span>
        </div>
      ))}
    </div>
  );
}

/** Jumlah per minggu untuk kebiasaan berhitung; minggu ini diberi warna penuh. */
export function VolumeBars({ weeks, unit }: { weeks: { from: string; value: number }[]; unit: string }) {
  const max = Math.max(1, ...weeks.map((w) => w.value));
  return (
    <div className="vol-bars" role="img" aria-label={`Jumlah ${weeks.length} minggu: ${weeks.map((w) => `${shortDate(w.from)} ${fmtNum(w.value)} ${unit}`).join(', ')}`}>
      {weeks.map((w, i) => (
        <div key={w.from} className={i === weeks.length - 1 ? 'now' : ''} title={`Mulai ${shortDate(w.from)}: ${fmtNum(w.value)} ${unit}`}>
          <i style={{ height: `calc((100% - 20px) * ${w.value / max})` }} />
          <span>{i % 3 === 2 ? shortDate(w.from) : ''}</span>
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
        {[0, 0.5, 1].map((g) => (
          <line key={g} x1="0" x2={w} y1={y(g)} y2={y(g)} className="grid" vectorEffect="non-scaling-stroke" />
        ))}
        {area && <path d={area} className="trend-area" />}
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

const HEAT_GAP = 3;
const MIN_WEEKS = 26;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Keterangan warna kalender, sama di semua kalender. */
export const HeatScale = () => <span aria-hidden="true" className="heat-scale">Sedikit <span className="heat l1" /><span className="heat l2" /><span className="heat l3" /><span className="heat l4" /><span className="heat l5" /> Penuh</span>;

/** 0 tanpa jadwal, 1 kosong, 2 di bawah 50%, 3 di bawah 75%, 4 hari aktif (75% ke atas), 5 penuh. */
export const heatLevel = ({ due, done }: DayScore) => (!due ? 0 : done === 0 ? 1 : done >= due ? 5 : done / due < 0.5 ? 2 : done / due < 0.75 ? 3 : 4);

/**
 * Heatmap kalender: kolom = minggu (Senin di atas). Menampilkan sebanyak mungkin minggu
 * yang muat (minimal 26, sisanya digeser), dan memperbesar kotak agar memenuhi lebar kartu.
 */
export function Heatmap({ data, onPick }: { data: DayScore[]; onPick?: (date: string) => void }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<DayScore | null>(null);
  const allWeeks = useMemo(() => {
    if (!data.length) return [] as (DayScore | null)[][];
    const lead = (weekday(data[0]!.date) + 6) % 7;
    const cells: (DayScore | null)[] = [...Array(lead).fill(null), ...data];
    const out: (DayScore | null)[][] = [];
    for (let i = 0; i < cells.length; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [data]);
  // Berapa minggu muat dengan kotak minimal 14px; kotak diperbesar sampai 22px untuk mengisi sisa ruang.
  const fit = width ? Math.max(1, Math.floor((width + HEAT_GAP) / (14 + HEAT_GAP))) : MIN_WEEKS;
  const shown = Math.min(allWeeks.length, Math.max(MIN_WEEKS, fit));
  const weeks = allWeeks.slice(allWeeks.length - shown);
  const cell = width && shown <= fit ? Math.min(22, Math.floor((width - HEAT_GAP * (shown - 1)) / shown)) : 14;
  // Tampilkan minggu terbaru (kanan) saat kalender lebih lebar dari layar.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [shown, data.length]);
  if (!data.length) return null;
  const tip = (d: DayScore) => `${DAY_LONG[weekday(d.date)]}, ${shortDate(d.date)} ${fromKey(d.date).getFullYear()} · ${d.due ? `${d.done} dari ${d.due} selesai` : 'tidak ada jadwal'}`;
  return (
    <div className="heatmap-wrap" style={{ ['--cell' as string]: `${cell}px` }}>
      <div className="heat-days" aria-hidden="true">
        {['', 'Sen', '', 'Rab', '', 'Jum', '', 'Min'].map((l, i) => <span key={i}>{l}</span>)}
      </div>
      <div ref={box} className="heat-box">
        <div className="heatmap" ref={scroller} role="img" aria-label={`Kalender aktivitas ${weeks.length} minggu terakhir`} onMouseLeave={() => setHover(null)}>
          {weeks.map((w, i) => (
            <div className="heat-col" key={i}>
              <span className="heat-month">{monthLabel(w, i)}</span>
              {w.map((d, j) =>
                d ? <span key={j} className={`heat l${heatLevel(d)}${hover === d ? ' hl' : ''}`} title={tip(d)} onMouseEnter={() => setHover(d)} onClick={() => { setHover(d); onPick?.(d.date); }} /> : <span key={j} className="heat empty" />,
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="heat-legend">
        <span className="heat-tip" aria-live="polite">{hover ? tip(hover) : `${weeks.length} minggu terakhir`}</span>
        <span className="spacer" />
        <HeatScale />
      </div>
    </div>
  );
}

const MONTH_KEY = (k: string) => k.slice(0, 7);

/**
 * Kalender bulanan: kotak bertanggal yang diwarnai sesuai penyelesaian, cocok untuk HP
 * dan untuk data yang baru beberapa minggu. Ketuk tanggal untuk melihat detail hari itu.
 */
export function MonthCalendar({ data, todayKey, onPick, hint = 'Ketuk tanggal untuk detail', summary }: { data: DayScore[]; todayKey: string; onPick?: (date: string) => void; hint?: string; summary?: boolean }) {
  const months = useMemo(() => [...new Set(data.map((d) => MONTH_KEY(d.date)))], [data]);
  const [m, setM] = useState<string | null>(null);
  const month = m && months.includes(m) ? m : months[months.length - 1];
  const [sel, setSel] = useState<string | null>(null);
  if (!month) return null;
  const days = data.filter((d) => MONTH_KEY(d.date) === month);
  const first = fromKey(`${month}-01`);
  const lead = (first.getDay() + 6) % 7;
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const byDate = new Map(days.map((d) => [d.date, d]));
  const cells: (string | null)[] = [...Array(lead).fill(null)];
  for (let i = 1; i <= daysInMonth; i++) cells.push(`${month}-${String(i).padStart(2, '0')}`);
  const i = months.indexOf(month);
  const rate = (() => {
    const due = days.reduce((a, d) => a + d.due, 0);
    return due ? Math.round((days.reduce((a, d) => a + d.done, 0) / due) * 100) : null;
  })();
  const tip = (d: DayScore) => `${DAY_LONG[weekday(d.date)]}, ${shortDate(d.date)} · ${d.due ? `${d.done} dari ${d.due} selesai` : 'tidak ada jadwal'}`;
  const picked = sel ? byDate.get(sel) : undefined;
  const sum = (() => {
    if (!summary) return null;
    const past = days.filter((d) => d.due > 0 && d.date <= todayKey);
    const by = new Map<number, { due: number; done: number }>();
    for (const d of past) {
      const w = by.get(weekday(d.date)) ?? { due: 0, done: 0 };
      by.set(weekday(d.date), { due: w.due + d.due, done: w.done + d.done });
    }
    const best = [...by].sort((a, b) => b[1].done / b[1].due - a[1].done / a[1].due)[0];
    return { perfect: past.filter((d) => d.done >= d.due).length, some: past.filter((d) => d.done > 0).length, n: past.length, best: best && best[1].done ? DAY_LONG[best[0]] : '–', done: past.reduce((a, d) => a + d.done, 0) };
  })();
  return (
    <div className={sum ? 'month-wrap' : undefined}>
    <div className="month-cal">
      <div className="month-cal-head">
        <button className="icon-btn small" onClick={() => setM(months[i - 1]!)} disabled={i <= 0} aria-label="Bulan sebelumnya"><Icon name="left" size={18} /></button>
        <strong>{MONTHS[first.getMonth()]} {first.getFullYear()}</strong>
        {rate !== null && <span className="pill small">{rate}%</span>}
        <button className="icon-btn small" onClick={() => setM(months[i + 1]!)} disabled={i >= months.length - 1} aria-label="Bulan berikutnya"><Icon name="right" size={18} /></button>
      </div>
      <div className="month-grid" role="group" aria-label={`Kalender ${MONTHS[first.getMonth()]} ${first.getFullYear()}`}>
        {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((l) => <span key={l} className="mg-head" aria-hidden="true">{l}</span>)}
        {cells.map((k, j) => {
          if (!k) return <span key={j} />;
          const d = byDate.get(k);
          const lv = d ? heatLevel(d) : 0;
          const future = k > todayKey;
          return (
            <button
              key={k}
              className={`mg-day l${lv}${k === todayKey ? ' today' : ''}${sel === k ? ' sel' : ''}${future ? ' future' : ''}`}
              disabled={future || !d}
              onClick={() => { setSel(k); onPick?.(k); }}
              aria-label={d ? tip(d) : `${shortDate(k)}`}
              title={d ? tip(d) : undefined}
            >
              {Number(k.slice(8))}
            </button>
          );
        })}
      </div>
      <div className="heat-legend">
        <span className="heat-tip" aria-live="polite">{picked ? tip(picked) : onPick ? hint : ''}</span>
        <span className="spacer" />
        <HeatScale />
      </div>
    </div>
    {sum && (
      <dl className="month-sum" aria-label={`Ringkasan ${MONTHS[first.getMonth()]}`}>
        <div><dt>Penyelesaian</dt><dd>{rate === null ? '–' : `${rate}%`}</dd></div>
        <div><dt>Hari sempurna</dt><dd>{sum.perfect} <small>dari {sum.n}</small></dd></div>
        <div><dt>Hari terbaik</dt><dd>{sum.best}</dd></div>
        <div><dt>Kebiasaan selesai</dt><dd>{sum.done}</dd></div>
      </dl>
    )}
    </div>
  );
}

/**
 * Kalender aktivitas dengan dua tampilan: Bulan (default di layar sempit atau data
 * yang masih sedikit) dan Tahun (heatmap per minggu).
 */
export function ActivityCalendar({ data, todayKey, onPick, hint, summary }: { data: DayScore[]; todayKey: string; onPick?: (date: string) => void; hint?: string; summary?: boolean }) {
  const [box, width] = useWidth<HTMLDivElement>();
  const firstUsed = data.findIndex((d) => d.due > 0);
  const weeksUsed = firstUsed < 0 ? 0 : Math.ceil((data.length - firstUsed) / 7);
  const auto: 'month' | 'year' = (width && width < 520) || weeksUsed < 16 ? 'month' : 'year';
  const [mode, setMode] = useState<'month' | 'year' | null>(null);
  const view = mode ?? auto;
  // Sebelum datanya genap setahun, namanya "Riwayat": yang tampil memang baru sebagian tahun.
  const longName = weeksUsed >= 52 ? 'Tahun' : 'Riwayat';
  // Tampilan tahun dimulai dari minggu pertama yang punya jadwal (minimal 12 minggu), bukan kotak kosong setahun.
  const yearData = useMemo(() => {
    if (firstUsed < 0) return data.slice(-7 * 12);
    return data.slice(Math.max(0, Math.min(firstUsed, data.length - 7 * 12)));
  }, [data, firstUsed]);
  return (
    <div ref={box} className="activity-cal">
      <div className="segmented small cal-mode" role="group" aria-label="Tampilan kalender">
        <button className={view === 'month' ? 'on' : ''} aria-pressed={view === 'month'} onClick={() => setMode('month')}>Bulan</button>
        <button className={view === 'year' ? 'on' : ''} aria-pressed={view === 'year'} onClick={() => setMode('year')}>{longName}</button>
      </div>
      {view === 'month' ? <MonthCalendar data={data} todayKey={todayKey} onPick={onPick} hint={hint} summary={summary} /> : <Heatmap data={yearData} onPick={onPick} />}
    </div>
  );
}

/** Garis tren mini (rata-rata 7 hari) untuk kartu kategori. Nilai null = tidak terjadwal. */
export function Sparkline({ data, color = 'var(--primary)', width = 84, height = 30 }: { data: (number | null)[]; color?: string; width?: number; height?: number }) {
  const smooth = data.map((_, i) => {
    const win = data.slice(Math.max(0, i - 6), i + 1).filter((v): v is number => v !== null);
    return win.length ? win.reduce((a, b) => a + b, 0) / win.length : null;
  });
  const pts = smooth.map((v, i) => (v === null ? null : [(i / Math.max(1, data.length - 1)) * width, height - 3 - v * (height - 6)] as const)).filter((p) => p !== null);
  if (pts.length < 2) return <svg className="spark" width={width} height={height} aria-hidden="true" />;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1]!;
  return (
    <svg className="spark" width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      <path d={`${d} L${last[0].toFixed(1)} ${height} L${pts[0]![0].toFixed(1)} ${height} Z`} fill={color} opacity={0.12} />
      <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={last[0]} cy={last[1]} r={2.6} fill={color} />
    </svg>
  );
}
