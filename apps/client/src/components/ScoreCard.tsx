import { type Rating, type ScoreItem, liveScores } from '@habit/core';
import { useMemo, useState } from 'react';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { type HabitPreset, HabitForm } from './HabitForm';
import { Icon } from './Icon';
import { Menu } from './Menu';
import { Modal } from './Modal';

const RATINGS: [Rating, string][] = [['good', 'Baik'], ['neutral', 'Netral'], ['bad', 'Buruk']];
const STARTERS = ['Bangun tidur', 'Membuka HP di kasur', 'Sarapan', 'Minum kopi', 'Makan siang', 'Menonton sebelum tidur'];

const lower = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

/**
 * Kartu skor: tulis kegiatan sehari-hari apa adanya, nilai satu per satu, lalu pilih mana yang mau dibangun atau dihindari.
 * Isinya terpisah dari kebiasaan yang dilacak.
 */
export function ScoreCard({ onClose }: { onClose: () => void }) {
  const scores = useStore((s) => s.scores);
  const habits = useStore((s) => s.habits);
  const list = useMemo(() => liveScores(scores), [scores]);
  const tracked = useMemo(() => new Set(Object.values(habits).filter((h) => !h.deleted).map((h) => h.name.trim().toLowerCase())), [habits]);
  const [text, setText] = useState('');
  const [preset, setPreset] = useState<HabitPreset | null>(null);
  const has = (t: string) => list.some((x) => x.text.toLowerCase() === t.trim().toLowerCase());
  const add = (t: string) => {
    if (!t.trim() || has(t)) return;
    actions.addScore(t, 'neutral');
    setText('');
  };
  const remove = (x: ScoreItem) => {
    actions.updateScore(x.id, { deleted: true });
    toast({ title: `${x.text} dihapus dari kartu skor`, icon: 'undo', action: { label: 'Urungkan', run: () => actions.updateScore(x.id, { deleted: false }) } });
  };
  const count = (r: Rating) => list.filter((x) => x.rating === r).length;
  const ideas = STARTERS.filter((s) => !has(s));
  return (
    <Modal title="Kartu skor" wide onClose={onClose} footer={<>{list.length > 0 && <span className="muted small">{count('good')} baik, {count('neutral')} netral, {count('bad')} buruk</span>}<span className="spacer" /><button className="btn primary" onClick={onClose}>Selesai</button></>}>
      <p className="muted small">Tulis kegiatanmu dari bangun sampai tidur, lalu nilai: apakah ini mendekatkanmu ke orang yang kamu inginkan? Belum perlu mengubah apa pun, cukup sadari dulu.</p>
      <form className="score-add" onSubmit={(e) => { e.preventDefault(); add(text); }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={60} placeholder="mis. membuka HP di kasur" aria-label="Kegiatan sehari-hari" enterKeyHint="done" />
        <button className="btn primary" disabled={!text.trim() || has(text)}>Tambah</button>
      </form>
      {has(text) && <p className="muted small">Sudah ada di daftar.</p>}
      {list.length < 4 && ideas.length > 0 && (
        <div className="chips-row" role="group" aria-label="Contoh kegiatan">
          {ideas.map((s) => <button type="button" key={s} className="chip" onClick={() => add(s)}>+ {s}</button>)}
        </div>
      )}
      {list.length > 0 && (
        <ul className="score-list">
          {list.map((x) => {
            const known = tracked.has(x.text.toLowerCase());
            return (
              <li key={x.id}>
                <span className="grow"><span className="score-text">{x.text}</span>{known && <span className="muted small">Sudah dilacak</span>}</span>
                <div className="segmented small" role="group" aria-label={`Nilai ${x.text}`}>
                  {RATINGS.map(([r, l]) => <button type="button" key={r} className={x.rating === r ? 'on' : ''} aria-pressed={x.rating === r} onClick={() => actions.updateScore(x.id, { rating: r })}>{l}</button>)}
                </div>
                <Menu label={`Pilihan untuk ${x.text}`} items={[
                  !known && x.rating !== 'bad' && { label: 'Lacak sebagai kebiasaan', icon: <Icon name="plus" size={16} />, run: () => setPreset({ name: x.text }) },
                  !known && x.rating === 'bad' && { label: 'Hindari kebiasaan ini', icon: <Icon name="shield" size={16} />, run: () => setPreset({ name: x.text, kind: 'avoid' }) },
                  { label: 'Jadikan pemicu kebiasaan baru', hint: `Setelah ${lower(x.text)}`, icon: <Icon name="play" size={16} />, run: () => setPreset({ cue: lower(x.text) }) },
                  { label: 'Hapus', icon: <Icon name="trash" size={16} />, danger: true, run: () => remove(x) },
                ]} />
              </li>
            );
          })}
        </ul>
      )}
      {preset && <HabitForm preset={preset} onClose={() => setPreset(null)} />}
    </Modal>
  );
}
