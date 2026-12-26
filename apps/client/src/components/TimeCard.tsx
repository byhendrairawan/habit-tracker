import { type Habit, type TimeSuggestion, suggestTime } from '@habit/core';
import { useData, useToday } from '../lib/hooks';
import { actions } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';

const dot = (hhmm: string) => hhmm.replace(':', '.');

function accept(h: Habit, s: TimeSuggestion, t: string) {
  actions.updateHabit(h.id, { reminder: s.to, reminders: [s.to], timeAskedAt: t });
  toast({ title: `Pengingat ${h.name} pindah ke ${dot(s.to)}`, icon: 'bell', action: { label: 'Urungkan', run: () => actions.updateHabit(h.id, { reminder: h.reminder, reminders: h.reminders }) } });
}

/** Saran jam pengingat di rincian kebiasaan. */
export function TimeCard({ habit: h }: { habit: Habit }) {
  const { idx } = useData();
  const t = useToday();
  const s = suggestTime(h, idx, t);
  if (!s) return null;
  return (
    <div className="level" role="group" aria-label={`Saran jam pengingat ${h.name}`}>
      <strong>Pindahkan pengingat ke {dot(s.to)}?</strong>
      <p className="muted small">Sekarang {dot(s.from)}, tetapi {s.near} dari {s.days} hari terakhir dicentang sekitar jam {dot(s.to)}.</p>
      <div className="btn-row">
        <button className="btn small" onClick={() => accept(h, s, t)}>Pindahkan</button>
        <button className="btn ghost small" onClick={() => actions.updateHabit(h.id, { timeAskedAt: t })}>Biarkan</button>
      </div>
    </div>
  );
}

/** Satu saran yang sama di Hari Ini, sebaris. */
export function TimeStrip({ habit: h, s, today: t }: { habit: Habit; s: TimeSuggestion; today: string }) {
  return (
    <div className="strip">
      <Icon name="bell" size={18} />
      <span className="grow"><strong>{h.name}</strong> biasanya dicentang sekitar {dot(s.to)}, pengingatnya {dot(s.from)}</span>
      <button className="btn small" onClick={() => accept(h, s, t)}>Pindahkan</button>
      <button className="icon-btn small" onClick={() => actions.updateHabit(h.id, { timeAskedAt: t })} aria-label={`Biarkan pengingat ${h.name}`}><Icon name="close" size={16} /></button>
    </div>
  );
}
