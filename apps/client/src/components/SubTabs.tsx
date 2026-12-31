import { type ReactNode, useEffect, useId, useRef, useState } from 'react';

export interface SubTab<T extends string> {
  id: T; label: string; dot?: boolean;
  /** Ikon dan keterangan singkat; keterangan tampil di menu samping layar lebar (Pengaturan) dan tidak ikut nama tombol. */
  icon?: ReactNode; desc?: string;
}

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

export function SubTabs<T extends string>({ label, tabs, value, onPick, className }: { label: string; tabs: readonly SubTab<T>[]; value: T; onPick: (id: T) => void; className?: string }) {
  const ref = useRef<HTMLElement>(null);
  const uid = useId();
  // Di layar sempit tab yang terpilih bisa berada di luar tepi. (Kurung kurawal wajib: Chrome baru mengembalikan Promise dari scrollIntoView.)
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [value]);
  return (
    <nav className={`p-tabs${className ? ` ${className}` : ''}`} aria-label={label} ref={ref}>
      {tabs.map((x) => (
        <button
          key={x.id} className={value === x.id ? 'on' : ''} aria-current={value === x.id ? 'true' : undefined}
          aria-describedby={x.desc ? `${uid}-${x.id}` : undefined}
          onClick={() => onPick(x.id)}
        >
          {x.icon && <span className="pt-ico" aria-hidden="true">{x.icon}</span>}
          {x.icon || x.desc ? (
            <span className="pt-txt">
              <span className="pt-label">{x.label}{x.dot && <i className="tab-dot" role="img" aria-label="ada yang baru" />}</span>
              {x.desc && <small className="pt-desc" id={`${uid}-${x.id}`} aria-hidden="true">{x.desc}</small>}
            </span>
          ) : (
            <>{x.label}{x.dot && <i className="tab-dot" role="img" aria-label="ada yang baru" />}</>
          )}
        </button>
      ))}
    </nav>
  );
}
