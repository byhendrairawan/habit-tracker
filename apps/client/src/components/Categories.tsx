import { type Category, type Habit, catKey, categoryOf, liveCategories, usedCategories } from '@habit/core';
import { useMemo, useState } from 'react';
import { actions, useStore } from '../lib/store';
import { COLOR_NAME } from '../lib/format';
import { toast } from '../lib/toast';
import { Glyph, HABIT_GLYPHS, HABIT_GLYPH_KEYS } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Palet kategori = palet kebiasaan. */
export const CAT_COLORS = ['#1e6b47', '#2f6fb0', '#6d55c7', '#c2415d', '#cf6a2c', '#b7802f', '#14857a', '#56657a', '#d0662b'];

export function useCategories(): Category[] {
  const map = useStore((s) => s.categories);
  return useMemo(() => liveCategories(map), [map]);
}

/** Kategori yang dipakai kebiasaan (termasuk kategori teks lama), urut sesuai pengelola. */
export function useUsedCategories(habits: Habit[]) {
  const cats = useCategories();
  return useMemo(() => usedCategories(habits, cats), [habits, cats]);
}

/** Ubin ikon kategori. */
export function CatTile({ cat, size = 32 }: { cat: Pick<Category, 'icon' | 'color'>; size?: number }) {
  return (
    <span className="cat-tile" style={{ ['--cat' as string]: cat.color, width: size, height: size }} aria-hidden="true">
      <Glyph name={cat.icon} size={Math.round(size * 0.58)} solid />
    </span>
  );
}

/** Baris chip filter: Semua + kategori yang dipakai. */
export function CatFilter({ cats, value, onChange, count }: { /** Berapa kebiasaan di kategori ini ('' = semua). */ count?: (name: string) => number; cats: Category[]; value: string; onChange: (v: string) => void }) {
  if (!cats.length) return null;
  return (
    <div className="filter-row" role="group" aria-label="Kategori">
      <button className={`chip${!value ? ' on' : ''}`} aria-pressed={!value} onClick={() => onChange('')}><Glyph name="habits" size={17} /> <span>Semua</span>{count && <span className="k num">{count('')}</span>}</button>
      {cats.map((c) => (
        <button key={c.id} className={`chip cat-filter${catKey(value) === catKey(c.name) ? ' on' : ''}`} style={{ ['--cat' as string]: c.color }}
          aria-pressed={catKey(value) === catKey(c.name)} onClick={() => onChange(c.name)}>
          <Glyph name={c.icon} size={17} /> <span>{c.name}</span>{count && <span className="k num">{count(c.name)}</span>}
        </button>
      ))}
    </div>
  );
}

/** Pilihan kategori di formulir kebiasaan: chip berikon, "Tanpa", dan buat baru di tempat. */
export function CategoryPicker({ value, onChange, onManage }: { value: string; onChange: (v: string) => void; onManage?: () => void }) {
  const cats = useCategories();
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const known = cats.some((c) => catKey(c.name) === catKey(value));
  const create = () => {
    const n = name.trim();
    if (!n) return setAdding(false);
    const existing = cats.find((c) => catKey(c.name) === catKey(n));
    const c = existing ?? actions.addCategory({ name: n, icon: 'tag', color: CAT_COLORS[cats.length % CAT_COLORS.length]! });
    if (c) onChange(c.name);
    setName('');
    setAdding(false);
  };
  return (
    <div className="cat-picker" role="radiogroup" aria-label="Kategori">
      <button type="button" role="radio" aria-checked={!value} className={`chip${!value ? ' on' : ''}`} onClick={() => onChange('')}>Tanpa</button>
      {cats.map((c) => {
        const on = catKey(value) === catKey(c.name);
        return (
          <button type="button" role="radio" aria-checked={on} key={c.id} className={`chip cat-filter${on ? ' on' : ''}`} style={{ ['--cat' as string]: c.color }} onClick={() => onChange(c.name)}>
            <Glyph name={c.icon} size={16} solid /> {c.name}
          </button>
        );
      })}
      {value && !known && (
        <button type="button" role="radio" aria-checked className="chip on" onClick={() => onChange(value)}><Glyph name="tag" size={16} /> {value}</button>
      )}
      {adding ? (
        <span className="cat-new">
          <input autoFocus value={name} maxLength={24} placeholder="Nama kategori" aria-label="Nama kategori baru"
            onChange={(e) => setName(e.target.value)}
            data-esc onKeyDown={(e) => {
              if (e.key === 'Enter') { e.preventDefault(); create(); }
              if (e.key === 'Escape') { e.stopPropagation(); setAdding(false); }
            }} />
          <button type="button" className="btn primary small" onClick={create}>Tambah</button>
        </span>
      ) : (
        <button type="button" className="chip dashed" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> Baru</button>
      )}
      {onManage && <button type="button" className="link small-link" onClick={onManage}>Kelola kategori</button>}
    </div>
  );
}

/** Pengelola kategori: ubah nama, ikon, warna, urutan; tambah dan hapus. */
export function CategoryManager({ onClose }: { onClose: () => void }) {
  const cats = useCategories();
  const habitsMap = useStore((s) => s.habits);
  const habits = useMemo(() => Object.values(habitsMap).filter((h) => !h.deleted), [habitsMap]);
  const orphans = useMemo(() => usedCategories(habits, cats).filter((c) => c.id.startsWith('orphan:')), [habits, cats]);
  const count = (name: string) => habits.filter((h) => h.category && catKey(h.category) === catKey(name)).length;
  const [editing, setEditing] = useState<{ cat: Category; isNew?: boolean } | null>(null);

  const move = (i: number, dir: -1 | 1) => {
    const ids = cats.map((c) => c.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    actions.reorderCategories(ids);
  };
  const remove = (c: Category) => {
    const used = habits.filter((h) => h.category && catKey(h.category) === catKey(c.name)).map((h) => h.id);
    const n = actions.deleteCategory(c.id, c.id.startsWith('orphan:') ? c.name : undefined) ?? 0;
    toast({ title: `Kategori ${c.name} dihapus`, body: n ? `${n} kebiasaan kini tanpa kategori.` : undefined, icon: 'undo', ttl: 8000, action: { label: 'Urungkan', run: () => actions.undeleteCategory(c, used) } });
  };

  if (editing) return <CategoryEditor initial={editing.cat} isNew={editing.isNew} onClose={() => setEditing(null)} />;

  return (
    <Modal title="Kategori" onClose={onClose} footer={<><span className="spacer" /><button className="btn primary" onClick={() => setEditing({ isNew: true, cat: { id: '', name: '', icon: 'tag', color: CAT_COLORS[cats.length % CAT_COLORS.length]!, sortOrder: 0, updatedAt: 0, deleted: false } })}><Icon name="plus" size={16} /> Kategori baru</button></>}>
      <p className="muted small">Kelompokkan kebiasaan menurut area hidup. Ikon dan warna kategori tampil di layar Hari Ini, Kebiasaan, dan Progres.</p>
      <ul className="cat-manage">
        {[...cats, ...orphans].map((c, i) => {
          const orphan = c.id.startsWith('orphan:');
          return (
            <li key={c.id}>
              <CatTile cat={c} size={36} />
              <span className="grow"><strong>{c.name}</strong><span className="muted small">{count(c.name)} kebiasaan{orphan ? ', belum diatur' : ''}</span></span>
              {!orphan && (
                <span className="order-btns">
                  <button className="icon-btn small" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Naikkan ${c.name}`}><Icon name="up" size={16} /></button>
                  <button className="icon-btn small" onClick={() => move(i, 1)} disabled={i === cats.length - 1} aria-label={`Turunkan ${c.name}`}><Icon name="down" size={16} /></button>
                </span>
              )}
              <button className="icon-btn small" onClick={() => setEditing({ cat: c })} aria-label={`Ubah ${c.name}`}><Icon name="edit" size={16} /></button>
              <button className="icon-btn small danger-text" onClick={() => remove(c)} aria-label={`Hapus ${c.name}`}><Icon name="trash" size={16} /></button>
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

function CategoryEditor({ initial, isNew, onClose }: { initial: Category; isNew?: boolean; onClose: () => void }) {
  const [name, setName] = useState(initial.name);
  const [icon, setIcon] = useState(initial.icon);
  const [color, setColor] = useState(initial.color);
  const [error, setError] = useState<string | null>(null);
  const orphan = initial.id.startsWith('orphan:');
  const save = () => {
    if (!name.trim()) return setError('Nama wajib diisi.');
    const ok = isNew ? !!actions.addCategory({ name, icon, color }) : actions.updateCategory(initial.id, { name, icon, color }, orphan ? initial.name : undefined);
    if (!ok) return setError('Nama kategori sudah dipakai.');
    onClose();
  };
  return (
    <Modal title={isNew ? 'Kategori baru' : `Ubah ${initial.name}`} onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary" onClick={save}>Simpan</button></>}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="name-row">
          <CatTile cat={{ icon, color }} size={56} />
          <label className="field grow"><span>Nama</span><input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} placeholder="mis. Hobi" /></label>
        </div>
        <fieldset className="field">
          <legend>Ikon <span className="muted small">· {HABIT_GLYPHS[icon]?.label ?? 'Kategori'}</span></legend>
          <div className="icon-grid" style={{ ['--pick' as string]: color }}>
            {['tag', ...HABIT_GLYPH_KEYS].map((i) => (
              <button type="button" key={i} className={`icon-pick${i === icon ? ' on' : ''}`} onClick={() => setIcon(i)} aria-pressed={i === icon} aria-label={`Ikon ${HABIT_GLYPHS[i]?.label ?? 'Kategori'}`}>
                <Glyph name={i} size={22} />
              </button>
            ))}
          </div>
        </fieldset>
        <fieldset className="field">
          <legend>Warna</legend>
          <div className="swatches">
            {CAT_COLORS.map((c) => <button type="button" key={c} className={`swatch${c === color ? ' on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-pressed={c === color} aria-label={`Warna ${COLOR_NAME[c] ?? c}`} />)}
          </div>
        </fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}
