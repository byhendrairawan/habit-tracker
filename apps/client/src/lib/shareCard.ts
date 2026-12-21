import { type CheckInIndex, type Habit, addDays, completionRate, dayScore, habitStreak, isAvoid } from '@habit/core';
import { MONTHS, shortDate } from './format';

export type RecapRange = 7 | 30;

export interface Recap {
  range: RecapRange;
  from: string;
  to: string;
  rate: number | null;
  doneTotal: number;
  activeDays: number;
  days: { date: string; r: number | null }[];
  top: { name: string; color: string; streak: number; unit: string }[];
}

export function buildRecap(habits: Habit[], idx: CheckInIndex, todayKey: string, range: RecapRange, name: string): Recap & { name: string } {
  const live = habits.filter((h) => !h.deleted && !h.archived);
  const from = addDays(todayKey, -(range - 1));
  const build = live.filter((h) => !isAvoid(h));
  const days: Recap['days'] = [];
  let doneTotal = 0;
  let activeDays = 0;
  for (let k = from; k <= todayKey; k = addDays(k, 1)) {
    const s = dayScore(live, idx, k);
    doneTotal += dayScore(build, idx, k).done;
    if (s.due && s.done / s.due >= 0.75 - 1e-9) activeDays++;
    days.push({ date: k, r: s.due ? s.done / s.due : null });
  }
  const top = live
    .map((h) => ({ h, s: habitStreak(h, idx, todayKey) }))
    .filter((x) => x.s.current > 0)
    .sort((a, b) => b.s.current - a.s.current)
    .slice(0, 3)
    .map(({ h, s }) => ({ name: h.name, color: h.color, streak: s.current, unit: s.unit === 'days' ? 'hari' : s.unit === 'weeks' ? 'minggu' : 'bulan' }));
  return { range, from, to: todayKey, rate: completionRate(live, idx, from, todayKey), doneTotal, activeDays, days, top, name };
}

const fontsReady = () => (document.fonts?.ready ?? Promise.resolve()).catch(() => undefined);

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Gambar kartu rekap 1080×1350 (rasio 4:5, pas untuk Instagram/WhatsApp). */
export async function drawRecap(recap: Recap & { name: string }): Promise<HTMLCanvasElement> {
  await fontsReady();
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const SANS = "'Inter Variable', Inter, system-ui, sans-serif";
  const SERIF = "'Instrument Serif', Georgia, serif";

  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, '#1d6646');
  g.addColorStop(0.55, '#123f2b');
  g.addColorStop(1, '#0a2418');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W * 0.9, -60, 10, W * 0.9, -60, 700);
  glow.addColorStop(0, 'rgba(220,170,95,0.35)');
  glow.addColorStop(1, 'rgba(220,170,95,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  const pad = 88;
  ctx.fillStyle = '#f0c987';
  ctx.font = `600 30px ${SANS}`;
  ctx.letterSpacing = '4px';
  ctx.fillText(recap.range === 7 ? 'REKAP 7 HARI' : 'REKAP 30 HARI', pad, 150);
  ctx.letterSpacing = '0px';
  ctx.fillStyle = 'rgba(243,247,242,0.75)';
  ctx.font = `500 32px ${SANS}`;
  const b = new Date(`${recap.to}T00:00:00`);
  ctx.fillText(`${shortDate(recap.from)} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`, pad, 200);

  ctx.fillStyle = '#f3f7f2';
  ctx.font = `400 92px ${SERIF}`;
  ctx.fillText(recap.name ? `Konsistensi ${recap.name}` : 'Konsistensiku', pad, 320, W - pad * 2);

  // Persentase besar
  const pctText = recap.rate == null ? '–' : `${Math.round(recap.rate * 100)}%`;
  ctx.font = `700 230px ${SANS}`;
  ctx.fillStyle = '#ffffff';
  ctx.fillText(pctText, pad - 8, 560);
  ctx.font = `500 34px ${SANS}`;
  ctx.fillStyle = 'rgba(243,247,242,0.8)';
  ctx.fillText('kebiasaan terselesaikan', pad, 615);

  // Stat
  const stats: [string, string][] = [[String(recap.doneTotal), 'centang'], [String(recap.activeDays), `hari aktif dari ${recap.range}`]];
  stats.forEach(([v, l], i) => {
    const x = pad + i * 430;
    rr(ctx, x, 670, 400, 150, 28);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = `700 64px ${SANS}`;
    ctx.fillText(v, x + 32, 752);
    ctx.fillStyle = 'rgba(243,247,242,0.75)';
    ctx.font = `500 28px ${SANS}`;
    ctx.fillText(l, x + 32, 795);
  });

  // Baris hari
  const n = recap.days.length;
  const gap = n > 10 ? 8 : 16;
  const cell = Math.min(110, (W - pad * 2 - gap * (n - 1)) / n);
  recap.days.forEach((d, i) => {
    const x = pad + i * (cell + gap);
    const y = 870;
    const h = n > 10 ? 90 : 110;
    rr(ctx, x, y, cell, h, Math.min(16, cell / 3));
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    if (d.r != null && d.r > 0) {
      const fh = h * d.r;
      rr(ctx, x, y + h - fh, cell, fh, Math.min(16, cell / 3));
      ctx.fillStyle = d.r >= 1 ? '#7fd8a8' : '#f0c987';
      ctx.fill();
    }
  });

  // Streak teratas
  let y = 1060;
  ctx.fillStyle = '#f0c987';
  ctx.font = `600 26px ${SANS}`;
  ctx.letterSpacing = '3px';
  if (recap.top.length) ctx.fillText('STREAK TERATAS', pad, y);
  ctx.letterSpacing = '0px';
  recap.top.forEach((t) => {
    y += 58;
    ctx.fillStyle = t.color;
    ctx.beginPath();
    ctx.arc(pad + 12, y - 11, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f3f7f2';
    ctx.font = `600 36px ${SANS}`;
    ctx.fillText(t.name, pad + 44, y, 620);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(`${t.streak} ${t.unit}`, W - pad, y);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = 'rgba(243,247,242,0.55)';
  ctx.font = `500 26px ${SANS}`;
  ctx.fillText('Habit Tracker', pad, H - 70);
  return c;
}

export const canvasBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Gagal membuat gambar'))), 'image/png'));
