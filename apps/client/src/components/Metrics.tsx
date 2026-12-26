import { type Metric, POINT_MAX, type Point, addDays, diffDays, isValidKey, liveMetrics, metricStats, pointId, pointsByMetric, today } from '@habit/core';
import { type FormEvent, useMemo, useState } from 'react';
import { COLOR_NAME, fmtNum, longDate, shortDate } from '../lib/format';
import { useToday } from '../lib/hooks';
import { actions, useStore } from '../lib/store';
import { COLORS } from '../lib/templates';
import { toast } from '../lib/toast';
import { EmptyState } from './EmptyState';
import { Glyph, HABIT_GLYPHS, HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { Modal } from './Modal';
import { lang } from '../lib/i18n';

type Draft = Pick<Metric, 'name' | 'unit' | 'icon' | 'color' | 'goal'>;

const PRESETS: Draft[] = [
  { name: 'Berat badan', unit: 'kg', icon: 'pulse', color: '#c2415d' },
  { name: 'Tabungan', unit: 'Rp', icon: 'save', color: '#b7802f' },
  { name: 'Lama tidur', unit: 'jam', icon: 'sleep', color: '#6d55c7' },
  { name: 'Lingkar perut', unit: 'cm', icon: 'stretch', color: '#14857a' },
];
const ICONS = ['pulse', 'save', 'sleep', 'stretch', 'strength', 'water', 'meal', 'learn', 'work', 'target', 'smile', 'home'];
const RANGES = [[30, '1 bulan'], [90, '3 bulan'], [365, '1 tahun']] as const;

/** Mata uang di depan angkanya, satuan lain di belakang. */
export const amount = (n: number, unit: string) => (/^(rp|idr|usd|\$|€|£)\.?$/i.test(unit) ? `${n < 0 ? '−' : ''}${unit} ${fmtNum(Math.abs(n))}` : `${fmtNum(n).replace('-', '−')} ${unit}`.trim());

const ago = (date: string, t: string) => { const d = diffDays(t, date); return d === 0 ? 'hari ini' : d === 1 ? 'kemarin' : d < 7 ? `${d} hari lalu` : shortDate(date); };

function usePoints() {
  const points = useStore((s) => s.points);
  return useMemo(() => pointsByMetric(points), [points]);
}
function useMetrics() {
  const all = useStore((s) => s.metrics);
  return useMemo(() => liveMetrics(all), [all]);
}

/** Tab Angka di Progres: hal yang naik turun, bukan selesai atau tidak selesai. */
export function MetricsTab() {
  const list = useMetrics();
  const by = usePoints();
  const [form, setForm] = useState<{ metric?: Metric; draft?: Draft } | null>(null);
  const [days, setDays] = useState<number>(90);
  return (
    <section className="p-section" aria-label="Angka">
      {list.length === 0 ? (
        <EmptyState text="Untuk hal yang naik turun, seperti berat badan atau tabungan. Catat angkanya kapan saja, lalu lihat arahnya." action={
          <div className="chips-row center-row">
            {PRESETS.map((p) => <button key={p.name} className="chip" onClick={() => setForm({ draft: p })}><HabitTile icon={p.icon} color={p.color} size="sm" /> {p.name}</button>)}
            <button className="chip" onClick={() => setForm({})}>+ Angka lain</button>
          </div>} />
      ) : (
        <>
          <div className="filter-bar metric-bar">
            <button className="btn ghost small" onClick={() => setForm({})}><Icon name="plus" size={16} /> Angka baru</button>
            <div className="segmented small" role="group" aria-label="Rentang">
              {RANGES.map(([d, l]) => <button key={d} className={days === d ? 'on' : ''} aria-pressed={days === d} onClick={() => setDays(d)}>{l}</button>)}
            </div>
          </div>
          <div className="metric-grid">
            {list.map((m) => <MetricCard key={m.id} metric={m} points={by.get(m.id) ?? []} days={days} onEdit={() => setForm({ metric: m })} />)}
          </div>
        </>
      )}
      {form && <MetricDialog metric={form.metric} draft={form.draft} onClose={() => setForm(null)} />}
    </section>
  );
}

function MetricCard({ metric: m, points, days, onEdit }: { metric: Metric; points: Point[]; days: number; onEdit: () => void }) {
  const t = useToday();
  const [ask, setAsk] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const st = useMemo(() => metricStats(m, points, t, days), [m, points, t, days]);
  const remove = () => {
    actions.updateMetric(m.id, { deleted: true });
    toast({ title: `${m.name} dihapus`, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.updateMetric(m.id, { deleted: false }) } });
  };
  return (
    <div className="card metric" style={{ ['--habit' as string]: m.color }}>
      <div className="metric-head">
        <HabitTile icon={m.icon} color={m.color} size="sm" />
        <h2 className="card-title grow">{m.name}</h2>
        <button className="btn small" onClick={() => setAsk(t)}>Catat</button>
        <Menu label={`Pilihan untuk ${m.name}`} items={[
          points.length > 0 && { label: 'Semua catatan', icon: <Icon name="note" size={16} />, run: () => setAll(true) },
          { label: 'Ubah', icon: <Icon name="edit" size={16} />, run: onEdit },
          { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: remove },
        ]} />
      </div>
      {!st ? <p className="muted small">Belum ada catatan. Tekan Catat untuk mengisi angka pertama.</p> : (
        <>
          <p className="metric-now"><strong className="num">{amount(st.last.value, m.unit)}</strong> <span className="muted small">{ago(st.last.date, t)}</span></p>
          <p className="muted small">
            {st.change ? `${st.change.by === 0 ? 'Tetap' : `${st.change.by > 0 ? 'Naik' : 'Turun'} ${amount(Math.abs(st.change.by), m.unit)}`} sejak ${shortDate(st.change.since)}.` : 'Perubahannya tampil setelah catatan kedua.'}
            {st.toGoal !== null && ` ${st.toGoal === 0 ? 'Tujuan tercapai.' : `${amount(Math.abs(st.toGoal), m.unit)} lagi ke tujuan ${amount(m.goal!, m.unit)}.`}`}
          </p>
          <MetricChart metric={m} points={points} days={days} todayKey={t} />
        </>
      )}
      {ask && <PointDialog metric={m} date={ask} onClose={() => setAsk(null)} />}
      {all && <PointsDialog metric={m} points={points} onClose={() => setAll(false)} />}
    </div>
  );
}

/** Garis menurut tanggal sebenarnya: jarak antar titik sama dengan jarak harinya. */
function MetricChart({ metric: m, points, days, todayKey }: { metric: Metric; points: Point[]; days: number; todayKey: string }) {
  const from = addDays(todayKey, -days);
  const inside = points.filter((p) => p.date >= from && p.date <= todayKey);
  if (inside.length < 2) return null;
  // Rentang dipersempit ke catatan pertama, supaya grafik baru tidak menempel di tepi kanan.
  const first = inside[0]!.date;
  const span = Math.max(1, diffDays(todayKey, first));
  const values = [...inside.map((p) => p.value), ...(m.goal !== undefined ? [m.goal] : [])];
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.08;
  const [w, h] = [600, 140];
  const x = (d: string) => (diffDays(d, first) / span) * w;
  const y = (v: number) => h - ((v - lo + pad) / (hi - lo + pad * 2)) * h;
  const path = inside.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  return (
    <figure className="metric-fig">
      <svg className="trend metric-line" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`${m.name}, ${inside.length} catatan sejak ${shortDate(first)}, dari ${amount(inside[0]!.value, m.unit)} ke ${amount(inside.at(-1)!.value, m.unit)}`}>
        {m.goal !== undefined && <line x1="0" x2={w} y1={y(m.goal)} y2={y(m.goal)} className="goal" vectorEffect="non-scaling-stroke" />}
        <path d={path} className="trend-line" vectorEffect="non-scaling-stroke" />
        {inside.length <= 60 && <path d={inside.map((p) => `M${x(p.date).toFixed(1)},${y(p.value).toFixed(1)}h0`).join('')} className="metric-dots" vectorEffect="non-scaling-stroke" />}
      </svg>
      <div className="metric-axis num" aria-hidden="true"><span>{fmtNum(hi)}</span><span>{fmtNum(lo)}</span></div>
      <figcaption className="mood-axis"><span>{shortDate(first)}</span>{m.goal !== undefined && <span><i className="lg-goal" /> Tujuan {amount(m.goal, m.unit)}</span>}<span>{shortDate(todayKey)}</span></figcaption>
    </figure>
  );
}

/** Angka dengan koma atau titik desimal; titik ribuan di "1.500.000" ikut dikenali. */
export function parseAmount(s: string): number | null {
  let x = s.trim().replace(/\s/g, '').replace('−', '-');
  if (!x) return null;
  if (lang === 'en') x = x.replace(/,(?=\d{3}(\D|$))/g, '');
  if (x.includes(',')) x = x.replace(/\./g, '').replace(',', '.');
  else if (lang === 'id' && /^-?\d{1,3}(\.\d{3})+$/.test(x)) x = x.replace(/\./g, '');
  const n = Number(x);
  return Number.isFinite(n) && Math.abs(n) <= POINT_MAX ? n : null;
}

const plain = (n: number) => (lang === 'en' ? String(n) : String(n).replace('.', ','));

export function PointDialog({ metric: m, date, onClose }: { metric: Metric; date: string; onClose: () => void }) {
  const t = useToday();
  const points = useStore((s) => s.points);
  const [day, setDay] = useState(date > t ? t : date);
  const at = (d: string) => { const p = points[pointId(m.id, d)]; return p && !p.deleted ? p : undefined; };
  const [text, setText] = useState(() => { const p = at(day); return p ? plain(p.value) : ''; });
  const n = parseAmount(text);
  const cur = at(day);
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (n === null || !isValidKey(day) || day > t) return;
    actions.setPoint(m.id, day, n);
    onClose();
  };
  return (
    <Modal title={m.name} onClose={onClose} footer={<>
      {cur && <button className="btn ghost danger-text" onClick={() => { actions.setPoint(m.id, day, null); toast({ title: `Catatan ${shortDate(day)} dihapus`, icon: 'undo', action: { label: 'Urungkan', run: () => actions.setPoint(m.id, day, cur.value) } }); onClose(); }}>Hapus</button>}
      <span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="point-form" className="btn primary" disabled={n === null || !isValidKey(day) || day > t}>Simpan</button></>}>
      <form id="point-form" className="form" onSubmit={save}>
        <label className="field"><span>Angka{m.unit && ` (${m.unit})`}</span><input inputMode="decimal" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} placeholder="mis. 68,5" /></label>
        {text.trim() !== '' && (n === null ? <p className="form-error" role="alert">Isi dengan angka.</p> : Math.abs(n) >= 1000 && <p className="muted small">{amount(n, m.unit)}</p>)}
        <label className="field"><span>Tanggal</span><input type="date" value={day} max={t} onChange={(e) => { setDay(e.target.value); const p = at(e.target.value); if (p) setText(plain(p.value)); }} /></label>
        {cur && plain(cur.value) !== text && <p className="muted small">Menggantikan {amount(cur.value, m.unit)} pada tanggal itu.</p>}
      </form>
    </Modal>
  );
}

function PointsDialog({ metric: m, points, onClose }: { metric: Metric; points: Point[]; onClose: () => void }) {
  const [limit, setLimit] = useState(30);
  const [edit, setEdit] = useState<string | null>(null);
  const list = [...points].reverse();
  return (
    <Modal title={`Catatan ${m.name}`} onClose={onClose}>
      <ul className="point-list">
        {list.slice(0, limit).map((p, i) => {
          const d = list[i + 1] ? Math.round((p.value - list[i + 1]!.value) * 1000) / 1000 : 0;
          return (
            <li key={p.id}>
              <button onClick={() => setEdit(p.date)} aria-label={`Ubah ${amount(p.value, m.unit)}, ${longDate(p.date)}`}>
                <span className="grow">{longDate(p.date)}</span>
                {d !== 0 && <span className="muted small num">{d > 0 ? '+' : '−'}{fmtNum(Math.abs(d))}</span>}
                <strong className="num">{amount(p.value, m.unit)}</strong>
              </button>
            </li>
          );
        })}
      </ul>
      {list.length > limit && <button className="btn ghost" onClick={() => setLimit((n) => n + 60)}>Tampilkan lebih banyak</button>}
      {edit && <PointDialog metric={m} date={edit} onClose={() => setEdit(null)} />}
    </Modal>
  );
}

function MetricDialog({ metric, draft, onClose }: { metric?: Metric; draft?: Draft; onClose: () => void }) {
  const from = metric ?? draft;
  const [name, setName] = useState(from?.name ?? '');
  const [unit, setUnit] = useState(from?.unit ?? '');
  const [icon, setIcon] = useState(from?.icon ?? 'target');
  const [color, setColor] = useState(from?.color ?? COLORS[1]!);
  const [goal, setGoal] = useState(from?.goal !== undefined ? plain(from.goal) : '');
  const [first, setFirst] = useState('');
  const g = goal.trim() ? parseAmount(goal) : undefined;
  const v = first.trim() ? parseAmount(first) : undefined;
  const ok = !!name.trim() && g !== null && v !== null;
  const save = (e: FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    const input = { name, unit, icon, color, goal: g ?? undefined };
    if (metric) actions.updateMetric(metric.id, input);
    else {
      const m = actions.addMetric(input);
      if (v !== undefined && v !== null) actions.setPoint(m.id, today(), v);
    }
    onClose();
  };
  return (
    <Modal title={metric ? 'Ubah angka' : 'Angka baru'} onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="metric-form" className="btn primary" disabled={!ok}>{metric ? 'Simpan' : 'Tambah'}</button></>}>
      <form id="metric-form" className="form" onSubmit={save}>
        <label className="field"><span>Nama</span><input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="mis. Berat badan" /></label>
        <div className="row-2">
          <label className="field"><span>Satuan</span><input value={unit} maxLength={24} onChange={(e) => setUnit(e.target.value)} placeholder="mis. kg" /></label>
          <label className="field"><span>Tujuan (opsional)</span><input inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value)} placeholder="mis. 65" /></label>
        </div>
        {!metric && <label className="field"><span>Angka hari ini (opsional)</span><input inputMode="decimal" value={first} onChange={(e) => setFirst(e.target.value)} placeholder="mis. 68,5" /></label>}
        {(g === null || v === null) && <p className="form-error" role="alert">Isi dengan angka.</p>}
        <fieldset className="field">
          <legend>Ikon</legend>
          <div className="icon-grid" style={{ ['--pick' as string]: color }}>
            {ICONS.map((i) => <button type="button" key={i} className={`icon-pick${i === icon ? ' on' : ''}`} aria-pressed={i === icon} aria-label={`Ikon ${HABIT_GLYPHS[i]?.label ?? ''}`} onClick={() => setIcon(i)}><Glyph name={i} size={22} /></button>)}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Warna</legend>
          <div className="swatches">{COLORS.map((c) => <button type="button" key={c} className={`swatch${c === color ? ' on' : ''}`} style={{ background: c }} aria-pressed={c === color} aria-label={`Warna ${COLOR_NAME[c]}`} onClick={() => setColor(c)} />)}</div>
        </fieldset>
      </form>
    </Modal>
  );
}

/** Di Hari Ini: angka yang dipantau, satu ketukan untuk mencatat pada tanggal yang sedang dilihat. */
export function MetricRow({ date }: { date: string }) {
  const list = useMetrics();
  const by = usePoints();
  const t = useToday();
  const [ask, setAsk] = useState<Metric | null>(null);
  if (!list.length) return null;
  return (
    <section className="group" aria-label="Angka yang dipantau">
      <h3 className="group-title">Angka</h3>
      <ul className="habit-list metric-list">
        {list.map((m) => {
          const p = by.get(m.id)?.filter((x) => x.date <= date).at(-1);
          return (
            <li key={m.id}>
              <button onClick={() => setAsk(m)} aria-label={`Catat ${m.name}`}>
                <HabitTile icon={m.icon} color={m.color} size="sm" />
                <span className="grow">{m.name}</span>
                {p ? <span className="metric-last"><strong className="num">{amount(p.value, m.unit)}</strong><span className="muted small">{p.date === date && date !== t ? 'tercatat' : ago(p.date, t)}</span></span> : <span className="muted small">Belum ada</span>}
              </button>
            </li>
          );
        })}
      </ul>
      {ask && <PointDialog metric={ask} date={date} onClose={() => setAsk(null)} />}
    </section>
  );
}
