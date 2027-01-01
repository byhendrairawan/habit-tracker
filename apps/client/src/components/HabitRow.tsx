import { type Habit, SKIP_VALUE, addDays, checkInId, fastDebt, habitOn, hasSteps, indexCheckIns, isAvoid, nextStep, periodProgressUntil, PRAYERS, ticksOf, today, weekStart } from '@habit/core';
import { memo, useEffect, useRef, useState } from 'react';
import { canTally, commit, commitMini, fromMinutes, hasMini, isPaused, isTimed, stepFor, valueAfter } from '../lib/checkin';
import { clip, fmtNum, habitScheduleLabel, pairLabel, progressLabel, shortDate, whereLabel } from '../lib/format';
import { MOODS, NoteDialog } from './NoteDialog';
import { indexOf } from '../lib/data';
import { lazyPart } from '../lib/parts';
import { celebrate, haptic } from '../lib/platform';
import { clock, prayerName, timesFor } from '../lib/salat';
import { actions, getState, useStore } from '../lib/store';
import type { CheckIn } from '@habit/core';
import { StepList, StepsButton } from './HabitSteps';
import { Icon } from './Icon';
import { Menu, type MenuItem } from './Menu';
import { ReminderTime } from './ReminderOff';
import { PauseDialog, pauseItem } from './PauseDialog';
import { ValueDialog } from './ValueDialog';
import { HabitRing } from './Ring';
import { useShell } from '../lib/shell';
import { toast } from '../lib/toast';

const TimerDialog = lazyPart(() => import('./TimerDialog').then((m) => m.TimerDialog));
const TallyDialog = lazyPart(() => import('./TallyDialog').then((m) => m.TallyDialog));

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

/** Check-in satu habit pada minggu yang memuat `date` (untuk total mingguan). */
function weekCheckins(all: Record<string, CheckIn>, habitId: string, date: string): CheckIn[] {
  const out: CheckIn[] = [];
  for (let k = weekStart(date), i = 0; i < 7 && k <= date; i++, k = addDays(k, 1)) {
    const c = all[checkInId(habitId, k)];
    if (c) out.push(c);
  }
  return out;
}

interface DayProps {
  habit: Habit; value: number; done: boolean; mini?: boolean; skipped?: boolean; date: string; locked?: boolean; onEdit: (h: Habit) => void;
}

/** Semua yang bisa dilakukan pada satu kebiasaan di satu hari: dipakai kartu Hari Ini dan halaman rincian. */
export function useHabitDay({ habit: current, value, done: dayDone, mini, skipped, date, locked, onEdit }: DayProps) {
  const habit = habitOn(current, date); // tanggal lama memakai target saat itu
  const avoid = isAvoid(habit);
  const weekly = habit.frequency.kind === 'weeklyTotal';
  const checkin = useStore((s) => s.checkins[checkInId(habit.id, date)]);
  const note = checkin && !checkin.deleted ? checkin.note : undefined;
  const mood = checkin && !checkin.deleted ? checkin.mood : undefined;
  const photo = checkin && !checkin.deleted ? checkin.photo : undefined;
  // Total minggu ini untuk target mingguan (hanya dihitung bila perlu).
  const weekTotal = useStore((s) => (weekly ? periodProgressUntil(habit, indexCheckIns(weekCheckins(s.checkins, habit.id, date)), date) : 0));
  const shownValue = weekly ? weekTotal : value;
  const done = weekly ? weekTotal >= habit.target : dayDone;
  const multi = !avoid && habit.target > 1;
  // Tanggal sebelum daftar langkahnya diganti dinilai dengan jumlah saat itu, tanpa daftar langkah.
  const stepped = !avoid && !weekly && hasSteps(habit) && habit.steps!.length === habit.target;
  const upNext = stepped && !done && !skipped ? nextStep(habit, ticksOf(habit, checkin)) : null;
  const upTime = useStore((s) => (upNext && habit.salat && prayerName(upNext.k) ? timesFor(s.settings, date) : null)?.[PRAYERS[upNext?.k ?? 0]!] ?? 0);
  const step = stepFor(habit);
  const when = date === today() ? 'hari ini' : 'hari itu';
  const [askValue, setAskValue] = useState(false);
  const [askNote, setAskNote] = useState(false);
  const [askPause, setAskPause] = useState(false);
  const [timer, setTimerOpen] = useState(false);
  const [tally, setTallyOpen] = useState(false);
  const tallyStart = useRef(0);
  const press = useRef<ReturnType<typeof setTimeout> | null>(null);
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
    commit(habit, date, valueAfter(habit, date), `${habit.name} selesai`);
    haptic('success');
    celebrate(habit.id, date);
  };

  const onMain = () => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    if (locked) return;
    if (avoid) {
      commit(habit, date, value + 1, value ? `${habit.name}: tercatat ${value + 1}× ${when}` : `${habit.name}: kejadian dicatat`, 'alert');
      haptic();
      return;
    }
    if (weekly) {
      if (done) {
        if (value > 0) commit(habit, date, 0, `${habit.name}: isian ${when} dibatalkan`, 'undo');
        haptic();
        return;
      }
      if (weekTotal + step >= habit.target) return complete();
      actions.setValue(habit.id, date, value + step);
      haptic();
      return;
    }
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
    if (press.current) clearTimeout(press.current);
    press.current = null;
  };
  const onPointerDown = (e: React.PointerEvent) => {
    // Tekan lama sebelumnya bisa berakhir tanpa klik (jari bergeser): jangan sampai menelan ketukan berikutnya.
    longPressed.current = false;
    if (locked || done || !multi || e.button !== 0) return;
    clearTimer();
    press.current = setTimeout(() => {
      longPressed.current = true;
      complete();
    }, LONG_PRESS_MS);
  };

  const mainLabel = locked
    ? `${habit.name}: tanggal mendatang`
    : avoid
      ? `Catat kejadian ${habit.name}`
    : done
      ? `Batalkan ${habit.name}`
      : upNext
        ? `Centang ${upNext.text} pada ${habit.name}`
      : multi
        ? `Tambah ${fmtNum(step)} ${habit.unit} untuk ${habit.name}`
        : `Tandai ${habit.name} selesai`;

  const canMini = hasMini(habit) && !done && !skipped && !locked;
  const canSkip = !avoid && !['perWeek', 'perMonth', 'weeklyTotal'].includes(habit.frequency.kind) && !locked;
  const timed = isTimed(habit) && !locked && !done && !skipped;
  // Penghitung untuk jumlah yang dihitung satu per satu (zikir, push-up, gelas), bukan waktu, langkah, atau data Health Connect.
  const countable = canTally(habit) && !locked && !skipped;
  const openTally = () => {
    tallyStart.current = Math.max(0, valueAfter(habit, date, 0));
    setTallyOpen(true);
  };
  // Tombol tambahan duduk di kiri lingkaran, sehingga semua lingkaran sejajar dalam satu kolom.
  const extra = !stepped && (timed || (multi && value > 0 && !done && !locked));
  const slips = avoid ? value : 0;
  // Haid, sakit, atau bepergian bisa lebih dari dua hari; hari puasa yang dilewati menjadi utang.
  const fasting = habit.role === 'puasa';
  const skipsLeft = canSkip && !skipped ? fasting ? 1 : MAX_SKIPS_PER_WEEK - skipsThisWeek(habit.id, date) : 0;
  const skip = () => (skipped
    ? commit(habit, date, 0, `${habit.name} tidak lagi dilewati`, 'undo')
    : commit(habit, date, SKIP_VALUE, `${habit.name} dilewati`, 'skip'));
  const debt = useStore((s) => (habit.role === 'qadha' ? fastDebt(Object.values(s.habits), indexOf(s.checkins), today(), s.settings.fastBefore).left : null));

  const menu: (MenuItem | false | null | undefined)[] = [
    canMini && { label: `Versi kecil: ${clip(habit.mini!, 28)}`, hint: habit.mini, icon: <Icon name="check" size={16} />, run: () => commitMini(habit, date) },
    ((multi && !done) || mini) && !locked && { label: mini ? 'Selesaikan penuh' : 'Tandai selesai', icon: <Icon name="check" size={16} />, run: complete },
    isTimed(habit) && (!done || mini) && !locked && !skipped && { label: 'Mulai timer', icon: <Icon name="timer" size={16} />, run: () => setTimerOpen(true) },
    countable && { label: 'Penghitung', hint: 'Ketuk layar untuk menghitung satu per satu', icon: <Icon name="count" size={16} />, run: openTally },
    multi && !stepped && value > 0 && !done && !locked && { label: `Kurangi ${fmtNum(step)} ${habit.unit}`, icon: <Icon name="minus" size={16} />, run: () => actions.setValue(habit.id, date, Math.max(0, value - step)) },
    avoid && slips > 0 && !locked && { label: 'Hapus catatan kejadian', icon: <Icon name="undo" size={16} />, run: () => commit(habit, date, 0, `${habit.name}: kembali bersih`, 'undo') },
    !locked && { label: note || mood || photo ? 'Ubah catatan…' : 'Catatan, foto, suasana hati…', icon: <Icon name="note" size={16} />, run: () => setAskNote(true) },
    multi && !stepped && !locked && { label: 'Atur jumlah…', icon: <Icon name="hash" size={16} />, run: () => setAskValue(true) },
    canSkip && !done && !isPaused(habit, date) && (skipped
      ? { label: 'Batalkan lewati', icon: <Icon name="undo" size={16} />, run: skip }
      : {
          label: `Lewati ${when}`, icon: <Icon name="skip" size={16} />, disabled: skipsLeft <= 0,
          hint: skipsLeft <= 0 ? `Maksimal ${MAX_SKIPS_PER_WEEK}× per minggu` : fasting ? 'Dihitung sebagai utang puasa' : 'Tidak memutus streak',
          run: skip,
        }),
    !avoid && !locked && pauseItem(current, () => setAskPause(true)),
    { label: 'Ubah kebiasaan', icon: <Icon name="edit" size={16} />, run: () => onEdit(current) },
  ];
  const dialogs = (
    <>
      {askNote && <NoteDialog habit={habit} date={date} note={note ?? ''} mood={mood ?? null} photo={photo ?? null} onClose={() => setAskNote(false)} />}
      {askPause && <PauseDialog habit={current} onClose={() => setAskPause(false)} />}
      {timer && <TimerDialog habit={habit} already={shownValue} onClose={() => setTimerOpen(false)} onSave={(minutes) => {
        setTimerOpen(false);
        const add = fromMinutes(habit, minutes);
        if (add <= 0) return;
        const value = valueAfter(habit, date, 0);
        if (shownValue + add >= habit.target && !done) {
          commit(habit, date, value + add, `${habit.name} selesai`);
          haptic('success');
          celebrate(habit.id, date);
        } else commit(habit, date, value + add, `${habit.name}: +${fmtNum(add)} ${habit.unit}`, 'timer');
      }} />}
      {tally && <TallyDialog habit={habit} start={tallyStart.current}
        onSave={(v) => actions.setValue(habit.id, date, v)}
        onReach={() => celebrate(habit.id, date)}
        onClose={(v) => {
          setTallyOpen(false);
          const start = tallyStart.current;
          if (v === start) return;
          toast({
            title: `${habit.name}: ${progressLabel(habit, v)}`, icon: 'count', ttl: 6000,
            action: { label: 'Urungkan', run: () => actions.setValue(habit.id, date, start) },
          });
        }} />}
      {askValue && <ValueDialog habit={habit} date={date} value={value} weekly={weekly} onClose={() => setAskValue(false)} onSave={(v) => {
        setAskValue(false);
        if ((weekly ? weekTotal - value + v : v) >= habit.target && !done) {
          commit(habit, date, v, `${habit.name} selesai`);
          haptic('success');
          celebrate(habit.id, date);
          return;
        }
        commit(habit, date, v, `${habit.name}: ${progressLabel(habit, weekly ? weekTotal - value + v : v)}`);
      }} />}
    </>
  );
  const pressing = { onClick: onMain, onPointerDown, onPointerUp: clearTimer, onPointerLeave: clearTimer, onPointerCancel: clearTimer };
  const ratio = skipped ? 0 : avoid ? (slips || date >= today() ? 0 : 1) : done ? 1 : Math.min(1, shownValue / habit.target);
  return { habit, avoid, weekly, multi, done, stepped, upNext, upTime, note, mood, photo, shownValue, step, slips, timed, countable, extra, flash, debt, when, mainLabel, canMini, canSkip, skipsLeft, skip, setTimerOpen, openTally, setAskNote, press: pressing, menu, dialogs, ratio };
}

/** Kartu satu kebiasaan: mengetuk kartunya membuka rincian, mengetuk lingkarannya mencatat. */
export const HabitRow = memo(function HabitRow({ flexible, missed, ...day }: DayProps & {
  /** Kuota per minggu atau bulan yang belum diisi: tidak wajib hari ini. */ flexible?: boolean; /** Jadwal sebelumnya baru terlewat sekali: tandai, dan tawarkan versi kecil di bawah baris. */ missed?: string;
}) {
  const { habit: current, value, mini, skipped, date, locked } = day;
  const { habit, avoid, multi, done, stepped, upNext, upTime, note, mood, photo, shownValue, step, slips, timed, extra, flash, debt, when, mainLabel, canMini, setTimerOpen, press, menu, dialogs, ratio } = useHabitDay(day);
  const { openHabit, picked } = useShell();
  const [openSteps, setOpenSteps] = useState(false);
  const context = whereLabel(habit) || pairLabel(habit);
  // Di samping jumlah atau jam pengingat, rencananya akan terpotong di HP: beri baris sendiri.
  const late = !done && !skipped ? missed : undefined;
  const ownLine = !!context && !done && !skipped && (multi || !!habit.reminder);

  return (
    <>
    <li className={`habit-row${done && !avoid ? ' is-done' : ''}${avoid ? ' is-avoid' : ''}${slips ? ' slipped' : ''}${flash ? ' flash' : ''}${skipped ? ' is-skipped' : ''}${extra ? ' has-extra' : ''}${stepped && !skipped ? ' stepped' : ''}${openSteps && stepped ? ' is-open' : ''}${picked === habit.id ? ' picked' : ''}`} data-id={habit.id} style={{ ['--habit' as string]: habit.color }}>
      <div className="habit-line">
      <button className="habit-main" onClick={(e) => openHabit(current.id, e.currentTarget.closest('.habit-row'))} aria-label={`Rincian ${habit.name}`} aria-describedby={`sub-${habit.id}`}>
        <HabitRing icon={habit.icon} color={habit.color} value={ratio} />
        <span className="habit-text">
          <span className="habit-name">{habit.name}</span>
          <span className={`habit-sub${multi ? ' counted' : ''}`} id={`sub-${habit.id}`}>
            {skipped ? (
              <span className="lbl">{isPaused(habit, date) ? `Dijeda sampai ${shortDate(habit.pausedUntil!)}` : `Dilewati ${when}`}</span>
            ) : (
              <>
                <span className="lbl">{avoid
                  ? (slips ? `Terjadi ${fmtNum(slips)}× ${when}` : locked ? 'Dihindari' : `Bersih ${when}`)
                  : mini ? `Versi kecil${habit.mini ? `: ${habit.mini}` : ''}`
                  : debt !== null ? (debt ? `Sisa ${debt} hari` : 'Lunas')
                  : upNext ? `Berikutnya ${upNext.text}${upTime ? `, ${clock(upTime)}` : ''}`
                  : multi ? progressLabel(habit, shownValue) : late ? <span className="late">{late}</span> : (ownLine ? '' : context) || habitScheduleLabel(habit)}{flexible && !done && !mini && ', fleksibel'}</span>
              </>
            )}
            {(note || mood || photo) && <span className="note-tag" title={note ?? 'Suasana hati'}>{mood ? MOODS[mood - 1]!.face : <Icon name="note" size={12} />}</span>}
            {habit.reminder && !skipped && !done && <ReminderTime time={habit.reminder} />}
          </span>
          {multi && late && <span className="habit-ctx late">{late}</span>}
          {ownLine && <span className="habit-ctx">{context}</span>}
        </span>
      </button>
      <div className="habit-actions">
        {stepped && !skipped && <StepsButton habit={habit} value={value} open={openSteps} onClick={() => setOpenSteps(!openSteps)} />}
        {extra && timed && (
          <button className="icon-btn small row-extra" onClick={() => setTimerOpen(true)} aria-label={`Mulai timer ${habit.name}`} title="Mulai timer">
            <Icon name="play" size={15} />
          </button>
        )}
        {extra && !timed && (
          <button className="icon-btn small row-extra minus-btn" onClick={() => { actions.setValue(habit.id, date, Math.max(0, value - step)); haptic(); }} aria-label={`Kurangi ${fmtNum(step)} ${habit.unit}`}>
            <Icon name="minus" size={16} />
          </button>
        )}
        <Menu label={`Pilihan untuk ${habit.name}`} items={menu} />
      </div>
      <button
        className="check-hit"
        {...press}
        onContextMenu={(e) => multi && e.preventDefault()}
        aria-disabled={locked || undefined}
        aria-pressed={done}
        aria-label={mainLabel}
        aria-describedby={`sub-${habit.id}`}
        title={locked ? 'Tidak bisa mengisi tanggal mendatang' : multi && !done ? `${mainLabel} · tekan lama untuk langsung selesai` : mainLabel}
      >
        <span className={`check-btn${done && !avoid ? ' on' : ''}${avoid ? (slips ? ' slip' : date >= today() ? ' clean open' : ' clean') : ''}${skipped ? ' skip' : ''}${multi && !done && !skipped ? ' add' : ''}`} aria-hidden="true">
          {skipped ? (
            <Icon name="skip" size={16} />
          ) : avoid ? (
            slips ? <span className="slip-count">{slips > 99 ? '99+' : `${slips}×`}</span> : <Icon name="shield" size={20} />
          ) : multi && !done ? (
            <Icon name="plus" size={17} strokeWidth={2.4} />
          ) : (
            <Icon name="check" size={20} strokeWidth={2.4} />
          )}
        </span>
      </button>
      </div>
      {stepped && openSteps && !skipped && <StepList habit={habit} date={date} locked={locked} />}
      {dialogs}
    </li>
    {late && canMini && (
      <li className="mini-line"><button className="chip" onClick={() => commitMini(habit, date)}><span className="muted">Versi kecil:</span> {habit.mini}</button></li>
    )}
    </>
  );
});
