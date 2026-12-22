import { type Category, liveCategories, today } from '@habit/core';
import { useMemo, useState } from 'react';
import { type HabitInput, actions, getState, useStore } from '../lib/store';
import { CatTile } from './Categories';
import { PlantArt } from './Garden';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';

const h = (name: string, icon: string, color: string, target = 1, unit = 'kali', timeOfDay: HabitInput['timeOfDay'] = 'anytime', reminder: string | null = null, extra: Partial<HabitInput> = {}): HabitInput => ({
  name, icon, color, frequency: { kind: 'daily' }, target, unit, timeOfDay, reminder, startDate: '', ...extra,
});

/** Kebiasaan awal yang disarankan per kategori bawaan. */
export const STARTERS: Record<string, HabitInput[]> = {
  'cat-kesehatan': [h('Minum air', 'water', '#2f6fb0', 8, 'gelas'), h('Makan sayur & buah', 'nutrition', '#1e6b47', 1, 'kali', 'afternoon'), h('Tidur sebelum jam 11', 'sleep', '#6d55c7', 1, 'kali', 'evening', '22:00'), h('Minum vitamin', 'vitamin', '#c2415d', 1, 'kali', 'morning')],
  'cat-kebugaran': [h('Jalan kaki', 'walk', '#14857a', 20, 'menit', 'afternoon'), h('Olahraga', 'strength', '#cf6a2c', 30, 'menit', 'morning', '07:00', { frequency: { kind: 'weekdays', days: [1, 3, 5] } }), h('Peregangan', 'run', '#cf6a2c', 5, 'menit', 'morning')],
  'cat-pikiran': [h('Meditasi', 'meditate', '#1e6b47', 10, 'menit', 'morning', '06:30'), h('Jurnal syukur', 'gratitude', '#c2415d', 1, 'kali', 'evening'), h('Tanpa gawai sebelum tidur', 'detox', '#56657a', 1, 'kali', 'evening')],
  'cat-belajar': [h('Membaca', 'read', '#6d55c7', 10, 'halaman', 'evening', '20:00'), h('Belajar bahasa', 'language', '#2f6fb0', 15, 'menit'), h('Latihan koding', 'code', '#14857a', 30, 'menit')],
  'cat-produktivitas': [h('Rencanakan hari', 'journal', '#2f6fb0', 1, 'kali', 'morning', '07:30'), h('Fokus tanpa gangguan', 'target', '#b7802f', 50, 'menit'), h('Bangun pagi', 'sun', '#b7802f', 1, 'kali', 'morning')],
  'cat-keuangan': [h('Catat pengeluaran', 'save', '#b7802f', 1, 'kali', 'evening', '21:00'), h('Menabung', 'save', '#1e6b47', 1, 'kali', 'anytime', null, { frequency: { kind: 'perWeek', times: 1 } })],
  'cat-rumah': [h('Rapikan tempat tidur', 'clean', '#56657a', 1, 'kali', 'morning'), h('Bersih-bersih 10 menit', 'clean', '#14857a', 10, 'menit', 'evening'), h('Siram tanaman', 'grow', '#1e6b47', 1, 'kali', 'morning', null, { frequency: { kind: 'everyN', every: 2 } })],
  'cat-sosial': [h('Hubungi keluarga', 'smile', '#d0662b', 1, 'kali', 'anytime', null, { frequency: { kind: 'perWeek', times: 2 } }), h('Ucapkan terima kasih', 'gratitude', '#c2415d')],
  'cat-rohani': [h('Sholat tepat waktu', 'pray', '#1e6b47', 5, 'kali'), h('Mengaji', 'read', '#1e6b47', 1, 'halaman', 'evening'), h('Dzikir pagi', 'pray', '#14857a', 1, 'kali', 'morning')],
};

/**
 * Sambutan pertama: nama, minat (kategori), lalu kebiasaan awal yang sudah dipilihkan.
 * Muncul sekali di perangkat baru yang belum punya kebiasaan.
 */
export function Onboarding({ onSignIn }: { onSignIn: () => void }) {
  const catsMap = useStore((s) => s.categories);
  const cats = useMemo(() => liveCategories(catsMap).filter((c) => STARTERS[c.id]), [catsMap]);
  const [step, setStep] = useState(0);
  const [name, setName] = useState(getState().settings.name ?? '');
  const [picked, setPicked] = useState<string[]>([]);
  const suggestions = useMemo(() => picked.flatMap((id) => (STARTERS[id] ?? []).map((t, i) => ({ key: `${id}:${i}`, cat: cats.find((c) => c.id === id)!, t }))), [picked, cats]);
  const [chosen, setChosen] = useState<Set<string> | null>(null);
  const sel = chosen ?? new Set(picked.flatMap((id) => [`${id}:0`]).slice(0, 5));

  const finish = (create: boolean) => {
    if (create) {
      const t = today();
      for (const s of suggestions) if (sel.has(s.key)) actions.addHabit({ ...s.t, startDate: t, category: s.cat.name });
    }
    actions.setSettings({ name: name.trim(), onboarded: true });
  };
  const toggleCat = (id: string) => {
    setChosen(null);
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  };
  const toggle = (k: string) => setChosen(() => {
    const n = new Set(sel);
    if (n.has(k)) n.delete(k);
    else n.add(k);
    return n;
  });

  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label="Selamat datang">
      <div className="onboard-card">
        <div className="onboard-steps" aria-hidden="true">{[0, 1, 2].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
        {step === 0 && (
          <section className="onboard-step">
            <EmptyGarden />
            <h1 className="onboard-title">Satu tanaman untuk tiap kebiasaan</h1>
            <p className="muted">Tanamannya tumbuh setiap kali kebiasaan dicentang dan layu kalau terlewat.</p>
            <label className="field">
              <span>Mau dipanggil siapa?</span>
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="mis. Hendra" autoFocus onKeyDown={(e) => e.key === 'Enter' && setStep(1)} />
            </label>
            <div className="btn-row">
              <button className="btn primary block" onClick={() => setStep(1)}>Lanjut <Icon name="right" size={16} /></button>
            </div>
            <button className="link" onClick={() => { actions.setSettings({ onboarded: true }); onSignIn(); }}>Sudah punya akun? Masuk atau pindai QR</button>
          </section>
        )}
        {step === 1 && (
          <section className="onboard-step">
            <h1 className="onboard-title">Apa yang ingin kamu tingkatkan?</h1>
            <p className="muted">Pilih satu atau beberapa. Langkah berikutnya menampilkan contoh kebiasaannya.</p>
            <div className="onboard-cats" role="group" aria-label="Area hidup">
              {cats.map((c: Category) => (
                <button key={c.id} className={`onboard-cat${picked.includes(c.id) ? ' on' : ''}`} style={{ ['--cat' as string]: c.color }} aria-pressed={picked.includes(c.id)} onClick={() => toggleCat(c.id)}>
                  <CatTile cat={c} size={32} />
                  <span>{c.name}</span>
                  {picked.includes(c.id) && <i className="tick" aria-hidden="true"><Icon name="check" size={12} strokeWidth={3} /></i>}
                </button>
              ))}
            </div>
            <div className="btn-row">
              <button className="btn ghost" onClick={() => setStep(0)}><Icon name="left" size={16} /> Kembali</button>
              <span className="spacer" />
              <button className="btn primary" disabled={!picked.length} onClick={() => setStep(2)}>Lanjut <Icon name="right" size={16} /></button>
            </div>
          </section>
        )}
        {step === 2 && (
          <section className="onboard-step">
            <h1 className="onboard-title">Mulai dari sini</h1>
            <p className="muted">Centang yang ingin dicoba. Semuanya bisa diubah kapan saja.</p>
            <ul className="onboard-list">
              {suggestions.map((s) => (
                <li key={s.key}>
                  <label className={sel.has(s.key) ? 'on' : ''}>
                    <input type="checkbox" checked={sel.has(s.key)} onChange={() => toggle(s.key)} />
                    <HabitTile icon={s.t.icon} color={s.t.color} size="sm" />
                    <span className="grow"><strong>{s.t.name}</strong><span className="muted small">{s.cat.name}{s.t.target > 1 ? ` · ${s.t.target} ${s.t.unit}` : ''}</span></span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="btn-row">
              <button className="btn ghost" onClick={() => setStep(1)}><Icon name="left" size={16} /> Kembali</button>
              <span className="spacer" />
              <button className="btn primary" onClick={() => finish(true)} disabled={sel.size === 0}>Mulai dengan {sel.size} kebiasaan</button>
            </div>
          </section>
        )}
        <button className="onboard-skip link" onClick={() => finish(false)}>Lewati</button>
      </div>
    </div>
  );
}

/** Ilustrasi keadaan kosong: empat tahap tanaman dari kebun, dari biji sampai semak. */
export function EmptyGarden() {
  return (
    <span className="empty-art garden" aria-hidden="true">
      {[0, 1, 2, 3].map((level) => <PlantArt key={level} level={level} color="var(--primary)" size={56} />)}
    </span>
  );
}
