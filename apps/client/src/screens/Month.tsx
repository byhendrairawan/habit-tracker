import { type Habit, addDays, completionRate, habitStreak, isAvoid, monthEnd, monthFacts, monthStart, rateToDate, weekday } from '@habit/core';
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import { Coins, CardHead } from '../components/Ring';
import { EmptyState } from '../components/EmptyState';
import { Glyph } from '../components/Glyph';
import { Head } from '../components/Head';
import { Icon } from '../components/Icon';
import { MonthView } from '../components/MonthView';
import { Squares, useFill } from '../components/Squares';
import { DAY_SHORT, MONTHS, pct, shiftMonth } from '../lib/format';
import { useData, useMedia, useToday } from '../lib/hooks';
import { useSlide } from '../lib/motion';
import { live } from '../lib/offers';
import { lazyPart } from '../lib/parts';
import { useShell } from '../lib/shell';
import { actions, setState, useStore } from '../lib/store';

const ReviewDialog = lazyPart(() => import('../components/Review').then((m) => m.ReviewDialog));

/** Sebulan penuh: tabel kebiasaan dengan pita warna per minggu, peringkat, kalender, dan tinjauan. */
export function Month() {
  const { habits, idx } = useData();
  const t = useToday();
  const today = useRef(t);
  today.current = t;
  const { openHabit, openAdd, go } = useShell();
  const { pick, dialog } = useFill();
  const [from, setFrom] = useState(monthStart(t));
  const [writing, setWriting] = useState(false);
  const slide = useSlide<HTMLDivElement>(from);
  const table = useRef<HTMLDivElement>(null);
  const phone = useMedia('(max-width: 759px)');
  const to = monthEnd(from);
  const month = from.slice(0, 7);
  const name = MONTHS[Number(from.slice(5, 7)) - 1]!;
  const n = Number(to.slice(8));
  const rate = (hs: Habit[], a: string, b: string) => (a > t ? null : b < t ? completionRate(hs, idx, a, b) : rateToDate(hs, idx, a, t));
  const active = useMemo(() => habits.filter((h) => !h.archived && h.startDate <= to), [habits, to]);
  const rows = useMemo(() => active.map((h) => ({
    h, st: habitStreak(h, idx, t), rate: rate([h], from, to),
  })), [active, idx, t, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = useMemo(() => rate(active, from, to), [active, idx, t, from, to]); // eslint-disable-line react-hooks/exhaustive-deps
  const weeks = useMemo(() => Array.from({ length: Math.ceil(n / 7) }, (_, i) => {
    const a = addDays(from, i * 7);
    const last = Math.min(n, i * 7 + 7);
    return { i, a: i * 7 + 1, b: last, size: last - i * 7, rate: rate(active, a, addDays(from, last - 1)) };
  }), [active, idx, t, from, n]); // eslint-disable-line react-hooks/exhaustive-deps
  const rank = rows.filter((r) => r.rate !== null).sort((a, b) => b.rate! - a.rate!);
  const facts = useMemo(() => monthFacts(habits, idx, month, t), [habits, idx, month, t]);
  const review = useStore((s) => live(s.reviews[month]));
  const move = (d: -1 | 1) => setFrom((x) => shiftMonth(x, d));
  const openDay = (d: string) => { setState({ selectedDate: d }, false); actions.setSettings({ todayView: 'day' }); go('today'); };

  // Kolom hari ini langsung terlihat di HP, tanpa menggeser tabelnya dulu.
  useEffect(() => {
    const el = table.current;
    if (!el) return;
    const now = el.querySelector<HTMLElement>('.md.now');
    el.scrollLeft = now ? now.offsetLeft - el.clientWidth + 74 : 0;
  }, [from, phone]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      // T kembali ke bulan ini, sama seperti T di Hari Ini (lihat Pintasan keyboard).
      const home = e.key === 't' || e.key === 'T';
      if ((!dir && !home) || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('[aria-modal="true"]')) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (home) setFrom(monthStart(today.current));
      else if (dir) move(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const notes = review
    ? [{ k: 'Yang berjalan baik', v: review.good, i: 'sun' }, { k: 'Yang belum berjalan', v: review.hard, i: 'pulse' }, { k: 'Diubah bulan depan', v: review.change, i: 'target' }]
    : [{ k: 'Paling lancar', v: facts.best[0] && `${facts.best[0].habit.name}, ${pct(facts.best[0].rate)}`, i: 'sun' }, { k: 'Paling sering terlewat', v: facts.hardest[0] && `${facts.hardest[0].habit.name}, ${pct(facts.hardest[0].rate)}`, i: 'pulse' }];
  const shown = notes.filter((x) => x.v);

  return (
    <section className="screen month">
      <Head title={<><em>{name}</em> {from.slice(0, 4)}</>} nav={<>
        <button className="icon-btn" onClick={() => move(-1)} aria-label="Bulan sebelumnya"><Icon name="left" size={21} /></button>
        <button className="icon-btn" onClick={() => move(1)} aria-label="Bulan berikutnya"><Icon name="right" size={21} /></button>
      </>} />
      {!active.length ? <EmptyState text="Tabel bulanan terisi setelah kebiasaan pertama dibuat." action={<button className="btn primary" onClick={openAdd}><Icon name="plus" size={18} /> Tambah kebiasaan</button>} /> : (
        <div className="col month-body" ref={slide}>
          <section className="card" aria-label="Tabel bulan">
            <CardHead icon="month" title={total === null ? 'Belum ada yang dihitung' : `${pct(total)} selesai`} sub={phone ? 'Geser tabel untuk melihat tanggal lain' : 'Klik kotak untuk mengisi hari itu'} />
            <div className="mt" ref={table} style={{ ['--dy' as string]: n } as CSSProperties} data-noswipe>
              <div className="mr" aria-hidden="true">
                <span className="mn" />
                {weeks.map((w) => <span key={w.i} className={`bn w${w.i}`} style={{ gridColumn: `span ${w.size}` }}>{w.size > 3 ? `Minggu ${w.i + 1}` : w.size > 1 ? w.i + 1 : ''}</span>)}
                <span /><span /><span />
              </div>
              <div className="mr" aria-hidden="true">
                <span className="mn" />
                {Array.from({ length: n }, (_, i) => addDays(from, i)).map((d) => <span key={d} className={`md num${d === t ? ' now' : ''}`}>{phone ? DAY_SHORT[weekday(d)] : DAY_SHORT[weekday(d)]!.slice(0, 1)}<b>{Number(d.slice(8))}</b></span>)}
                <span className="sv q">Selesai</span><span className="sv q">Streak</span><span className="sv q">Terbaik</span>
              </div>
              {rows.map(({ h, st, rate: r }) => (
                <div className="mr" key={h.id} style={{ ['--habit' as string]: isAvoid(h) ? 'var(--primary)' : h.color }}>
                  <button className="mn" onClick={(e) => openHabit(h.id, e.currentTarget)} aria-label={`Rincian ${h.name}`}><Glyph name={h.icon} size={19} strokeWidth={1.7} /><span>{h.name}</span></button>
                  <Squares habit={h} idx={idx} from={from} to={to} today={t} onPick={pick} />
                  <b className="sv num">{pct(r)}</b><span className="sv num">{st.current}</span><span className="sv num">{st.best}</span>
                </div>
              ))}
            </div>
          </section>
          <div className="three">
            <section className="card" aria-label="Peringkat">
              <CardHead icon="trophy" title="Peringkat" />
              {rank.length === 0 ? <p className="muted small">Belum ada yang dihitung.</p> : rank.slice(0, 10).map(({ h, rate: r }, i) => (
                <button key={h.id} className="rk" style={{ ['--habit' as string]: h.color }} onClick={(e) => openHabit(h.id, e.currentTarget)}>
                  <span className="muted small num">{i + 1}</span><span className="n">{h.name}</span><span className="br"><i style={{ transform: `scaleX(${r})` }} /></span><b className="num">{pct(r)}</b>
                </button>
              ))}
            </section>
            <section className="card" aria-label="Per minggu">
              <CardHead icon="tally" title="Per minggu" />
              {weeks.map((w) => (
                <div key={w.i} className={`wkr w${w.i}`}>
                  <span>Minggu {w.i + 1}</span><span className="muted small num">{w.a}–{w.b}</span><span className="br"><i style={{ transform: `scaleX(${w.rate ?? 0})` }} /></span><b className="num">{pct(w.rate)}</b>
                </div>
              ))}
            </section>
            <section className="pn p4" aria-label="Tinjauan bulan">
              <CardHead icon="note" title="Tinjauan bulan" />
              {shown.length === 0 ? <p className="small">Tiga pertanyaan singkat: apa yang berjalan, apa yang belum, dan apa yang akan diubah.</p> : shown.map((x) => (
                <div className="rv" key={x.k}><Glyph name={x.i} size={22} /><span><span className="muted small">{x.k}</span><strong>{x.v}</strong></span></div>
              ))}
              {from <= t && <button className="btn block" onClick={() => setWriting(true)}>{review ? 'Ubah tinjauan' : 'Tulis tinjauan bulan ini'}</button>}
            </section>
          </div>
          <div className="two">
            <MonthView habits={active} idx={idx} selected={from} todayKey={t} onSelect={openDay} />
            <section className="card" aria-label="Lencana beruntun">
              <CardHead icon="flame" title="Lencana beruntun" sub="Untuk 7, 21, dan 66 kali beruntun" />
              {rows.slice(0, 10).map(({ h, st }) => (
                <button key={h.id} className="ms" style={{ ['--habit' as string]: h.color }} onClick={(e) => openHabit(h.id, e.currentTarget)}><Glyph name={h.icon} size={21} strokeWidth={1.7} /><span className="n">{h.name}</span><Coins best={st.best} /></button>
              ))}
            </section>
          </div>
        </div>
      )}
      {dialog}
      {writing && <ReviewDialog month={month} onClose={() => setWriting(false)} />}
    </section>
  );
}
