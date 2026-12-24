import { type RepeatUnit, STEPS_MAX, STEP_TEXT_MAX, TASK_MAX, type Task, type TaskStep, addDays, fromKey, isOverdue, nextRepeat, tasksOn, upcomingRepeats, weekday } from '@habit/core';
import { type FormEvent, type KeyboardEvent, useMemo, useRef, useState } from 'react';
import { DAY_LONG, MONTHS, dayTitle, shortDate } from '../lib/format';
import { useToday } from '../lib/hooks';
import { haptic, requestNotificationPermission } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { Modal } from './Modal';

/** "Tiap Senin", "Tiap tanggal 5", dan seterusnya. */
export function repeatLabel(r: { every: RepeatUnit; from: string }) {
  if (r.every === 'day') return 'Tiap hari';
  if (r.every === 'weekday') return 'Tiap hari kerja';
  if (r.every === 'week') return `Tiap ${DAY_LONG[weekday(r.from)]}`;
  const d = fromKey(r.from);
  return r.every === 'month' ? `Tiap tanggal ${d.getDate()}` : `Tiap ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** Centang atau batalkan; untuk tugas berulang, beri tahu kapan giliran berikutnya. */
export function toggleTask(x: Task, date: string, t: string) {
  const next = actions.updateTask(x.id, { doneOn: x.doneOn ? null : date < t ? date : t });
  haptic(x.doneOn ? 'light' : 'success');
  if (next) toast({ title: `${x.text} selesai`, body: `Berikutnya ${dayTitle(next.date)}.`, icon: 'check', action: { label: 'Urungkan', run: () => void actions.updateTask(x.id, { doneOn: null }) } });
}

/** Tugas di bawah daftar kebiasaan. Tidak ikut dihitung dalam persentase hari itu. */
export function TaskGroup({ date, onEdit }: { date: string; onEdit: (t: Task | 'new') => void }) {
  const t = useToday();
  const map = useStore((s) => s.tasks);
  const { list, later } = useMemo(() => {
    const all = Object.values(map);
    return { list: tasksOn(all, date, t), later: upcomingRepeats(all, date, t) };
  }, [map, date, t]);
  const done = list.filter((x) => x.doneOn).length;
  return (
    <section className="group" aria-label="Daftar tugas">
      <h3 className="group-title">
        Tugas
        <button className="link-btn" onClick={() => onEdit('new')} aria-label="Tambah tugas"><Icon name="plus" size={14} /> Tambah</button>
        {list.length > 0 && <span className="group-count" aria-label={`${done} dari ${list.length} tugas selesai`}>{done}/{list.length}</span>}
      </h3>
      {list.length + later.length > 0 ? (
        <ul className="habit-list task-list">
          {list.map((x) => <TaskRow key={x.id} task={x} date={date} today={t} onEdit={onEdit} />)}
          {later.map((x) => (
            <li key={x.id} className="habit-row task-row task-later">
              <button className="habit-main" onClick={() => onEdit(x)} aria-label={`Ubah tugas berulang ${x.text}`}>
                <span className="check-btn" aria-hidden="true"><Icon name="repeat" size={16} /></span>
                <span className="habit-text"><span className="habit-name">{x.text}</span><span className="habit-sub"><span className="lbl">{repeatLabel(x.repeat!)}</span></span></span>
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="muted small task-empty">Untuk urusan di luar kebiasaan, misalnya membayar tagihan.</p>}
    </section>
  );
}

function TaskRow({ task: x, date, today: t, onEdit }: { task: Task; date: string; today: string; onEdit: (t: Task) => void }) {
  const [open, setOpen] = useState(false);
  const done = !!x.doneOn;
  const move = (to: string, label: string) => {
    actions.updateTask(x.id, { date: to });
    toast({ title: `${x.text} dipindah ke ${label}`, icon: 'today', action: { label: 'Urungkan', run: () => void actions.updateTask(x.id, { date: x.date }) } });
  };
  const remove = () => {
    actions.updateTask(x.id, { deleted: true });
    toast({ title: `${x.text} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => void actions.updateTask(x.id, { deleted: false }) } });
  };
  const late = date === t && isOverdue(x, t);
  const steps = x.steps ?? [];
  const ticked = steps.filter((s) => s.done).length;
  const skipTo = x.repeat && !done ? nextRepeat(x.repeat, x.date < t ? addDays(t, -1) : x.date) : null;
  return (
    <li className={`habit-row task-row${done ? ' is-done' : ''}${open ? ' is-open' : ''}`}>
      <div className="task-line">
        <button className="habit-main" onClick={() => toggleTask(x, date, t)} aria-pressed={done} aria-label={done ? `Batalkan tugas ${x.text}` : `Tandai tugas ${x.text} selesai`}>
          <span className={`check-btn${done ? ' on' : ''}`} aria-hidden="true"><Icon name="check" size={18} strokeWidth={2.4} /></span>
          <span className="habit-text">
            <span className="habit-name">{x.text}</span>
            {(late || x.time || x.repeat) && (
              <span className="habit-sub">
                {late && <span className="lbl late">Dari {shortDate(x.date)}</span>}
                {x.time && !late && <span className="rem"><Icon name="bell" size={13} /> {x.time}</span>}
                {x.repeat && <span className="rem"><Icon name="repeat" size={13} /> {repeatLabel(x.repeat)}</span>}
              </span>
            )}
          </span>
        </button>
        <div className="habit-actions">
          {steps.length > 0 && (
            <button className="steps-btn" aria-expanded={open} onClick={() => setOpen(!open)} aria-label={`${ticked} dari ${steps.length} langkah ${x.text}`}>
              <span className="num">{ticked}/{steps.length}</span><Icon name={open ? 'up' : 'down'} size={14} />
            </button>
          )}
          <Menu label={`Pilihan untuk tugas ${x.text}`} items={[
            { label: 'Ubah', icon: <Icon name="edit" size={16} />, run: () => onEdit(x) },
            !done && x.date !== t && { label: 'Pindah ke hari ini', icon: <Icon name="today" size={16} />, run: () => move(t, 'hari ini') },
            !done && x.date <= t && { label: 'Pindah ke besok', icon: <Icon name="skip" size={16} />, run: () => move(addDays(t, 1), 'besok') },
            !!skipTo && skipTo !== x.date && { label: 'Lewati kali ini', hint: `Berikutnya ${shortDate(skipTo)}`, icon: <Icon name="repeat" size={16} />, run: () => move(skipTo, shortDate(skipTo)) },
            { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: remove },
          ]} />
        </div>
      </div>
      {open && steps.length > 0 && (
        <ul className="task-steps" aria-label={`Langkah ${x.text}`}>
          {steps.map((s, i) => (
            <li key={i}>
              <label className={s.done ? 'on' : ''}>
                <input type="checkbox" checked={s.done} onChange={() => { actions.updateTask(x.id, { steps: steps.map((y, j) => (j === i ? { ...y, done: !y.done } : y)) }); haptic(); }} />
                <span>{s.text}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const REPEATS: [RepeatUnit | '', string][] = [['', 'Tidak'], ['day', 'Tiap hari'], ['weekday', 'Hari kerja'], ['week', 'Tiap minggu'], ['month', 'Tiap bulan'], ['year', 'Tiap tahun']];

export function TaskDialog({ task, date, text: initial = '', onClose }: { task?: Task; date: string; text?: string; onClose: () => void }) {
  const t = useToday();
  const reminders = useStore((s) => s.settings.reminders);
  const [text, setText] = useState(task?.text ?? initial);
  // Tugas baru tidak bisa dijadwalkan ke hari yang sudah lewat.
  const [day, setDay] = useState(task?.date ?? (date < t ? t : date));
  const [time, setTime] = useState(task?.time ?? '');
  const [every, setEvery] = useState<RepeatUnit | ''>(task?.repeat?.every ?? '');
  const [steps, setSteps] = useState<TaskStep[]>(task?.steps ?? []);
  const [draft, setDraft] = useState('');
  const draftRef = useRef<HTMLInputElement>(null);
  const tomorrow = addDays(t, 1);
  // Harinya tetap mengikuti pola lama, kecuali tanggal atau polanya diganti di sini.
  const repeat = !every || !day ? null : task?.repeat?.every === every && day === task.date ? task.repeat : { every, from: day };
  const enable = async () => {
    if (await requestNotificationPermission().catch(() => false)) actions.setSettings({ reminders: true });
    else toast({ title: 'Izin notifikasi ditolak', body: 'Aktifkan lewat pengaturan sistem atau browser.', icon: 'alert', tone: 'red' });
  };
  const addStep = () => {
    if (!draft.trim() || steps.length >= STEPS_MAX) return;
    setSteps((s) => [...s, { text: draft.trim(), done: false }]);
    setDraft('');
    draftRef.current?.focus();
  };
  const onDraftKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing || !draft.trim()) return;
    e.preventDefault(); // Enter menambah langkah, bukan menyimpan tugas
    addStep();
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !day) return;
    const all = draft.trim() && steps.length < STEPS_MAX ? [...steps, { text: draft, done: false }] : steps;
    if (task) actions.updateTask(task.id, { text, date: day, time: time || null, repeat, steps: all });
    else {
      actions.addTask(text, day, time || undefined, { ...(repeat && { repeat }), steps: all });
      if (day !== date) toast({ title: 'Tugas ditambahkan', body: dayTitle(day), icon: 'check' });
    }
    onClose();
  };
  return (
    <Modal title={task ? 'Ubah tugas' : 'Tugas baru'} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="task-form" className="btn primary" disabled={!text.trim() || !day}>{task ? 'Simpan' : 'Tambah'}</button></>}>
      <form id="task-form" className="form" onSubmit={save}>
        <label className="field">
          <span>Tugas</span>
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={TASK_MAX} placeholder="mis. bayar tagihan listrik" enterKeyHint="done" />
        </label>
        <fieldset className="field">
          <legend>Tanggal</legend>
          <div className="chips-row task-days">
            <button type="button" className={`chip${day === t ? ' on' : ''}`} aria-pressed={day === t} onClick={() => setDay(t)}>Hari ini</button>
            <button type="button" className={`chip${day === tomorrow ? ' on' : ''}`} aria-pressed={day === tomorrow} onClick={() => setDay(tomorrow)}>Besok</button>
            <input type="date" aria-label="Tanggal tugas" value={day} min={task && task.date < t ? task.date : t} onChange={(e) => setDay(e.target.value)} />
          </div>
        </fieldset>
        <label className="field">
          <span>Berulang</span>
          <select value={every} onChange={(e) => setEvery(e.target.value as RepeatUnit | '')}>
            {REPEATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          {repeat && <small className="muted">{repeatLabel(repeat)}. Giliran berikutnya muncul setelah yang ini dicentang.</small>}
        </label>
        <fieldset className="field">
          <legend>Langkah (opsional)</legend>
          {steps.length > 0 && (
            <ul className="step-edit">
              {steps.map((s, i) => (
                <li key={i}>
                  <input value={s.text} maxLength={STEP_TEXT_MAX} aria-label={`Langkah ${i + 1}`} onChange={(e) => setSteps((cur) => cur.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))} />
                  <button type="button" className="icon-btn" aria-label={`Hapus langkah ${i + 1}`} onClick={() => setSteps((cur) => cur.filter((_, j) => j !== i))}><Icon name="close" size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          {steps.length < STEPS_MAX && (
            <div className="step-add">
              <input ref={draftRef} value={draft} maxLength={STEP_TEXT_MAX} aria-label="Langkah baru" placeholder={steps.length ? 'Langkah berikutnya' : 'mis. siapkan nomor pelanggan'} onChange={(e) => setDraft(e.target.value)} onKeyDown={onDraftKey} enterKeyHint="next" />
              <button type="button" className="btn ghost" onClick={addStep} disabled={!draft.trim()}>Tambah langkah</button>
            </div>
          )}
        </fieldset>
        <fieldset className="field">
          <legend>Pengingat (opsional)</legend>
          <div className="chips-row task-days">
            <input type="time" aria-label="Jam pengingat tugas" value={time} onChange={(e) => setTime(e.target.value)} />
            {time && <button type="button" className="btn ghost" onClick={() => setTime('')}>Hapus jam</button>}
          </div>
          {time && !reminders && <p className="muted small">Pengingat sedang mati di perangkat ini. <button type="button" className="link small-link" onClick={() => void enable()}>Nyalakan</button></p>}
        </fieldset>
      </form>
    </Modal>
  );
}
