import { type ComponentType, useEffect, useRef, useState } from 'react';
import { toast } from './toast';

/**
 * Bagian yang jarang dibuka (dialog, rekap, rutinitas) dimuat terpisah supaya layar pertama lebih cepat tampil.
 * Setelah aplikasi menganggur semuanya diambil di belakang layar, jadi saat dibuka sudah siap dan tetap jalan tanpa internet.
 * Berbeda dari React.lazy, bagian yang sudah termuat langsung digambar tanpa jeda.
 */
const loaders: (() => Promise<unknown>)[] = [];

export function lazyPart<P extends object>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let Ready: ComponentType<P> | null = null;
  let pending: Promise<void> | null = null;
  const get = () => (pending ??= load().then((c) => { Ready = c; }, (e: unknown) => { pending = null; throw e; }));
  loaders.push(get);
  return function Part(props: P) {
    const [, show] = useState(0);
    const close = useRef<object>(props);
    close.current = props;
    useEffect(() => {
      if (Ready) return;
      let live = true;
      get().then(() => live && show(1), () => {
        toast({ title: 'Bagian ini belum bisa dimuat', body: 'Periksa koneksi, lalu coba lagi.', icon: 'alert', tone: 'red' });
        // Dialog yang tidak pernah tampil harus ikut ditutup, kalau tidak tombolnya tidak bisa dicoba lagi.
        if (live) (close.current as { onClose?: () => void }).onClose?.();
      });
      return () => { live = false; };
    }, []);
    return Ready ? <Ready {...props} /> : null;
  };
}

/** Ikutkan modul lain (mis. layar) dalam pengambilan di belakang layar. */
export const alsoPreload = (...more: (() => Promise<unknown>)[]) => void loaders.push(...more);

/** Layar yang baru termuat bisa mendaftarkan bagiannya sendiri, jadi diulang sampai tidak ada yang tersisa. */
export async function preloadParts() {
  for (let i = 0; i < loaders.length;) {
    const batch = loaders.slice(i);
    i = loaders.length;
    await Promise.allSettled(batch.map((f) => f()));
  }
}

/** Ambil semua bagian setelah layar pertama selesai digambar. */
export function preloadWhenIdle() {
  const w = window as Window & { requestIdleCallback?: (fn: () => void, o?: { timeout: number }) => number };
  const t = setTimeout(() => (w.requestIdleCallback ? w.requestIdleCallback(() => void preloadParts(), { timeout: 4000 }) : void preloadParts()), 1200);
  return () => clearTimeout(t);
}
