import { today } from '@habit/core';
import { useMemo, useState } from 'react';
import { habitScheduleLabel, progressLabel, whereLabel } from '../lib/format';
import { PACKS, type Pack } from '../lib/packs';
import { type HabitInput, actions, getState, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';

const key = (s: string) => s.trim().toLowerCase();

/** Jadwal dan jumlahnya dalam satu baris: "Setiap hari, 5 menit". */
const summary = (h: HabitInput) => {
  const x = { ...h, id: '', archived: false, sortOrder: 0, createdAt: 0, updatedAt: 0, deleted: false };
  return [habitScheduleLabel(x), h.target > 1 || h.unit !== 'kali' ? progressLabel(x, 0).split('/')[1] : '', whereLabel(h)].filter(Boolean).join(' · ');
};

/** Kumpulan kebiasaan siap pakai: pilih paket, lepas centang yang tidak cocok, lalu tambahkan sekaligus. */
export function PackDialog({ onClose, onAdded }: { onClose: () => void; onAdded?: () => void }) {
  const [pack, setPack] = useState<Pack | null>(null);
  const habits = useStore((s) => s.habits);
  const tracked = useMemo(() => new Set(Object.values(habits).filter((h) => !h.deleted).map((h) => key(h.name))), [habits]);
  const [off, setOff] = useState<Set<string>>(new Set());
  const picked = pack?.habits.filter((h) => !tracked.has(key(h.name)) && !off.has(h.name)) ?? [];
  const open = (p: Pack | null) => { setPack(p); setOff(new Set()); };
  const toggle = (name: string) => setOff((cur) => {
    const n = new Set(cur);
    if (!n.delete(name)) n.add(name);
    return n;
  });
  const add = () => {
    if (!pack || !picked.length) return;
    const cat = getState().categories[pack.category];
    const ids = picked.map((h) => actions.addHabit({ ...h, startDate: today(), ...(cat && !cat.deleted && { category: cat.name }) }).id);
    toast({ title: `${ids.length} kebiasaan ditambahkan`, body: pack.name, icon: 'check', action: { label: 'Urungkan', run: () => ids.forEach((id) => actions.deleteHabit(id)) } });
    onClose();
    onAdded?.();
  };
  return (
    <Modal title={pack?.name ?? 'Paket kebiasaan'} onClose={onClose}
      footer={pack && <><button className="btn ghost" onClick={() => open(null)}><Icon name="left" size={16} /> Paket lain</button><span className="spacer" /><button className="btn primary" onClick={add} disabled={!picked.length}>{picked.length ? `Tambah ${picked.length} kebiasaan` : 'Pilih kebiasaan'}</button></>}>
      {!pack ? (
        <>
          <p className="muted small">Kebiasaan yang saling menyambung. Semuanya bisa diubah setelah ditambahkan.</p>
          <ul className="pack-list">
            {PACKS.map((p) => (
              <li key={p.id}>
                <button onClick={() => open(p)}>
                  <HabitTile icon={p.icon} color={p.color} />
                  <span className="grow"><strong>{p.name}</strong><span className="muted small">{p.about}</span></span>
                  <Icon name="right" size={18} />
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="muted small">{pack.about} Mulailah dari satu atau dua bila terasa banyak.</p>
          <ul className="pack-list">
            {pack.habits.map((h) => {
              const known = tracked.has(key(h.name));
              const on = !known && !off.has(h.name);
              return (
                <li key={h.name}>
                  <button role="checkbox" aria-checked={on} disabled={known} onClick={() => toggle(h.name)}>
                    <HabitTile icon={h.icon} color={h.color} size="sm" />
                    <span className="grow"><strong>{h.name}</strong><span className="muted small">{known ? 'Sudah dilacak' : summary(h)}</span></span>
                    <span className={`pack-check${on ? ' on' : ''}`} aria-hidden="true"><Icon name="check" size={16} strokeWidth={2.4} /></span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Modal>
  );
}
