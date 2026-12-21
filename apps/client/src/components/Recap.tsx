import { type DateKey, type WeeklyRecap, fromKey, plantOf, weekday, weeklyRecap } from '@habit/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DAY_LONG, DAY_SHORT, MONTHS } from '../lib/format';
import { useData } from '../lib/hooks';
import { CountUp, Flame } from './Flame';
import { PlantArt } from './Garden';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { useFocusTrap } from './Modal';

const SLIDE_MS = 6000;
const SEEN_KEY = 'habit-tracker:recap-seen';

export function recapRange(r: Pick<WeeklyRecap, 'from' | 'to'>) {
  const a = fromKey(r.from);
  const b = fromKey(r.to);
  return a.getMonth() === b.getMonth()
    ? `${a.getDate()}–${b.getDate()} ${MONTHS[b.getMonth()]}`
    : `${a.getDate()} ${MONTHS[a.getMonth()]!.slice(0, 3)} – ${b.getDate()} ${MONTHS[b.getMonth()]!.slice(0, 3)}`;
}

/** Rekap minggu `from` sudah dilihat (atau ditutup) di perangkat ini. */
export const recapSeen = (from: DateKey) => {
  try {
    return localStorage.getItem(SEEN_KEY) === from;
  } catch {
    return false;
  }
};
export const markRecapSeen = (from: DateKey) => {
  try {
    localStorage.setItem(SEEN_KEY, from);
  } catch {
    /* abaikan */
  }
};

function closing(rate: number | null) {
  if (rate === null) return 'Minggu baru, halaman baru.';
  if (rate >= 0.9) return 'Minggu yang luar biasa. Jaga ritmenya!';
  if (rate >= 0.7) return 'Konsisten dan stabil. Terus begitu.';
  if (rate >= 0.4) return 'Fondasinya sudah ada. Minggu ini sedikit lagi.';
  return 'Tidak apa-apa. Mulai lagi dari satu kebiasaan kecil.';
}

/**
 * Rekap mingguan ala "story": kartu layar penuh yang bergeser otomatis.
 * Ketuk kanan/kiri (atau panah) untuk pindah, tahan untuk jeda, Esc untuk tutup.
 */
export function RecapStory({ from, onClose, onShare }: { from: DateKey; onClose: () => void; onShare?: () => void }) {
  const { habits, idx } = useData();
  const r = useMemo(() => weeklyRecap(habits, idx, from), [habits, idx, from]);
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    markRecapSeen(from);
    onClose();
  }, [from, onClose]);
  useFocusTrap(ref, close);

  const slides = useMemo(() => buildSlides(r, habits, idx, close, onShare), [r, habits, idx, close, onShare]);
  const n = slides.length;
  const go = useCallback((d: number) => {
    setElapsed(0);
    setI((x) => Math.max(0, Math.min(n - 1, x + d)));
  }, [n]);

  useEffect(() => {
    if (paused || i >= n - 1) return;
    const t0 = performance.now() - elapsed;
    const id = setInterval(() => {
      const e = performance.now() - t0;
      if (e >= SLIDE_MS) go(1);
      else setElapsed(e);
    }, 80);
    return () => clearInterval(id);
  }, [i, paused, n, go]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
      if (e.key === ' ') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  const tapStart = useRef(0);
  const onDown = () => {
    tapStart.current = performance.now();
    setPaused(true);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setPaused(false);
    if (performance.now() - tapStart.current > 300) return; // tahan = jeda, bukan pindah
    if ((e.target as HTMLElement).closest('button')) return;
    const box = e.currentTarget.getBoundingClientRect();
    go(e.clientX - box.left < box.width * 0.33 ? -1 : 1);
  };

  return (
    <div className="story-backdrop">
      <div className={`story s${i}`} role="dialog" aria-modal="true" aria-label={`Rekap mingguan ${recapRange(r)}`} ref={ref}>
        <div className="story-bars" aria-hidden="true">
          {slides.map((_, j) => <i key={j}><b style={{ width: j < i ? '100%' : j === i ? `${i === n - 1 ? 100 : Math.min(100, (elapsed / SLIDE_MS) * 100)}%` : 0 }} /></i>)}
        </div>
        <header className="story-head">
          <span>Rekap mingguan · {recapRange(r)}</span>
          <button className="icon-btn" onClick={() => setPaused((p) => !p)} aria-label={paused ? 'Lanjutkan' : 'Jeda'}><Icon name={paused ? 'play' : 'pause'} size={18} /></button>
          <button className="icon-btn" onClick={close} aria-label="Tutup rekap"><Icon name="close" size={20} /></button>
        </header>
        <div className="story-body" onPointerDown={onDown} onPointerUp={onUp} onPointerCancel={() => setPaused(false)} aria-live="polite">
          <div className="story-slide" key={i}>{slides[i]}</div>
        </div>
        <nav className="story-nav">
          <button className="icon-btn" onClick={() => go(-1)} disabled={i === 0} aria-label="Kartu sebelumnya"><Icon name="left" size={20} /></button>
          <span className="num">{i + 1} / {n}</span>
          <button className="icon-btn" onClick={() => go(1)} disabled={i === n - 1} aria-label="Kartu berikutnya"><Icon name="right" size={20} /></button>
        </nav>
      </div>
    </div>
  );
}

function buildSlides(r: WeeklyRecap, habits: ReturnType<typeof useData>['habits'], idx: ReturnType<typeof useData>['idx'], close: () => void, onShare?: () => void) {
  const pctNum = r.rate === null ? 0 : Math.round(r.rate * 100);
  const delta = r.rate !== null && r.prevRate !== null ? Math.round((r.rate - r.prevRate) * 100) : null;
  const max = Math.max(1, ...r.days.map((d) => d.due));
  const slides = [
    <div className="st-center" key="a">
      <p className="st-eyebrow">Minggumu</p>
      <p className="st-big num"><CountUp value={pctNum} suffix="%" /></p>
      <p className="st-sub">kebiasaan terjadwal selesai</p>
      {delta !== null && <p className={`st-chip ${delta >= 0 ? 'up' : 'down'}`}>{delta >= 0 ? `Naik ${delta} poin` : `Turun ${-delta} poin`} dari minggu sebelumnya</p>}
    </div>,
    <div className="st-center" key="b">
      <p className="st-eyebrow">Ritme harian</p>
      <div className="st-bars" role="img" aria-label={r.days.map((d) => `${DAY_SHORT[weekday(d.date)]} ${d.done} dari ${d.due}`).join(', ')}>
        {r.days.map((d) => (
          <div key={d.date} className={r.bestDay?.date === d.date ? 'best' : ''}>
            <span className="track" style={{ height: `${(Math.max(d.due, 0.4) / max) * 100}%` }}><span className="fill" style={{ height: d.due ? `${(d.done / d.due) * 100}%` : 0 }} /></span>
            <small>{DAY_SHORT[weekday(d.date)]}</small>
          </div>
        ))}
      </div>
      {r.bestDay ? <p className="st-title">Hari terbaik: {DAY_LONG[weekday(r.bestDay.date)]}</p> : <p className="st-title">Belum ada jadwal minggu itu</p>}
      <p className="st-sub">{r.perfectDays > 0 ? `${r.perfectDays} hari sempurna minggu ini` : r.bestDay ? `${r.bestDay.done} dari ${r.bestDay.due} kebiasaan selesai` : ''}</p>
    </div>,
  ];
  if (r.star) {
    slides.push(
      <div className="st-center" key="c">
        <p className="st-eyebrow">Kebiasaan bintang</p>
        <span className="st-tile"><HabitTile icon={r.star.habit.icon} color={r.star.habit.color} size="lg" done /></span>
        <p className="st-title">{r.star.habit.name}</p>
        <p className="st-sub">{Math.round(r.star.rate * 100)}% selesai sepanjang minggu</p>
        {r.needs && (
          <p className="st-chip">Perlu perhatian: {r.needs.habit.name} ({Math.round(r.needs.rate * 100)}%). Coba kecilkan targetnya.</p>
        )}
      </div>,
    );
  }
  if (r.topStreak || r.grew.length) {
    slides.push(
      <div className="st-center" key="d">
        <p className="st-eyebrow">Api & kebun</p>
        {r.topStreak && (
          <>
            <Flame n={r.topStreak.current * (r.topStreak.unit === 'days' ? 1 : 7)} size={72} />
            <p className="st-title">{r.topStreak.current} {r.topStreak.unit === 'days' ? 'hari' : r.topStreak.unit === 'weeks' ? 'minggu' : 'bulan'} beruntun</p>
            <p className="st-sub">{r.topStreak.habit.name}</p>
          </>
        )}
        {r.grew.length > 0 && (
          <>
            <div className="st-plants">
              {r.grew.slice(0, 5).map((g) => {
                const p = plantOf(g.habit, idx, r.to);
                return <span key={g.habit.id} title={`${g.habit.name}: ${g.name}`}><PlantArt level={p.level} color={g.habit.color} size={48} /><small>{g.habit.name}</small></span>;
              })}
            </div>
            <p className="st-sub">{r.grew.length} tanaman naik tahap minggu ini</p>
          </>
        )}
      </div>,
    );
  }
  slides.push(
    <div className="st-center" key="e">
      <p className="st-eyebrow">Total</p>
      <p className="st-big num"><CountUp value={r.completed} /></p>
      <p className="st-sub">kebiasaan diselesaikan dari {habits.filter((h) => !h.archived).length} kebiasaan aktif</p>
      <p className="st-title">{closing(r.rate)}</p>
      <div className="st-actions">
        {onShare && <button className="btn ghost light" onClick={() => { close(); onShare(); }}><Icon name="share" size={16} /> Bagikan</button>}
        <button className="btn primary light" onClick={close}>Selesai</button>
      </div>
    </div>,
  );
  return slides;
}
