import { type Category, liveCategories, today } from '@habit/core';
import { useMemo, useRef, useState } from 'react';
import { ideaSummary } from '../lib/format';
import { ALL_IDEAS, IDEAS, type Idea, ideaKey, matchesIdea } from '../lib/ideas';
import { lazyPart } from '../lib/parts';
import { PACKS } from '../lib/packs';
import { type HabitInput, actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { CatFilter } from './Categories';
import { HabitTile } from './Glyph';
import { type HabitPreset, HabitForm } from './HabitForm';
import { Icon } from './Icon';
import { Modal } from './Modal';

const PackDialog = lazyPart(() => import('./PackDialog').then((m) => m.PackDialog));

/**
 * Pustaka kegiatan: cari atau saring per kategori. Tombol + langsung menambahkan,
 * mengetuk barisnya membuka formulir yang sudah terisi untuk disesuaikan dulu.
 */
export function ExploreDialog({ onClose, onTask }: { /** Pindah ke tugas sekali jadi. */ onTask?: () => void; /** `added`: berapa yang jadi ditambahkan selama terbuka. */ onClose: (added: number) => void }) {
  const catsMap = useStore((s) => s.categories);
  const habits = useStore((s) => s.habits);
  const cats = useMemo(() => liveCategories(catsMap).filter((c) => IDEAS[c.id]), [catsMap]);
  const tracked = useMemo(() => new Set(Object.values(habits).filter((h) => !h.deleted).map((h) => ideaKey(h.name))), [habits]);
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [preset, setPreset] = useState<HabitPreset | null>(null);
  // Yang dibuat sendiri langsung selesai; yang dipilih dari daftar membiarkan daftarnya terbuka untuk menambah lagi.
  const own = useRef<'open' | 'saved' | null>(null);
  const make = () => { own.current = 'open'; setPreset({ name: q.trim() }); };
  const [packs, setPacks] = useState(false);
  const [added, setAdded] = useState(0);

  // Mengikuti nama kategori yang mungkin sudah diganti; kategori yang dihapus tetap tampil di pencarian tanpa judul sendiri.
  const nameOf = (id: string) => catsMap[id]?.deleted ? '' : catsMap[id]?.name ?? '';
  const hits = ALL_IDEAS.filter((i) => (!cat || nameOf(i.cat) === cat) && matchesIdea(q, i.habit.name, nameOf(i.cat)));
  const groups: { cat: Category | null; items: Idea[] }[] = [
    ...cats.map((c) => ({ cat: c as Category | null, items: hits.filter((i) => i.cat === c.id) })),
    { cat: null, items: hits.filter((i) => !nameOf(i.cat)) },
  ].filter((g) => g.items.length);
  const withCat = (i: Idea): HabitInput => ({ ...i.habit, startDate: today(), ...(nameOf(i.cat) && { category: nameOf(i.cat) }) });

  const add = (i: Idea) => {
    const h = actions.addHabit(withCat(i));
    setAdded((n) => n + 1);
    toast({ title: `${h.name} ditambahkan`, icon: 'check', action: { label: 'Urungkan', run: () => { actions.deleteHabit(h.id); setAdded((n) => n - 1); } } });
  };

  return (
    <Modal title="Tambah kebiasaan" wide onClose={() => onClose(added)}
      footer={<>{added > 0 ? <span className="muted small" role="status">{`${added} ditambahkan`}</span> : <span role="status" />}<button className="btn" onClick={make}>Buat sendiri</button>{onTask && added === 0 && <button className="btn ghost" onClick={onTask}>Tugas sekali</button>}<button className="btn primary foot-done" onClick={() => onClose(added)}>Selesai</button></>}>
      <div className="explore-tools">
        <div className="search-field wide">
          <Icon name="search" size={18} />
          <input type="search" value={q} maxLength={40} onChange={(e) => setQ(e.target.value)} placeholder="Cari, mis. tidur atau masak" aria-label="Cari kegiatan" autoComplete="off" enterKeyHint="search" />
        </div>
        <CatFilter cats={cats} value={cat} onChange={setCat} />
      </div>
      {!q && !cat && (
        <button data-first className="explore-packs" onClick={() => setPacks(true)}>
          <span className="grow"><strong>Paket kebiasaan</strong><span className="muted small">{PACKS.length} rangkaian yang saling menyambung</span></span>
          <Icon name="right" size={18} />
        </button>
      )}
      {groups.length === 0 && (
        <div className="explore-none">
          <p className="muted">Tidak ada kegiatan yang cocok.</p>
          {q.trim() && <button className="btn" onClick={make}><Icon name="plus" size={16} /> Buat “{q.trim()}”</button>}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.cat?.id ?? 'none'} className="explore-group" aria-label={g.cat?.name ?? 'Lainnya'}>
          {!cat && <h3 className="group-title">{g.cat?.name ?? 'Lainnya'}</h3>}
          <ul className="explore-list">
            {g.items.map((i) => {
              const known = tracked.has(ideaKey(i.habit.name));
              return (
                <li key={i.habit.name}>
                  <button className="explore-main" disabled={known} onClick={() => setPreset(withCat(i))} aria-label={`Sesuaikan ${i.habit.name}`}>
                    <HabitTile icon={i.habit.icon} color={i.habit.color} size="sm" />
                    <span className="grow"><strong>{i.habit.name}</strong><span className="muted small">{known ? 'Sudah dilacak' : ideaSummary(i.habit)}</span></span>
                  </button>
                  {known
                    ? <span className="explore-known" aria-hidden="true"><Icon name="check" size={18} /></span>
                    : <button className="icon-btn" onClick={() => add(i)} aria-label={`Tambah ${i.habit.name}`}><Icon name="plus" size={20} /></button>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {preset && <HabitForm preset={preset} onAdded={() => { setAdded((n) => n + 1); if (own.current) own.current = 'saved'; }} onClose={() => { setPreset(null); if (own.current === 'saved') onClose(added + 1); own.current = null; }} />}
      {packs && <PackDialog onClose={() => setPacks(false)} onAdded={(n) => setAdded((x) => x + n)} />}
    </Modal>
  );
}
