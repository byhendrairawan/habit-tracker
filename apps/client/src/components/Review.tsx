import { REVIEW_MAX, type Review, monthFacts, prevMonth } from '@habit/core';
import { useMemo, useState } from 'react';
import { MONTHS, pct } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { live, monthLabel } from '../lib/offers';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';

const QUESTIONS: { key: 'good' | 'hard' | 'change'; ask: string; hint: string }[] = [
  { key: 'good', ask: 'Apa yang berjalan baik?', hint: 'mis. membaca sebelum tidur hampir tidak pernah lewat' },
  { key: 'hard', ask: 'Apa yang belum berjalan?', hint: 'mis. olahraga sering batal karena pulang malam' },
  { key: 'change', ask: 'Apa yang akan diubah bulan depan?', hint: 'mis. pindahkan olahraga ke pagi, cukup 10 menit' },
];

/** Tiga pertanyaan singkat untuk satu bulan, dengan angka bulan itu sebagai bahan. */
export function ReviewDialog({ month, onClose }: { month: string; onClose: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const saved = useStore((s) => live(s.reviews[month]));
  const plan = useStore((s) => live(s.reviews[prevMonth(month)])?.change);
  const [a, setA] = useState({ good: saved?.good ?? '', hard: saved?.hard ?? '', change: saved?.change ?? '' });
  const facts = useMemo(() => monthFacts(habits, idx, month, t), [habits, idx, month, t]);
  const names = (rows: typeof facts.best) => rows.map((r) => `${r.habit.name} (${pct(r.rate)})`).join(', ');
  const empty = !a.good.trim() && !a.hard.trim() && !a.change.trim();
  const save = () => {
    actions.saveReview(month, a);
    toast({ title: empty ? `Tinjauan ${monthLabel(month)} dihapus` : `Tinjauan ${monthLabel(month)} disimpan`, ...(!empty && { body: 'Bisa dibaca lagi di Progres, tab Jurnal.' }), icon: 'check' });
    onClose();
  };
  return (
    <Modal title={`Tinjauan ${monthLabel(month)}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="review-form" className="btn primary" disabled={empty && !saved}>Simpan</button></>}>
      <form id="review-form" className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        {facts.rate !== null && (
          <div className="review-facts small">
            <p><strong>{pct(facts.rate)}</strong> jadwal bulan ini selesai.</p>
            {facts.best.length > 0 && <p><span className="muted">Paling lancar:</span> {names(facts.best)}</p>}
            {facts.hardest.length > 0 && <p><span className="muted">Paling sering terlewat:</span> {names(facts.hardest)}</p>}
            {plan && <p><span className="muted">Rencana dari bulan sebelumnya:</span> {plan}</p>}
          </div>
        )}
        {QUESTIONS.map((q) => (
          <label className="field" key={q.key}>
            <span>{q.ask}</span>
            <textarea rows={3} maxLength={REVIEW_MAX} value={a[q.key]} placeholder={q.hint} onChange={(e) => setA((x) => ({ ...x, [q.key]: e.target.value }))} />
          </label>
        ))}
      </form>
    </Modal>
  );
}

/** Kartu di Progres, tab Jurnal: tulis untuk bulan ini atau bulan lalu, dan baca yang lama. */
export function ReviewCard() {
  const t = useToday();
  const reviews = useStore((s) => s.reviews);
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const now = t.slice(0, 7);
  const list = useMemo(() => Object.values(reviews).filter((r) => !r.deleted).sort((a, b) => (a.id < b.id ? 1 : -1)), [reviews]);
  const missing = [now, prevMonth(now)].filter((m) => !live(reviews[m]));
  const shown = all ? list : list.slice(0, 3);
  return (
    <div className="card">
      <h2 className="card-title">Tinjauan bulanan</h2>
      <p className="muted small">Tiga pertanyaan singkat: apa yang berjalan, apa yang belum, dan apa yang akan diubah.</p>
      {missing.length > 0 && (
        <div className="btn-row review-new">
          {missing.map((m) => <button key={m} className="btn small" onClick={() => setOpen(m)}><Icon name="edit" size={16} /> Tulis {monthLabel(m)}</button>)}
        </div>
      )}
      {shown.map((r) => (
        <article className="review" key={r.id}>
          <header><h3>{monthLabel(r.id)}</h3><button className="link small-link" onClick={() => setOpen(r.id)} aria-label={`Ubah tinjauan ${monthLabel(r.id)}`}>Ubah</button></header>
          <dl>
            {([['Berjalan', r.good], ['Belum', r.hard], ['Diubah', r.change]] as const).map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
          </dl>
        </article>
      ))}
      {list.length > 3 && <button className="btn ghost" onClick={() => setAll((v) => !v)}>{all ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${list.length})`}</button>}
      {open && <ReviewDialog month={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
