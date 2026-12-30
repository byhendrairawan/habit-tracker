import type { ReactNode } from 'react';
import { useShell } from '../lib/shell';
import { Glyph } from './Glyph';
import { Icon } from './Icon';

/** Kepala tiap layar: judul, panah, lalu cari dan tambah (layar lebar) atau lonceng dan setelan (HP). */
export function Head({ title, nav, children, plain }: { title: ReactNode; nav?: ReactNode; children?: ReactNode; /** Tanpa tombol setelan (dipakai di Pengaturan). */ plain?: boolean }) {
  const { openAdd, openSearch, openAlerts, alerts, go } = useShell();
  return (
    <header className="screen-head">
      <h1 className="title">{title}</h1>
      {nav && <div className="head-nav">{nav}</div>}
      <div className="head-actions tight">
        <button className="head-search" onClick={openSearch}><Icon name="search" size={18} /> <span>Cari</span> <kbd>/</kbd></button>
        {children}
        <button className="icon-btn head-phone" onClick={openAlerts} aria-label={alerts ? `Perlu perhatian, ${alerts} hal` : 'Perlu perhatian'}>
          <Glyph name="bell" size={22} />{alerts > 0 && <span className="badge num" aria-hidden="true">{alerts}</span>}
        </button>
        {!plain && <button className="icon-btn head-phone" onClick={() => go('settings')} aria-label="Pengaturan"><Glyph name="settings" size={22} /></button>}
        <button className="btn primary head-add" onClick={openAdd}><Icon name="plus" size={18} strokeWidth={2.2} /> <span>Tambah</span></button>
      </div>
    </header>
  );
}

/** "Rabu, 30 Desember" dengan tanggalnya bergaya miring. */
export function DateTitle({ text }: { text: string }) {
  const i = text.indexOf(', ');
  return i < 0 ? <>{text}</> : <>{text.slice(0, i + 2)}<em>{text.slice(i + 2)}</em></>;
}
