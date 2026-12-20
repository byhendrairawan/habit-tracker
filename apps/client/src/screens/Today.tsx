import { type Habit, TIME_OF_DAY_ORDER, dayItems, dayScore, perfectDayStreak, totalCheckIns } from '@habit/core';
import { useMemo } from 'react';
import { DateStrip } from '../components/DateStrip';
import { HabitRow } from '../components/HabitRow';
import { TEMPLATES } from '../components/HabitForm';
import { SproutArt } from '../components/Art';
import { Glyph, HabitTile } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { ProgressRing } from '../components/ProgressRing';
import { TIME_ICON, TIME_LABEL, greeting, longDate, motivation } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { actions, setState, useStore } from '../lib/store';
import { InsightList } from './Progress';
import { DEMO, loadDemo } from '../lib/demo';

export function Today({ onAdd, onEdit }: { onAdd: () => void; onEdit: (h: Habit) => void }) {
  const { habits, idx } = useData();
  const todayKey = useToday();
  const selected = useStore((s) => s.selectedDate);
  const name = useStore((s) => s.settings.name);
  const day = useMemo(() => dayItems(habits, idx, selected), [habits, idx, selected]);
  const streak = useMemo(() => perfectDayStreak(habits, idx, todayKey), [habits, idx, todayKey]);
  const total = useMemo(() => totalCheckIns(habits, idx), [habits, idx]);
  const ratio = day.total ? day.done / day.total : 0;
  const future = selected > todayKey;
  const ratioFor = (d: string) => {
    const s = dayScore(habits, idx, d);
    return s.due ? s.done / s.due : null;
  };
  const select = (d: string) => setState({ selectedDate: d }, false);

  if (habits.length === 0) {
    return (
      <section className="screen today">
        <Header name={name} selected={selected} todayKey={todayKey} onAdd={onAdd} />
        <div className="empty card">
          <SproutArt />
          <h2>Mulai dari satu kebiasaan kecil</h2>
          <p>Pilih templat di bawah atau buat sendiri. Datamu tersimpan di perangkat ini dan bisa disinkronkan ke HP serta komputer.</p>
          <div className="templates center">
            {TEMPLATES.map((t) => (
              <button key={t.name} className="chip big" onClick={() => actions.addHabit({ ...t, startDate: todayKey })}><HabitTile icon={t.icon} color={t.color} size="sm" /> {t.name}</button>
            ))}
          </div>
          <div className="btn-row center-row">
            <button className="btn primary" onClick={onAdd}><Icon name="plus" size={18} /> Buat kebiasaan sendiri</button>
            {DEMO && <button className="btn ghost" onClick={loadDemo}><Icon name="spark" size={18} /> Isi data contoh</button>}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="screen today">
      <Header name={name} selected={selected} todayKey={todayKey} onAdd={onAdd} />
      <div className="today-grid">
        <div className="today-main">
          <DateStrip selected={selected} todayKey={todayKey} ratioFor={ratioFor} onSelect={select} />
          {selected !== todayKey && (
            <button className="back-today" onClick={() => select(todayKey)}>
              <Icon name="today" size={16} /> Kembali ke hari ini
            </button>
          )}
          <section className="hero" aria-label="Ringkasan hari ini">
            <ProgressRing value={ratio} size={104} stroke={9} track="rgb(255 255 255 / 0.12)" gradient={['#f0c987', '#7fd8a8']}>
              <span><strong className="num">{Math.round(ratio * 100)}%</strong><small>selesai</small></span>
            </ProgressRing>
            <div>
              <h2 className="hero-title">{day.done} dari {day.total} kebiasaan</h2>
              <p className="hero-sub">{future ? 'Tanggal mendatang: hanya pratinjau.' : motivation(ratio, day.total)}</p>
            </div>
            <div className="hero-stats">
              <div title="Hari sempurna berturut-turut"><b><Glyph name="flame" size={18} /> {streak}</b><span>hari beruntun</span></div>
              <div><b>{Math.max(0, day.total - day.done)}</b><span>tersisa</span></div>
              <div title="Total check-in"><b>{total}</b><span>total check-in</span></div>
            </div>
          </section>
          {day.total === 0 && <p className="muted center pad">Tidak ada kebiasaan terjadwal pada tanggal ini.</p>}
          {TIME_OF_DAY_ORDER.map((t) => {
            const items = day.items.filter((i) => i.habit.timeOfDay === t);
            if (!items.length) return null;
            return (
              <div className="group" key={t}>
                <h3 className="group-title">
                  <Glyph name={TIME_ICON[t]} size={16} /> {TIME_LABEL[t]}
                  <span className="group-count">{items.filter((i) => i.done).length}/{items.length}</span>
                </h3>
                <ul className="habit-list">
                  {items.map((i) => (
                    <HabitRow key={i.habit.id} habit={i.habit} value={i.value} done={i.done} date={selected} locked={future} onEdit={onEdit} />
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <aside className="today-side">
          <div className="card">
            <h3 className="card-title"><Glyph name="star" size={18} /> Insight minggu ini</h3>
            <InsightList compact />
          </div>
          <div className="card kbd-hint desktop-only">
            <h3 className="card-title"><Icon name="keyboard" size={16} /> Pintasan</h3>
            <p className="muted small"><kbd>N</kbd> baru · <kbd>←</kbd><kbd>→</kbd> ganti hari · <kbd>T</kbd> hari ini · <kbd>1</kbd>–<kbd>4</kbd> menu · <kbd>?</kbd> bantuan</p>
          </div>
        </aside>
      </div>
    </section>
  );
}

function Header({ name, selected, todayKey, onAdd }: { name: string; selected: string; todayKey: string; onAdd: () => void }) {
  return (
    <header className="screen-head">
      <div>
        <p className="eyebrow">{longDate(selected === todayKey ? todayKey : selected)}</p>
        <h1 className="title">{greeting()}{name ? <>, <em>{name}</em></> : ''}</h1>
      </div>
      <button className="fab-inline" onClick={onAdd} aria-label="Tambah kebiasaan (N)" title="Tambah kebiasaan (N)">
        <Icon name="plus" size={22} />
      </button>
    </header>
  );
}
