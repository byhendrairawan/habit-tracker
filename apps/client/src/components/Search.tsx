import { type Habit, type Task, catName } from '@habit/core';
import { type KeyboardEvent, type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import type { Route } from '../App';
import { clip, habitScheduleLabel, longDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { useStore } from '../lib/store';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';

const PLACES: { label: string; words: string; route: Route; sub?: string }[] = [
  { label: 'Hari Ini', words: 'beranda', route: 'today' },
  { label: 'Bulan', words: 'bulanan kalender tabel peringkat tinjauan', route: 'month' },
  { label: 'Kebiasaan', words: 'daftar arsip kategori kartu skor', route: 'habits' },
  { label: 'Progres', words: 'ringkasan statistik persentase', route: 'progress' },
  { label: 'Grafik', words: 'progres tren kalender aktivitas', route: 'progress', sub: 'grafik' },
  { label: 'Kekuatan dan streak', words: 'progres identitas kebun', route: 'progress', sub: 'kebiasaan' },
  { label: 'Angka', words: 'progres berat badan tabungan tidur pelacak', route: 'progress', sub: 'angka' },
  { label: 'Jurnal', words: 'progres catatan suasana hati tinjauan', route: 'progress', sub: 'jurnal' },
  { label: 'Lencana', words: 'progres medali', route: 'progress', sub: 'lencana' },
  { label: 'Tampilan', words: 'pengaturan tema gelap warna huruf', route: 'settings' },
  { label: 'Akun dan sinkron', words: 'pengaturan masuk daftar perangkat', route: 'settings', sub: 'akun' },
  { label: 'Teman penyemangat', words: 'pengaturan akun undang kode semangat berbagi', route: 'settings', sub: 'akun' },
  { label: 'Notifikasi', words: 'pengaturan pengingat ringkasan', route: 'settings', sub: 'notifikasi' },
  { label: 'Cadangan', words: 'pengaturan ekspor impor pulihkan csv', route: 'settings', sub: 'cadangan' },
  { label: 'Pengaturan lainnya', words: 'kunci pin versi pembaruan', route: 'settings', sub: 'lainnya' },
];

export interface SearchTargets {
  onHabit: (h: Habit) => void;
  /** Buka layar Hari Ini pada tanggal ini. */
  onDay: (date: string) => void;
  onGo: (r: Route, sub?: string) => void;
  onNewHabit: (name: string) => void;
  onNewTask: (text: string) => void;
}

interface Hit { id: string; group: string; title: string; sub?: string; icon: ReactNode; run: () => void }

/** Kata-kata yang diketik harus ada semuanya, dalam urutan apa pun. */
const matcher = (q: string) => {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  return (...parts: (string | undefined)[]) => {
    const text = parts.filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => text.includes(w));
  };
};

/** Satu tempat untuk mencari kebiasaan, tugas, catatan, dan menu (Ctrl+K). */
export function Search({ onClose, onHabit, onDay, onGo, onNewHabit, onNewTask }: SearchTargets & { onClose: () => void }) {
  const { habits } = useData();
  const t = useToday();
  const tasks = useStore((s) => s.tasks);
  const days = useStore((s) => s.days);
  const checkins = useStore((s) => s.checkins);
  const [q, setQ] = useState('');
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);

  const hits = useMemo<Hit[]>(() => {
    const text = q.trim();
    const has = matcher(text);
    const dayOf = (x: Task) => x.doneOn ?? (x.date < t ? t : x.date);
    const hs = habits.filter((h) => has(h.name, h.category && catName(h.category))).sort((a, b) => Number(a.archived) - Number(b.archived)).slice(0, text ? 6 : 5)
      .map((h): Hit => ({ id: `h-${h.id}`, group: 'Kebiasaan', title: h.name, sub: h.archived ? 'Diarsipkan' : habitScheduleLabel(h), icon: <HabitTile icon={h.icon} color={h.color} size="sm" />, run: () => onHabit(h) }));
    const places = PLACES.filter((p) => has(p.label, p.words)).slice(0, text ? 5 : 12)
      .map((p): Hit => ({ id: `p-${p.label}`, group: 'Menu', title: p.label, icon: <Icon name="right" size={18} />, run: () => onGo(p.route, p.sub) }));
    if (!text) return [...hs, ...places];
    const ts = Object.values(tasks).filter((x) => !x.deleted && has(x.text)).sort((a, b) => Number(!!a.doneOn) - Number(!!b.doneOn) || b.date.localeCompare(a.date)).slice(0, 6)
      .map((x): Hit => ({ id: `t-${x.id}`, group: 'Tugas', title: x.text, sub: x.doneOn ? `Selesai ${longDate(x.doneOn)}` : longDate(x.date), icon: <Icon name={x.doneOn ? 'check' : 'today'} size={18} />, run: () => onDay(dayOf(x)) }));
    const byId = new Map(habits.map((h) => [h.id, h]));
    const notes = [
      ...Object.values(days).filter((d) => !d.deleted && d.note && has(d.note)).map((d) => ({ id: `d-${d.id}`, date: d.id, note: d.note, name: 'Catatan hari' })),
      ...Object.values(checkins).filter((c) => !c.deleted && c.note && byId.has(c.habitId) && has(c.note)).map((c) => ({ id: `c-${c.id}`, date: c.date, note: c.note!, name: byId.get(c.habitId)!.name })),
    ].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
      .map((n): Hit => ({ id: n.id, group: 'Catatan', title: clip(n.note, 90), sub: `${n.name}, ${longDate(n.date)}`, icon: <Icon name="note" size={18} />, run: () => onDay(n.date) }));
    return [
      ...hs, ...ts, ...notes, ...places,
      { id: 'new-task', group: 'Buat baru', title: `Tugas “${clip(text, 40)}”`, icon: <Icon name="plus" size={18} />, run: () => onNewTask(text) },
      { id: 'new-habit', group: 'Buat baru', title: `Kebiasaan “${clip(text, 40)}”`, icon: <Icon name="plus" size={18} />, run: () => onNewHabit(text) },
    ];
  }, [q, habits, tasks, days, checkins, t, onHabit, onDay, onGo, onNewHabit, onNewTask]);

  const cur = Math.min(at, hits.length - 1);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' }); }, [cur]);
  const pick = (h: Hit | undefined) => {
    if (!h) return;
    onClose();
    h.run();
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setAt((cur + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length);
    } else if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      pick(hits[cur]);
    }
  };
  const groups = [...new Set(hits.map((h) => h.group))];
  return (
    <Modal title="Cari" onClose={onClose}>
      <div className="search-field wide">
        <Icon name="search" size={18} />
        <input type="search" role="combobox" aria-expanded="true" aria-controls="search-hits" aria-activedescendant={hits[cur] ? `hit-${hits[cur]!.id}` : undefined} aria-label="Cari kebiasaan, tugas, catatan, atau menu"
          placeholder="Kebiasaan, tugas, catatan, menu" value={q} maxLength={80} autoComplete="off" enterKeyHint="go" onKeyDown={onKey} onChange={(e) => { setQ(e.target.value); setAt(0); }} />
      </div>
      <div className="search-hits" id="search-hits" role="listbox" aria-label="Hasil" ref={list}>
        {groups.map((g) => (
          <div key={g} role="group" aria-label={g}>
            <h3>{g}</h3>
            {hits.map((h, i) => h.group === g && (
              <button key={h.id} id={`hit-${h.id}`} role="option" tabIndex={-1} aria-selected={i === cur} className={i === cur ? 'on' : ''} onClick={() => pick(h)} onMouseMove={() => i !== cur && setAt(i)}>
                <span className="hit-ic">{h.icon}</span>
                <span className="grow"><span className="hit-title">{h.title}</span>{h.sub && <span className="muted small">{h.sub}</span>}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
    </Modal>
  );
}
