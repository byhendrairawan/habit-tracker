import { TASK_MAX, type Task, addDays, isOverdue, tasksOn } from '@habit/core';
import { type FormEvent, useMemo, useState } from 'react';
import { dayTitle, shortDate } from '../lib/format';
import { useToday } from '../lib/hooks';
import { haptic, requestNotificationPermission } from '../lib/platform';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { Modal } from './Modal';

/** Tugas sekali selesai di bawah daftar kebiasaan. Tidak ikut dihitung dalam persentase hari itu. */
export function TaskGroup({ date, onEdit }: { date: string; onEdit: (t: Task | 'new') => void }) {
  const t = useToday();
  const map = useStore((s) => s.tasks);
  const list = useMemo(() => tasksOn(Object.values(map), date, t), [map, date, t]);
  const done = list.filter((x) => x.doneOn).length;
  return (
    <section className="group" aria-label="Daftar tugas">
      <h3 className="group-title">
        Tugas
        <button className="link-btn" onClick={() => onEdit('new')} aria-label="Tambah tugas"><Icon name="plus" size={14} /> Tambah</button>
        {list.length > 0 && <span className="group-count" aria-label={`${done} dari ${list.length} tugas selesai`}>{done}/{list.length}</span>}
      </h3>
      {list.length > 0
        ? <ul className="habit-list task-list">{list.map((x) => <TaskRow key={x.id} task={x} date={date} today={t} onEdit={onEdit} />)}</ul>
        : <p className="muted small task-empty">Untuk urusan sekali selesai, misalnya membayar tagihan.</p>}
    </section>
  );
}

function TaskRow({ task: x, date, today: t, onEdit }: { task: Task; date: string; today: string; onEdit: (t: Task) => void }) {
  const done = !!x.doneOn;
  // Dibuka dari hari lalu berarti selesai pada hari itu; dari hari mendatang berarti selesai lebih awal, hari ini.
  const toggle = () => {
    actions.updateTask(x.id, { doneOn: done ? null : date < t ? date : t });
    haptic(done ? 'light' : 'success');
  };
  const move = (to: string, label: string) => {
    actions.updateTask(x.id, { date: to });
    toast({ title: `${x.text} dipindah ke ${label}`, icon: 'today', action: { label: 'Urungkan', run: () => actions.updateTask(x.id, { date: x.date }) } });
  };
  const remove = () => {
    actions.updateTask(x.id, { deleted: true });
    toast({ title: `${x.text} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.updateTask(x.id, { deleted: false }) } });
  };
  const late = date === t && isOverdue(x, t);
  return (
    <li className={`habit-row task-row${done ? ' is-done' : ''}`}>
      <button className="habit-main" onClick={toggle} aria-pressed={done} aria-label={done ? `Batalkan tugas ${x.text}` : `Tandai tugas ${x.text} selesai`}>
        <span className="habit-text">
          <span className="habit-name">{x.text}</span>
          {(late || x.time) && (
            <span className="habit-sub">
              {late && <span className="lbl">Dari {shortDate(x.date)}</span>}
              {x.time && !late && <span className="rem"><Icon name="bell" size={13} /> {x.time}</span>}
            </span>
          )}
        </span>
        <span className={`check-btn${done ? ' on' : ''}`} aria-hidden="true"><Icon name="check" size={20} strokeWidth={2.4} /></span>
      </button>
      <div className="habit-actions">
        <Menu label={`Pilihan untuk tugas ${x.text}`} items={[
          { label: 'Ubah', icon: <Icon name="edit" size={16} />, run: () => onEdit(x) },
          !done && x.date !== t && { label: 'Pindah ke hari ini', icon: <Icon name="today" size={16} />, run: () => move(t, 'hari ini') },
          !done && x.date <= t && { label: 'Pindah ke besok', icon: <Icon name="skip" size={16} />, run: () => move(addDays(t, 1), 'besok') },
          { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: remove },
        ]} />
      </div>
    </li>
  );
}

export function TaskDialog({ task, date, text: initial = '', onClose }: { task?: Task; date: string; text?: string; onClose: () => void }) {
  const t = useToday();
  const reminders = useStore((s) => s.settings.reminders);
  const [text, setText] = useState(task?.text ?? initial);
  // Tugas baru tidak bisa dijadwalkan ke hari yang sudah lewat.
  const [day, setDay] = useState(task?.date ?? (date < t ? t : date));
  const [time, setTime] = useState(task?.time ?? '');
  const tomorrow = addDays(t, 1);
  const enable = async () => {
    if (await requestNotificationPermission().catch(() => false)) actions.setSettings({ reminders: true });
    else toast({ title: 'Izin notifikasi ditolak', body: 'Aktifkan lewat pengaturan sistem atau browser.', icon: 'alert', tone: 'red' });
  };
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || !day) return;
    if (task) actions.updateTask(task.id, { text, date: day, time: time || null });
    else {
      actions.addTask(text, day, time || undefined);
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
