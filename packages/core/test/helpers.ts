import type { CheckIn, Frequency, Habit } from '../src';

let n = 0;
export function habit(p: Partial<Habit> & { frequency?: Frequency } = {}): Habit {
  n++;
  return {
    id: p.id ?? `h${n}`,
    name: p.name ?? `Habit ${n}`,
    icon: '✅',
    color: '#2f855a',
    frequency: { kind: 'daily' },
    target: 1,
    unit: 'kali',
    timeOfDay: 'anytime',
    reminder: null,
    archived: false,
    sortOrder: n,
    startDate: '2026-01-01',
    createdAt: n,
    updatedAt: 1,
    deleted: false,
    ...p,
  };
}

export function ci(habitId: string, date: string, value = 1, p: Partial<CheckIn> = {}): CheckIn {
  return { id: `${habitId}:${date}`, habitId, date, value, updatedAt: 1, deleted: false, ...p };
}
