import { useEffect, useRef, useState } from 'react';

export interface SubTab<T extends string> { id: T; label: string; dot?: boolean }

/**
 * Tab di dalam satu layar, tersimpan di alamat (#progres/grafik) sehingga bisa dibuka langsung dan tidak hilang saat dimuat ulang.
 * Tab pertama adalah bawaan dan tidak ditulis di alamat.
 */
export function useSubTab<T extends string>(base: string, ids: readonly T[]) {
  const read = (): T => {
    const [route, sub] = location.hash.replace(/^#\/?/, '').split('/');
    return route === base && ids.includes(sub as T) ? (sub as T) : ids[0]!;
  };
  const [tab, set] = useState<T>(read);
  useEffect(() => {
    const on = () => {
      if (location.hash.replace(/^#\/?/, '').split('/')[0] === base) set(read());
    };
    window.addEventListener('popstate', on);
    window.addEventListener('hashchange', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('hashchange', on);
    };
  }, [base]); // eslint-disable-line react-hooks/exhaustive-deps
  const pick = (id: T) => {
    set(id);
    try {
      history.replaceState(null, '', `#${base}${id === ids[0] ? '' : `/${id}`}`);
    } catch {
      /* frame tersandbox: tab tetap berpindah tanpa alamat */
    }
    window.scrollTo({ top: 0 });
  };
  return [tab, pick] as const;
}

export function SubTabs<T extends string>({ label, tabs, value, onPick }: { label: string; tabs: readonly SubTab<T>[]; value: T; onPick: (id: T) => void }) {
  const ref = useRef<HTMLElement>(null);
  // Di layar sempit tab yang terpilih bisa berada di luar tepi. (Kurung kurawal wajib: Chrome baru mengembalikan Promise dari scrollIntoView.)
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [value]);
  return (
    <nav className="p-tabs" aria-label={label} ref={ref}>
      {tabs.map((x) => (
        <button
          key={x.id} className={value === x.id ? 'on' : ''} aria-current={value === x.id ? 'true' : undefined}
          onClick={() => onPick(x.id)}
        >
          {x.label}{x.dot && <i className="tab-dot" role="img" aria-label="ada yang baru" />}
        </button>
      ))}
    </nav>
  );
}
