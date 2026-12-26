import { addDays } from './dates';
import type { DateKey, Metric, Point } from './types';

export const pointId = (metricId: string, date: DateKey) => `${metricId}:${date}`;

export const liveMetrics = (all: Record<string, Metric>): Metric[] =>
  Object.values(all).filter((m) => !m.deleted).sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

/** Catatan per angka, urut tanggal. */
export function pointsByMetric(all: Record<string, Point>): Map<string, Point[]> {
  const out = new Map<string, Point[]>();
  for (const id in all) {
    const p = all[id]!;
    if (p.deleted) continue;
    const list = out.get(p.metricId);
    if (list) list.push(p);
    else out.set(p.metricId, [p]);
  }
  for (const list of out.values()) list.sort((a, b) => (a.date < b.date ? -1 : 1));
  return out;
}

export interface MetricStats {
  last: Point;
  /** Selisih dengan catatan terakhir pada atau sebelum awal rentang; bila belum ada, dengan catatan pertama di rentang itu. */
  change: { by: number; since: DateKey } | null;
  min: number;
  max: number;
  average: number;
  /** Sisa menuju angka tujuan (positif = perlu naik). */
  toGoal: number | null;
}

const tidy = (n: number) => Math.round(n * 1000) / 1000;

export function metricStats(m: Metric, list: Point[], todayKey: DateKey, days: number): MetricStats | null {
  const known = list.filter((p) => p.date <= todayKey);
  const last = known.at(-1);
  if (!last) return null;
  const from = addDays(todayKey, -days);
  const inside = known.filter((p) => p.date >= from);
  const base = known.filter((p) => p.date <= from).at(-1) ?? inside[0];
  const vals = (inside.length ? inside : [last]).map((p) => p.value);
  return {
    last,
    change: base && base !== last ? { by: tidy(last.value - base.value), since: base.date } : null,
    min: Math.min(...vals), max: Math.max(...vals), average: tidy(vals.reduce((a, b) => a + b, 0) / vals.length),
    toGoal: m.goal === undefined ? null : tidy(m.goal - last.value),
  };
}
