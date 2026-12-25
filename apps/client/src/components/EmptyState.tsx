import type { ReactNode } from 'react';
import { EmptyGarden } from './EmptyGarden';

/** Satu pola untuk layar yang belum punya isi: gambar kecil, satu kalimat, satu tombol. */
export function EmptyState({ text, action }: { text: string; action: ReactNode }) {
  return (
    <div className="empty card">
      <EmptyGarden />
      <p>{text}</p>
      {action}
    </div>
  );
}
