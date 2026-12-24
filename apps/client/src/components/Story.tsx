import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Icon } from './Icon';
import { useFocusTrap } from './Modal';

const SLIDE_MS = 6000;

/**
 * Rekap ala "story": kartu layar penuh yang bergeser otomatis.
 * Ketuk kanan/kiri (atau panah) untuk pindah, tahan untuk jeda, Esc untuk tutup.
 */
export function Story({ title, range, slides, onClose: close }: { title: string; range?: string; slides: ReactNode[]; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, close);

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
      if (e.key === ' ' && !(e.target as HTMLElement).closest?.('button, a')) { // spasi pada tombol tetap menekan tombolnya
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
      <div className={`story s${i}`} role="dialog" aria-modal="true" aria-label={[title, range].filter(Boolean).join(' ')} ref={ref}>
        <div className="story-bars" aria-hidden="true">
          {slides.map((_, j) => <i key={j}><b style={{ width: j < i ? '100%' : j === i ? `${i === n - 1 ? 100 : Math.min(100, (elapsed / SLIDE_MS) * 100)}%` : 0 }} /></i>)}
        </div>
        <header className="story-head">
          <span>{[title, range].filter(Boolean).join(' · ')}</span>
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
