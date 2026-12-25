import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  run: () => void;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
}

/** Tombol ⋯ dengan menu tarik-turun kecil (klik di luar / Esc menutup, panah atas-bawah berpindah). */
export function Menu({ label, items, className, button }: { label: string; items: (MenuItem | false | null | undefined)[]; className?: string; /** Pengganti tombol ⋯. */ button?: { className: string; icon: ReactNode } }) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const shown = items.filter(Boolean) as MenuItem[];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  // Buka ke atas bila ruang di bawah tidak cukup (mis. dekat tab bar).
  useLayoutEffect(() => {
    if (!open || !list.current || !btn.current) return;
    const b = btn.current.getBoundingClientRect();
    const h = list.current.offsetHeight;
    setUp(b.bottom + h + 96 > window.innerHeight && b.top > h + 16);
    list.current.querySelector<HTMLElement>('button:not(:disabled)')?.focus();
  }, [open]);

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const els = [...(list.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? [])];
    const i = els.indexOf(document.activeElement as HTMLElement);
    els[(i + (e.key === 'ArrowDown' ? 1 : -1) + els.length) % els.length]?.focus();
  };

  return (
    <div className={`menu-wrap ${className ?? ''}`} ref={wrap}>
      <button ref={btn} className={button?.className ?? 'icon-btn small'} aria-label={label} title={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)}>
        {button?.icon ?? <Icon name="more" size={18} strokeWidth={3} />}
      </button>
      {open && (
        <ul ref={list} id={id} role="menu" aria-label={label} className={`menu${up ? ' up' : ''}`} onKeyDown={onListKey}>
          {shown.map((it) => (
            <li key={it.label} role="none">
              <button role="menuitem" className={it.danger ? 'danger-text' : ''} disabled={it.disabled} title={it.hint} onClick={() => { setOpen(false); it.run(); }}>
                {it.icon}<span>{it.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
