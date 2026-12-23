import type { Habit } from '@habit/core';
import { useEffect, useRef, useState } from 'react';
import { haptic, notifyNow } from '../lib/platform';
import { toast } from '../lib/toast';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { useFocusTrap } from './Modal';
import { ProgressRing } from './ProgressRing';

/** Kebiasaan bersatuan waktu bisa memakai timer. */
export const isTimed = (h: Habit) => h.kind !== 'avoid' && /^(menit|mnt|min|jam)$/i.test(h.unit.trim());

const fmt = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(r).padStart(2, '0')}`;
};

/** Satu tarikan + hembusan napas = 8 detik (4 + 4), selaras dengan animasi lingkaran. */
const BREATH_S = 4;

/** Suara hujan/angin lembut (brown noise) lewat Web Audio, tanpa file suara. */
function useAmbient(on: boolean) {
  const ctx = useRef<AudioContext | null>(null);
  const gain = useRef<GainNode | null>(null);
  useEffect(() => {
    if (!on) {
      const g = gain.current;
      const c = ctx.current;
      if (g && c) g.gain.setTargetAtTime(0, c.currentTime, 0.25);
      return;
    }
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      if (!ctx.current) {
        const c = new Ctx();
        const len = c.sampleRate * 4;
        const buf = c.createBuffer(1, len, c.sampleRate);
        const data = buf.getChannelData(0);
        let last = 0;
        for (let i = 0; i < len; i++) {
          last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
          data[i] = last * 3.2;
        }
        const src = c.createBufferSource();
        src.buffer = buf;
        src.loop = true;
        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 900;
        const g = c.createGain();
        g.gain.value = 0;
        src.connect(lp).connect(g).connect(c.destination);
        src.start();
        ctx.current = c;
        gain.current = g;
      }
      void ctx.current.resume();
      gain.current!.gain.setTargetAtTime(0.16, ctx.current.currentTime, 0.4);
    } catch {
      /* audio tidak tersedia */
    }
  }, [on]);
  useEffect(() => () => void ctx.current?.close().catch(() => undefined), []);
}

/** Jaga layar tetap menyala selama timer berjalan (bila browser/WebView mendukung). */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let alive = true;
    const req = () => (navigator as unknown as { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock
      .request('screen')
      .then((l) => (alive ? (lock = l) : void l.release()))
      .catch(() => undefined);
    void req();
    const onVis = () => document.visibilityState === 'visible' && void req();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => undefined);
    };
  }, [on]);
}

/**
 * Mode fokus layar penuh: hitung mundur sisa target dengan lingkaran napas,
 * latar mengikuti warna kebiasaan, dan suara ambient opsional.
 * Waktu dihitung dari jam sistem (bukan jumlah tick), jadi tetap akurat walau layar sempat redup.
 * Hasil disimpan dalam menit.
 */
export function TimerDialog({ habit, already, onClose, onSave }: { habit: Habit; already: number; onClose: () => void; onSave: (minutes: number) => void }) {
  const perUnit = habit.unit.trim().toLowerCase() === 'jam' ? 60 : 1;
  const remainingMin = Math.max(1, Math.round((habit.target - already) * perUnit));
  const [goalMin, setGoalMin] = useState(remainingMin);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [sound, setSound] = useState(false);
  const startedAt = useRef<number | null>(null);
  const base = useRef(0);
  const finished = useRef(false);
  const ref = useRef<HTMLDivElement>(null);
  const total = goalMin * 60;
  /** Menutup di tengah jalan tidak membuang waktu yang sudah berjalan: tawarkan untuk dicatat. */
  const leave = () => {
    const min = Math.floor(Math.min(elapsed, total) / 60);
    if (min >= 1) toast({ title: `Timer ${habit.name} dihentikan`, body: `${min} menit belum dicatat.`, icon: 'timer', ttl: 12_000, action: { label: 'Catat', run: () => onSave(min) } });
    onClose();
  };
  useFocusTrap(ref, leave);
  useAmbient(sound && running);
  useWakeLock(running);

  useEffect(() => {
    if (!running) return;
    startedAt.current = Date.now();
    const id = setInterval(() => {
      const e = base.current + (Date.now() - startedAt.current!) / 1000;
      setElapsed(e);
      if (e >= total && !finished.current) {
        finished.current = true;
        setRunning(false);
        haptic('success');
        void notifyNow('Waktu habis', `${habit.name}: ${goalMin} menit selesai.`).catch(() => undefined);
      }
    }, 250);
    return () => {
      clearInterval(id);
      base.current += (Date.now() - (startedAt.current ?? Date.now())) / 1000;
      startedAt.current = null;
    };
  }, [running, total, goalMin, habit.name]);

  const done = elapsed >= total;
  const minutes = Math.round((Math.min(elapsed, total) / 60) * 10) / 10;
  const saveMin = done ? goalMin : Math.floor(minutes);
  const save = () => onSave(saveMin);
  const inhale = Math.floor(elapsed / BREATH_S) % 2 === 0;
  const state = done ? 'done' : running ? 'running' : elapsed ? 'paused' : 'idle';

  return (
    <div className={`focus ${state}`} style={{ ['--habit' as string]: habit.color }} role="dialog" aria-modal="true" aria-label={`Mode fokus · ${habit.name}`} ref={ref}>
      <div className="focus-bg" aria-hidden="true" />
      <header className="focus-head">
        <HabitTile icon={habit.icon} color={habit.color} size="sm" />
        <strong className="grow">{habit.name}</strong>
        <button className={`icon-btn${sound ? ' on' : ''}`} onClick={() => setSound((s) => !s)} aria-pressed={sound} aria-label="Suara hujan lembut" title="Suara hujan lembut">
          <Icon name={sound ? 'volume' : 'volumeOff'} size={20} />
        </button>
        <button className="icon-btn" onClick={leave} aria-label="Tutup mode fokus"><Icon name="close" size={20} /></button>
      </header>
      <div className="focus-center">
        <div className="breath" aria-hidden="true"><i /><i /></div>
        <ProgressRing value={elapsed / total} size={260} stroke={6} color="rgb(255 255 255 / 0.92)" track="rgb(255 255 255 / 0.14)" label={`${fmt(total - elapsed)} tersisa`}>
          <span className="focus-time">
            <span className="num" aria-live="off">{done ? 'Selesai' : fmt(total - elapsed)}</span>
            <small>{done ? `${goalMin} menit tercapai` : running ? (inhale ? 'Tarik napas…' : 'Hembuskan…') : elapsed ? 'Dijeda' : `dari ${goalMin} menit`}</small>
          </span>
        </ProgressRing>
      </div>
      <div className="focus-controls">
        {!running && elapsed === 0 && (
          <div className="chips-row" role="group" aria-label="Durasi">
            {[...new Set([remainingMin, 5, 10, 15, 25])].sort((a, b) => a - b).map((m) => (
              <button type="button" key={m} className={`chip${goalMin === m ? ' on' : ''}`} aria-pressed={goalMin === m} onClick={() => setGoalMin(m)}>{m} mnt</button>
            ))}
          </div>
        )}
        <div className="btn-row center-row">
          {!done && (
            <button className="btn primary big focus-go" onClick={() => setRunning((r) => !r)}>
              <Icon name={running ? 'pause' : 'play'} size={18} /> {running ? 'Jeda' : elapsed ? 'Lanjutkan' : 'Mulai'}
            </button>
          )}
          {(elapsed >= 60 || done) && (
            <button className="btn ghost big focus-save" onClick={save}>Simpan {saveMin} menit</button>
          )}
        </div>
        <p className="focus-hint">Layar tetap menyala selama timer berjalan. Waktu bisa disimpan setelah 1 menit.</p>
      </div>
    </div>
  );
}
