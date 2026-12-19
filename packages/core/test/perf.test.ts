import { describe, expect, it } from 'vitest';
import { addDays, completionRate, habitStreak, indexCheckIns, insights, series } from '../src';
import { ci, habit } from './helpers';

describe('performa', () => {
  it('20 kebiasaan × 3 tahun riwayat dihitung < 300 ms', () => {
    const T = '2026-12-19';
    const start = addDays(T, -1095);
    const habits = Array.from({ length: 20 }, (_, i) =>
      habit({ id: `p${i}`, startDate: start, frequency: i % 3 === 0 ? { kind: 'perWeek', times: 3 } : i % 3 === 1 ? { kind: 'weekdays', days: [1, 3, 5] } : { kind: 'daily' } }),
    );
    const cs = habits.flatMap((h) => Array.from({ length: 1095 }, (_, d) => (d % 4 ? ci(h.id, addDays(start, d)) : null)).filter((x) => x !== null));
    const t0 = performance.now();
    const idx = indexCheckIns(cs);
    habits.forEach((h) => habitStreak(h, idx, T));
    completionRate(habits, idx, addDays(T, -89), T);
    series(habits, idx, addDays(T, -181), T);
    insights(habits, idx, T);
    const ms = performance.now() - t0;
    expect(cs.length).toBeGreaterThan(16000);
    expect(ms).toBeLessThan(300);
  });
});
