import { type Habit, SKIP_VALUE, addDays, checkInId, weekStart } from '@habit/core';
import { useEffect, useRef, useState } from 'react';
import { frequencyLabel, progressLabel } from '../lib/format';
import { celebrate, haptic } from '../lib/platform';
import { actions, getState } from '../lib/store';
import { toast } from '../lib/toast';
import { Glyph, HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { Modal } from './Modal';
import { ProgressRing } from './ProgressRing';

export const stepFor = (h: Habit) => (h.target >= 20 ? 5 : 1);
/** Batas "lewati" per kebiasaan per minggu agar tidak jadi jalan pintas. */
export const MAX_SKIPS_PER_WEEK = 2;
const LONG_PRESS_MS = 500;

function skipsThisWeek(habitId: string, date: string) {
  const { checkins } = getState();
  let n = 0;
  for (let k = weekStart(date), i = 0; i < 7; i++, k = addDays(k, 1)) {
    const c = checkins[checkInId(habitId, k)];
    if (c && !c.deleted && c.value === SKIP_VALUE) n++;
  }
  return n;
}

/** Ubah nilai lalu tampilkan toast dengan tombol Urungkan. */
function commit(habit: Habit, date: string, next: number, title: string, icon = 'check') {
  const prev = actions.valueOf(habit.id, date);
  actions.setValue(habit.id, date, next);
  toast({ title, icon, ttl: 5000, action: { label: 'Urungkan', run: () => actions.setValue(habit.id, date, prev) } });
}

export function HabitRow({ habit, value, done, skipped, date, locked, onEdit }: {
  habit: Habit; value: number; done: boolean; skipped?: boolean; date: string; locked?: boolean; onEdit: (h: Habit) => void;
}) {
  const multi = habit.target > 1;
  const step = stepFor(habit);
  const [askValue, setAskValue] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  // Animasi hanya saat status berubah menjadi selesai, bukan saat daftar pertama kali tampil.
  const [flash, setFlash] = useState(false);
  const prevDone = useRef(done);
  useEffect(() => {
    if (done && !prevDone.current) {
      setFlash(true);
      const t = setTimeout(() => setFlash(false), 700);
      prevDone.current = done;
      return () => clearTimeout(t);
    }
    prevDone.current = done;
  }, [done]);

  const complete = () => {
    commit(habit, date, habit.target, `${habit.name} selesai`);
    haptic('success');
    celebrate(habit.id, date);
  };

  const onMain = () => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (locked) return;
    if (done) {
      commit(habit, date, 0, `${habit.name} dibatalkan`, 'undo');
      haptic();
      return;
    }
    if (!multi || value + step >= habit.target) return complete();
    actions.setValue(habit.id, date, value + step);
    haptic();
  };

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    if (locked || done || !multi || e.button !== 0) return;
    longPressed.current = false;
    clearTimer();
    timer.current = setTimeout(() => {
      longPressed.current = true;
      complete();
    }, LONG_PRESS_MS);
  };

  const mainLabel = locked
    ? `${habit.name}: tanggal mendatang`
    : done
      ? `Batalkan ${habit.name}`
      : multi
        ? `Tambah ${step} ${habit.unit} untuk ${habit.name}`
        : `Tandai ${habit.name} selesai`;

  const canSkip = habit.frequency.kind !== 'perWeek' && !locked;
  const skipsLeft = canSkip && !skipped ? MAX_SKIPS_PER_WEEK - skipsThisWeek(habit.id, date) : 0;

  return (
    <li className={`habit-row${done ? ' is-done' : ''}${flash ? ' flash' : ''}${skipped ? ' is-skipped' : ''}`} style={{ ['--habit' as string]: habit.color }}>
      <button
        className="habit-main"
        onClick={onMain}
        onPointerDown={onPointerDown}
        onPointerUp={clearTimer}
        onPointerLeave={clearTimer}
        onPointerCancel={clearTimer}
        onContextMenu={(e) => multi && e.preventDefault()}
        aria-disabled={locked || undefined}
        aria-pressed={done}
        aria-label={mainLabel}
        title={locked ? 'Tidak bisa mengisi tanggal mendatang' : multi && !done ? `${mainLabel} · tekan lama untuk langsung selesai` : mainLabel}
      >
        <HabitTile icon={habit.icon} color={habit.color} done={done} />
        <span className="habit-text">
          <span className="habit-name">{habit.name}</span>
          <span className="habit-sub">
            {skipped ? (
              <span className="skip-tag"><Glyph name="skip" size={13} /> Dilewati hari ini</span>
            ) : (
              <>
                <span className="lbl">{multi ? progressLabel(habit, value) : frequencyLabel(habit.frequency)}</span>
              </>
            )}
            {habit.reminder && !skipped && <span className="rem" title={`Pengingat ${habit.reminder}`}><Icon name="bell" size={12} /> {habit.reminder}</span>}
          </span>
        </span>
        <span className={`check-btn${done ? ' on' : ''}${skipped ? ' skip' : ''}`} aria-hidden="true">
          {skipped ? (
            <Icon name="skip" size={16} />
          ) : multi && !done ? (
            <ProgressRing value={value / habit.target} size={42} stroke={3.5} color="var(--habit)" track="var(--ring-track)">
              <Icon name="plus" size={16} />
            </ProgressRing>
          ) : (
            <Icon name="check" size={20} strokeWidth={2.4} />
          )}
        </span>
      </button>
      <div className="habit-actions">
        {multi && value > 0 && !done && !locked && (
          <button className="icon-btn small" onClick={() => { actions.setValue(habit.id, date, Math.max(0, value - step)); haptic(); }} aria-label={`Kurangi ${step} ${habit.unit}`}>
            <Icon name="minus" size={16} />
          </button>
        )}
        <Menu
          label={`Pilihan untuk ${habit.name}`}
          items={[
            multi && !done && !locked && { label: 'Tandai selesai', icon: <Icon name="check" size={16} />, run: complete },
            multi && !locked && { label: 'Atur jumlah…', icon: <Icon name="hash" size={16} />, run: () => setAskValue(true) },
            canSkip && !done && (skipped
              ? { label: 'Batalkan lewati', icon: <Icon name="undo" size={16} />, run: () => commit(habit, date, 0, `${habit.name} tidak lagi dilewati`, 'undo') }
              : {
                  label: 'Lewati hari ini', icon: <Icon name="skip" size={16} />, disabled: skipsLeft <= 0,
                  hint: skipsLeft <= 0 ? `Maksimal ${MAX_SKIPS_PER_WEEK}× per minggu` : 'Tidak memutus streak',
                  run: () => commit(habit, date, SKIP_VALUE, `${habit.name} dilewati`, 'skip'),
                }),
            { label: 'Ubah kebiasaan', icon: <Icon name="edit" size={16} />, run: () => onEdit(habit) },
          ]}
        />
      </div>
      {askValue && <ValueDialog habit={habit} value={value} onClose={() => setAskValue(false)} onSave={(v) => {
        setAskValue(false);
        if (v >= habit.target && !done) return complete();
        commit(habit, date, v, `${habit.name}: ${progressLabel(habit, v)}`);
      }} />}
    </li>
  );
}

function ValueDialog({ habit, value, onClose, onSave }: { habit: Habit; value: number; onClose: () => void; onSave: (v: number) => void }) {
  const [v, setV] = useState(String(value || ''));
  const n = Number(v);
  const ok = v !== '' && Number.isFinite(n) && n >= 0 && n <= 1_000_000;
  return (
    <Modal
      title={habit.name}
      onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="value-form" className="btn primary" disabled={!ok}>Simpan</button></>}
    >
      <form id="value-form" className="form" onSubmit={(e) => { e.preventDefault(); if (ok) onSave(n); }}>
        <label className="field">
          <span>Jumlah hari ini (target {habit.target} {habit.unit})</span>
          <input type="number" inputMode="decimal" min={0} step="any" value={v} onChange={(e) => setV(e.target.value)} />
        </label>
        <div className="chips-row">
          {[0.25, 0.5, 1].map((f) => {
            const x = Math.round(habit.target * f * 100) / 100;
            return <button type="button" key={f} className="chip" onClick={() => setV(String(x))}>{x} {habit.unit}</button>;
          })}
        </div>
      </form>
    </Modal>
  );
}
