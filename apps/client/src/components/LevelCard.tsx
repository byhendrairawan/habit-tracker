import { type Habit, type LevelSuggestion, addDays, applyLevel, isDoneOn, periodOf, suggestLevel, weekStart } from '@habit/core';
import { indexOf } from '../lib/data';
import { fmtNum } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { actions, getState } from '../lib/store';
import { toast } from '../lib/toast';

const amount = (h: Habit, s: LevelSuggestion, n: number) => (s.field === 'times' ? `${n}×` : fmtNum(n));
const unitOf = (h: Habit, s: LevelSuggestion) => (s.field === 'times' ? 'per minggu' : `${h.unit} ${s.unit === 'weeks' ? 'per minggu' : 'per hari'}`);

function accept(h: Habit, s: LevelSuggestion, t: string) {
  // Yang sudah tercapai tidak menjadi "belum" lagi: target baru berlaku mulai besok, atau Senin untuk target mingguan.
  const weekly = !!periodOf(h);
  const later = weekly || isDoneOn(h, indexOf(getState().checkins), t);
  actions.updateHabit(h.id, { ...applyLevel(h, s), tunedAt: t }, later ? (weekly ? addDays(weekStart(t), 6) : t) : undefined);
  toast({
    title: `${h.name}: ${amount(h, s, s.to)} ${unitOf(h, s)}`, icon: 'target',
    body: `Berlaku mulai ${weekly ? 'Senin' : later ? 'besok' : 'hari ini'}. Hari yang sudah lewat tetap dinilai dengan target lama.`,
    action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { target: h.target, frequency: h.frequency, past: h.past, tunedAt: h.tunedAt }) },
  });
}

/** Saran naik atau turun target satu kebiasaan, dengan pilihan menunda empat minggu. */
export function LevelCard({ habit: h }: { habit: Habit }) {
  const { idx } = useData();
  const t = useToday();
  const s = suggestLevel(h, idx, t);
  if (!s) return null;
  const up = s.dir === 'up';
  const span = s.unit === 'weeks' ? 'minggu' : 'hari terjadwal';
  return (
    <div className="level" role="group" aria-label={`Saran target ${h.name}`}>
      <strong>{h.name}: {up ? 'siap naik sedikit' : 'ringankan dulu'}</strong>
      <p className="muted small">
        Tercapai {s.done} dari {s.due} {span} terakhir. {up ? 'Naikkan' : 'Turunkan'} dari {amount(h, s, s.from)} ke {amount(h, s, s.to)} {unitOf(h, s)}?
      </p>
      <div className="btn-row">
        <button className="btn small" onClick={() => accept(h, s, t)}>{up ? 'Naikkan' : 'Turunkan'} ke {amount(h, s, s.to)}</button>
        <button className="btn ghost small" onClick={() => actions.updateHabit(h.id, { tunedAt: t })}>Jangan sekarang</button>
      </div>
    </div>
  );
}
