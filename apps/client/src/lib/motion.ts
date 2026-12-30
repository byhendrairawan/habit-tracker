import { useLayoutEffect, useRef } from 'react';

export const EASE = 'cubic-bezier(.22,.8,.2,1)';

export const still = () => typeof matchMedia !== 'function' || !!matchMedia('(prefers-reduced-motion: reduce)')?.matches;

/** Animasi sekali jalan; tidak melakukan apa-apa bila pengguna memilih mengurangi gerak atau peramban tidak mendukung. */
export function play(el: Element | null | undefined, frames: Keyframe[], ms: number, more: KeyframeAnimationOptions = {}): Animation | null {
  if (!el || typeof el.animate !== 'function' || still()) return null;
  return el.animate(frames, { duration: ms, easing: EASE, ...more });
}

/** Cincin tergambar dari nol. */
export function drawRings(root: ParentNode | null | undefined) {
  root?.querySelectorAll<SVGCircleElement>('.rg .a').forEach((x) => {
    const to = x.style.strokeDasharray;
    if (to) play(x, [{ strokeDasharray: '0 100' }, { strokeDasharray: to }], 620, { delay: 90, fill: 'backwards' });
  });
}

/** Isi layar naik berurutan saat layarnya baru dibuka. Dialog di dalam layar tidak ikut. */
export function useRise() {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const screen = ref.current?.parentElement?.querySelector('.screen');
    if (!screen) return;
    const parts = (el: Element): Element[] => [...el.children].flatMap((x) => (x.matches('.cols, .col, .panels') ? parts(x) : x.matches('[role=dialog], .modal-backdrop') ? [] : [x]));
    parts(screen).forEach((x, i) => play(x, [{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], 380, { delay: Math.min(i, 9) * 38, fill: 'backwards' }));
    drawRings(screen);
  }, []);
  return ref;
}

/** Isi masuk dari arah perpindahan (hari atau bulan berikutnya datang dari kanan). */
export function useSlide<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const was = useRef(key);
  useLayoutEffect(() => {
    if (was.current === key) return;
    const dx = key > was.current ? 36 : -36;
    was.current = key;
    play(ref.current, [{ opacity: 0, transform: `translateX(${dx}px)` }, { opacity: 1, transform: 'none' }], 300);
  }, [key]);
  return ref;
}

/** Kartu berpindah halus ke tempat barunya saat saringan berganti (FLIP). Anaknya ditandai data-id. */
export function useFlip<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  const rects = useRef(new Map<string, DOMRect>());
  const was = useRef(key);
  useLayoutEffect(() => {
    const items = [...(ref.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])];
    const next = new Map(items.map((e) => [e.dataset.id!, e.getBoundingClientRect()]));
    if (was.current !== key) {
      was.current = key;
      for (const e of items) {
        const a = rects.current.get(e.dataset.id!);
        const b = next.get(e.dataset.id!)!;
        if (!a) play(e, [{ opacity: 0, transform: 'scale(.96)' }, { opacity: 1, transform: 'none' }], 280);
        else if (a.left !== b.left || a.top !== b.top) play(e, [{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], 380);
      }
    }
    rects.current = next;
  });
  return ref;
}

/** Geser daftar ke samping dengan jari untuk pindah hari; gulir ke atas-bawah tetap milik peramban. */
export function useSwipe<T extends HTMLElement>(ref: React.RefObject<T | null>, onSwipe: (dir: -1 | 1) => void) {
  const cb = useRef(onSwipe);
  cb.current = onSwipe;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let x0 = 0, y0 = 0, on = false, moved = false, d = 0;
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || (e.target as Element).closest('input, textarea, .menu, [data-noswipe]')) return;
      on = true; moved = false; d = 0; x0 = e.clientX; y0 = e.clientY;
    };
    const move = (e: PointerEvent) => {
      if (!on) return;
      d = e.clientX - x0;
      if (!moved && Math.abs(e.clientY - y0) > 12 && Math.abs(e.clientY - y0) > Math.abs(d)) { on = false; return; }
      if (!moved && Math.abs(d) > 12 && Math.abs(d) > Math.abs(e.clientY - y0) * 1.5) { moved = true; el.setPointerCapture?.(e.pointerId); }
      if (moved) el.style.transform = `translateX(${d}px)`;
    };
    const up = (e: PointerEvent) => {
      if (!on) return;
      on = false;
      if (!moved) return;
      el.style.transform = '';
      if (e.type === 'pointerup' && Math.abs(d) > 64) cb.current(d < 0 ? 1 : -1);
      else play(el, [{ transform: `translateX(${d}px)` }, { transform: 'none' }], 260);
      setTimeout(() => { moved = false; }, 0);
    };
    // Geseran tidak boleh ikut terhitung sebagai ketukan pada kartu di bawah jari.
    const click = (e: MouseEvent) => { if (moved) { e.preventDefault(); e.stopPropagation(); } };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
    };
  }, [ref]);
}
