import { type Category, liveCategories, today } from '@habit/core';
import { useMemo, useState } from 'react';
import { ideaSummary } from '../lib/format';
import { type HabitInput, actions, getState, useStore } from '../lib/store';
import { IDEAS, STARTER_COUNT } from '../lib/ideas';
import { CatTile } from './Categories';
import { EmptyGarden } from './EmptyGarden';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { lang, setLang } from '../lib/i18n';

/** Kebiasaan awal per kategori: beberapa yang pertama dari pustaka kegiatan. */
const STARTERS: Record<string, HabitInput[]> = Object.fromEntries(Object.entries(IDEAS).map(([id, list]) => [id, list.slice(0, STARTER_COUNT)]));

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
            <button className="link" lang={lang === 'en' ? 'id' : 'en'} onClick={() => { actions.setSettings({ name: name.trim() }); setLang(lang === 'en' ? 'id' : 'en'); }}>{lang === 'en' ? 'Ganti ke bahasa Indonesia' : 'Switch to English'}</button>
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
                    <span className="grow"><strong>{s.t.name}</strong><span className="muted small">{ideaSummary(s.t)}</span></span>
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
