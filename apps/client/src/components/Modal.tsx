import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { drawRings, play } from '../lib/motion';
import { Icon } from './Icon';

/** Dialog yang sedang terbuka, paling atas di akhir: hanya dialog teratas yang menanggapi Esc/Tab. */
const stack: { close: () => void }[] = [];

/** Tutup lapisan teratas (menu atau dialog) untuk tombol Kembali Android. false = tidak ada yang terbuka. */
export function closeTopLayer(): boolean {
  if (document.querySelector('[role="menu"]')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    return true;
  }
  const top = stack[stack.length - 1];
  top?.close();
  return !!top;
}

/** Fokus awal, kunci Tab di dalam dialog, Esc untuk tutup, lalu kembalikan fokus saat ditutup. */
export function useFocusTrap(ref: RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const token = { close: () => close.current() };
    stack.push(token);
    const prev = document.activeElement as HTMLElement | null;
    // `data-first`: dialog untuk melihat-lihat tidak langsung membuka papan ketik di HP.
    const first = ref.current?.querySelector<HTMLElement>('[data-first]') ?? ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not(.modal-x)');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (stack[stack.length - 1] !== token) return;
      // Isian kecil di dalam dialog (mis. kategori baru) menutup dirinya sendiri; dialognya tetap terbuka.
      if (e.key === 'Escape' && !(e.target as HTMLElement).closest?.('[data-esc]')) {
        e.stopPropagation();
        close.current();
      }
      if (e.key === 'Tab' && ref.current) {
        const els = [...ref.current.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled'));
        if (!els.length) return;
        const a = els[0]!;
        const z = els[els.length - 1]!;
        if (e.shiftKey && document.activeElement === a) {
          e.preventDefault();
          z.focus();
        } else if (!e.shiftKey && document.activeElement === z) {
          e.preventDefault();
          a.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      stack.splice(stack.indexOf(token), 1);
      document.removeEventListener('keydown', onKey, true);
      prev?.focus?.();
    };
  }, [ref]);
}

export function Modal({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(ref, onClose);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal${wide ? ' modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn modal-x" onClick={onClose} aria-label="Tutup">
            <Icon name="close" />
          </button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

const PHONE = '(max-width: 759px)';

/**
 * Halaman penuh di HP yang tumbuh dari kartu yang diketuk, laci di kanan pada layar lebar.
 * Menutupnya memutar gerakan yang sama ke belakang.
 */
export function Page({ title, from, onClose, children, plain }: { title: string; /** Judulnya sudah ada di isi halaman. */ plain?: boolean; /** Kartu asal; tanpa ini halaman naik dari bawah. */ from?: DOMRect | null; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const phone = () => !!window.matchMedia?.(PHONE).matches;
  const start = () => (from ? `inset(${Math.max(0, from.top)}px ${Math.max(0, innerWidth - from.right)}px ${Math.max(0, innerHeight - from.bottom)}px ${Math.max(0, from.left)}px round 18px)` : 'inset(100% 0px 0px 0px round 28px)');
  const full = 'inset(0px 0px 0px 0px round 0px)';
  const shut = () => {
    if (closing.current) return;
    const a = phone() ? play(ref.current, [{ clipPath: full }, { clipPath: start() }], 260, { fill: 'forwards' }) : play(ref.current, [{ transform: 'none' }, { transform: 'translateX(105%)' }], 220, { fill: 'forwards' });
    play(back.current, [{ backgroundColor: getComputedStyle(back.current!).backgroundColor }, { backgroundColor: 'transparent' }], 220, { fill: 'forwards' });
    if (!a) return onClose();
    closing.current = true;
    a.onfinish = onClose;
  };
  useFocusTrap(ref, shut);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (phone()) {
      play(el, [{ clipPath: start() }, { clipPath: full }], 400);
      const ring = el.querySelector('.d-hero .rg');
      if (ring && from) {
        const r = ring.getBoundingClientRect();
        play(ring, [{ transform: `translate(${from.left + 34 - r.left - r.width / 2}px, ${from.top + from.height / 2 - r.top - r.height / 2}px) scale(${46 / r.width})` }, { transform: 'none' }], 420);
      }
      el.querySelectorAll('.page-body > *, .page-body > .detail > :not(.d-hero)').forEach((x, i) => { if (!x.classList.contains('detail')) play(x, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], 320, { delay: 100 + Math.min(i, 7) * 35, fill: 'backwards' }); });
    } else {
      play(el, [{ transform: 'translateX(105%)' }, { transform: 'none' }], 340);
      drawRings(el);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="modal-backdrop page-backdrop" ref={back} onMouseDown={(e) => e.target === e.currentTarget && shut()}>
      <div className="modal page" role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="page-head">
          <button className="icon-btn modal-x" onClick={shut} aria-label="Tutup"><Icon name="left" size={24} className="x-back" /><Icon name="close" className="x-close" /></button>
          <h2 className={plain ? 'sr' : undefined}>{title}</h2>
        </header>
        <div className="page-body">{children}</div>
      </div>
    </div>
  );
}
