import { type ReactNode, type RefObject, useEffect, useRef } from 'react';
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
