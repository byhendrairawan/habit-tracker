import { type CheckInIndex, type Habit, addDays, dayScore, habitStreak, isAvoid, rateToDate, streakDays } from '@habit/core';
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
    .sort((a, b) => streakDays(b.s) - streakDays(a.s))
    .slice(0, 3)
    .map(({ h, s }) => ({ name: h.name, color: h.color, streak: s.current, unit: s.unit === 'days' ? 'hari' : s.unit === 'weeks' ? 'minggu' : 'bulan' }));
  return { range, from, to: todayKey, rate: rateToDate(live, idx, from, todayKey), doneTotal, activeDays, days, top, name };
}

/** Kanvas tidak memicu unduhan huruf, jadi bobot yang dipakai diminta lebih dulu. */
const fontsReady = () =>
  Promise.all([400, 500, 600].map((w) => document.fonts?.load?.(`${w} 32px 'Plus Jakarta Sans Variable'`))).catch(() => undefined);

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
/** Potong teks dengan elipsis agar muat; `maxWidth` milik canvas justru memipihkan hurufnya. */
function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  if (ctx.measureText(text).width <= max) return text;
  const c = [...text];
  while (c.length && ctx.measureText(`${c.join('')}…`).width > max) c.pop();
  return `${c.join('').trimEnd()}…`;
}

export async function drawRecap(recap: Recap & { name: string }): Promise<HTMLCanvasElement> {
  await fontsReady();
  const W = 1080;
  const H = 1350;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  const SANS = "'Plus Jakarta Sans Variable', 'Plus Jakarta Sans', system-ui, sans-serif";
  const INK = '#f3f5f3';
  const INK_2 = 'rgba(243,245,243,0.72)';
  const LINE = 'rgba(255,255,255,0.12)';

  ctx.fillStyle = '#17382a';
  ctx.fillRect(0, 0, W, H);

  const pad = 88;
  const b = new Date(`${recap.to}T00:00:00`);
  ctx.fillStyle = INK;
  ctx.font = `600 56px ${SANS}`;
  ctx.fillText(fit(ctx, recap.name ? `${recap.range} hari ${recap.name}` : `${recap.range} hari terakhir`, W - pad * 2), pad, 160);
  ctx.fillStyle = INK_2;
  ctx.font = `400 32px ${SANS}`;
  ctx.fillText(`${shortDate(recap.from)} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`, pad, 212);

  // Persentase besar
  const pctText = recap.rate == null ? '–' : `${Math.round(recap.rate * 100)}%`;
  ctx.font = `600 230px ${SANS}`;
  ctx.fillStyle = INK;
  ctx.fillText(pctText, pad - 12, 500);
  ctx.font = `400 34px ${SANS}`;
  ctx.fillStyle = INK_2;
  ctx.fillText('jadwal kebiasaan terpenuhi', pad, 558);

  // Angka pendamping
  ctx.fillStyle = LINE;
  ctx.fillRect(pad, 620, W - pad * 2, 2);
  const stats: [string, string][] = [[String(recap.doneTotal), 'centang'], [String(recap.activeDays), `hari aktif dari ${recap.range}`]];
  stats.forEach(([v, l], i) => {
    const x = pad + i * 300;
    ctx.fillStyle = INK;
    ctx.font = `600 64px ${SANS}`;
    ctx.fillText(v, x, 716);
    ctx.fillStyle = INK_2;
    ctx.font = `400 28px ${SANS}`;
    ctx.fillText(l, x, 762);
  });

  // Baris hari
  const n = recap.days.length;
  const gap = n > 10 ? 8 : 16;
  const cell = Math.min(110, (W - pad * 2 - gap * (n - 1)) / n);
  recap.days.forEach((d, i) => {
    const x = pad + i * (cell + gap);
    const y = 840;
    const h = n > 10 ? 90 : 110;
    rr(ctx, x, y, cell, h, Math.min(16, cell / 3));
    ctx.fillStyle = LINE;
    ctx.fill();
    if (d.r != null && d.r > 0) {
      const fh = h * d.r;
      rr(ctx, x, y + h - fh, cell, fh, Math.min(16, cell / 3));
      ctx.fillStyle = d.r >= 1 ? '#8fd0aa' : '#4f8f6c';
      ctx.fill();
    }
  });

  // Streak teratas
  let y = 1050;
  ctx.fillStyle = INK_2;
  ctx.font = `400 28px ${SANS}`;
  if (recap.top.length) ctx.fillText('Streak terpanjang', pad, y);
  recap.top.forEach((t) => {
    y += 58;
    ctx.fillStyle = t.color;
    ctx.fillStyle = `color-mix(in srgb, ${t.color} 55%, white)`; // warna gelap tetap terlihat di latar hijau tua
    ctx.beginPath();
    ctx.arc(pad + 12, y - 11, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = `500 36px ${SANS}`;
    ctx.fillText(fit(ctx, t.name, 620), pad + 44, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = INK;
    ctx.fillText(`${t.streak} ${t.unit}`, W - pad, y);
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = INK_2;
  ctx.font = `400 26px ${SANS}`;
  ctx.fillText('Habitku', pad, H - 70);
  return c;
}

export const canvasBlob = (c: HTMLCanvasElement) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Gagal membuat gambar'))), 'image/png'));
