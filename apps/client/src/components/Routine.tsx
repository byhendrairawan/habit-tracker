import { type Habit, habitOn, hasSteps } from '@habit/core';
import { useRef, useState } from 'react';
import { fromMinutes, hasMini, isTimed, progressOn, stepFor, valueAfter } from '../lib/checkin';
import { fmtNum, habitScheduleLabel, pairLabel, progressLabel, whereLabel } from '../lib/format';
import { useToday } from '../lib/hooks';
import { celebrate, haptic } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { HabitTile } from './Glyph';
import { StepList } from './HabitSteps';
import { Icon } from './Icon';
import { useFocusTrap } from './Modal';
import { ProgressRing } from './ProgressRing';
import { TimerDialog } from './TimerDialog';
import { ValueDialog } from './ValueDialog';

/**
 * Jalankan satu kelompok kebiasaan berurutan, satu per layar. Daftarnya dibekukan saat dibuka,
 * jadi kebiasaan yang baru selesai tidak hilang dari urutan dan masih bisa diperbaiki lewat Kembali.
 */
export function Routine({ title, habits, onClose }: { title: string; habits: Habit[]; onClose: () => void }) {
  const date = useToday();
  const [queue] = useState(() => habits.map((x) => habitOn(x, date)));
  const [i, setI] = useState(0);
  const [timer, setTimer] = useState(false);
  const [ask, setAsk] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose);
  useStore((s) => s.checkins); // gambar ulang saat nilainya berubah
  const isDone = (h: Habit) => progressOn(h, date) >= h.target || actions.isMini(h.id, date);
  const done = queue.filter(isDone).length;
  const h = queue[i];

  const next = () => setI((n) => n + 1);
  /** Catat nilai; pindah ke berikutnya begitu targetnya tercapai. */
  const put = (habit: Habit, value: number, mini?: boolean) => {
    const was = isDone(habit);
    actions.setValue(habit.id, date, value, mini);
    if (was || !isDone(habit)) return haptic();
    haptic('success');
    celebrate(habit.id, date);
    // "Catat" di toast timer bisa ditekan setelah pindah langkah: jangan melewatkan langkah yang sedang tampil.
    setI((n) => (queue[n]?.id === habit.id ? n + 1 : n));
  };

  return (
    <div className="routine" role="dialog" aria-modal="true" aria-label={title} ref={ref} style={h ? { ['--habit' as string]: h.color } : undefined}>
      <header className="routine-head">
        <strong className="grow">{title}</strong>
        {h && <span className="num muted">{i + 1} dari {queue.length}</span>}
        <button className="icon-btn" onClick={onClose} aria-label="Tutup rutinitas"><Icon name="close" size={20} /></button>
      </header>
      <div className="routine-bars" aria-hidden="true">{queue.map((q, j) => <i key={q.id} className={isDone(q) ? 'done' : j === i ? 'now' : ''} />)}</div>
      {h ? (
        <Step key={h.id} habit={h} date={date} done={isDone(h)} put={put} onStep={() => setI((n) => (queue[n]?.id === h.id && isDone(h) ? n + 1 : n))} onTimer={() => setTimer(true)} onAsk={() => setAsk(true)} />
      ) : (
        <div className="routine-step" aria-live="polite">
          <h2>{done === queue.length ? `${title} selesai` : `${done} dari ${queue.length} selesai`}</h2>
          <ul className="routine-sum">
            {queue.map((q, j) => (
              <li key={q.id}>
                <HabitTile icon={q.icon} color={q.color} size="sm" />
                <span className="grow">{q.name}</span>
                {isDone(q) ? <span className="ok"><Icon name="check" size={16} strokeWidth={2.4} /> Selesai</span> : <button className="btn small" onClick={() => setI(j)}>Kerjakan</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      <footer className="routine-foot">
        <button className="btn ghost" onClick={() => setI((n) => Math.max(0, n - 1))} disabled={i === 0}>Kembali</button>
        {h ? <button className="btn ghost" onClick={next}>{isDone(h) ? 'Berikutnya' : 'Nanti saja'}</button> : <button className="btn primary" onClick={onClose}>Tutup</button>}
      </footer>
      {h && timer && (
        <TimerDialog habit={h} already={progressOn(h, date)} onClose={() => setTimer(false)} onSave={(minutes) => {
          setTimer(false);
          const add = fromMinutes(h, minutes);
          if (add > 0) put(h, valueAfter(h, date, add));
        }} />
      )}
      {h && ask && (
        <ValueDialog habit={h} date={date} value={Math.max(0, actions.valueOf(h.id, date))} weekly={h.frequency.kind === 'weeklyTotal'} onClose={() => setAsk(false)} onSave={(v) => { setAsk(false); put(h, v); }} />
      )}
    </div>
  );
}

function Step({ habit: h, date, done, put, onStep, onTimer, onAsk }: { onStep: () => void; habit: Habit; date: string; done: boolean; put: (h: Habit, v: number, mini?: boolean) => void; onTimer: () => void; onAsk: () => void }) {
  const have = progressOn(h, date);
  const multi = h.target > 1;
  const step = stepFor(h);
  // Fokus ke tombol utama tiap ganti langkah, supaya Enter bisa dipakai berturut-turut.
  const focus = (el: HTMLButtonElement | null) => { if (el && !document.querySelector('.modal, .focus')) el.focus({ preventScroll: true }); };
  const first = useRef(focus);
  return (
    <div className="routine-step" aria-live="polite">
      <ProgressRing value={done ? 1 : have / h.target} size={132} stroke={6} color="var(--habit)" track="var(--ring-track)">
        <HabitTile icon={h.icon} color={h.color} size="lg" />
      </ProgressRing>
      <h2>{h.name}</h2>
      <p className="muted">{[whereLabel(h), pairLabel(h), done ? (have < h.target ? 'Versi kecil selesai' : 'Selesai') : multi ? progressLabel(h, have) : whereLabel(h) || pairLabel(h) ? '' : habitScheduleLabel(h)].filter(Boolean).join(' · ')}</p>
      <div className="routine-acts">
        {done ? (
          <button className="btn big" ref={first.current} onClick={() => put(h, 0)}><Icon name="undo" size={18} /> Batalkan</button>
        ) : (
          <>
            {isTimed(h) && <button className="btn big" onClick={onTimer}><Icon name="play" size={18} /> Mulai timer</button>}
            <button className="btn primary big" ref={first.current} onClick={() => put(h, valueAfter(h, date))}><Icon name="check" size={18} strokeWidth={2.4} /> Selesai</button>
          </>
        )}
      </div>
      {hasMini(h) && !done && (
        <button className="chip" onClick={() => put(h, Math.max(0, actions.valueOf(h.id, date)), true)}><span className="muted">Versi kecil:</span> {h.mini}</button>
      )}
      {hasSteps(h) && !done && <StepList habit={h} date={date} onTick={onStep} />}
      {multi && !hasSteps(h) && !done && (
        <div className="chips-row">
          {!isTimed(h) && have + step < h.target && <button className="chip" onClick={() => put(h, valueAfter(h, date, step))}>+{fmtNum(step)} {h.unit}</button>}
          <button className="chip" onClick={onAsk}>Atur jumlah…</button>
        </div>
      )}
    </div>
  );
}
