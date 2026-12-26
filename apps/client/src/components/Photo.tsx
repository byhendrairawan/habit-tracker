import { useEffect, useRef, useState } from 'react';
import { addPhoto, photoUrl } from '../lib/photos';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Gambar dari nomor foto. `undefined` = sedang dimuat, null = tidak tersedia. */
function usePhoto(id: string | undefined) {
  const [url, setUrl] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    if (!id) return;
    let live = true;
    setUrl(undefined);
    void photoUrl(id).then((u) => live && setUrl(u), () => live && setUrl(null));
    return () => { live = false; };
  }, [id]);
  return url;
}

/** Foto kecil pada catatan; ditekan untuk melihat utuh. */
export function PhotoThumb({ id, label }: { id: string; label: string }) {
  const url = usePhoto(id);
  const [open, setOpen] = useState(false);
  if (url === null) return <span className="photo-none muted small">Foto belum ada di perangkat ini</span>;
  return (
    <>
      <button type="button" className="photo-thumb" onClick={() => url && setOpen(true)} aria-label={`Lihat ${label}`}>{url && <img src={url} alt="" />}</button>
      {open && url && <Modal title={label} onClose={() => setOpen(false)} wide><img className="photo-full" src={url} alt={label} /></Modal>}
    </>
  );
}

/** Tambah, ganti, atau lepas satu foto di dialog catatan. */
export function PhotoField({ value, onChange }: { value: string | null; onChange: (id: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    try {
      onChange(await addPhoto(file));
    } catch {
      toast({ title: 'Foto tidak bisa dibuka', body: 'Pilih gambar lain, misalnya JPG atau PNG.', icon: 'alert', tone: 'red' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = ''; // berkas yang sama bisa dipilih lagi
    }
  };
  return (
    <div className="field photo-field">
      <span>Foto (opsional)</span>
      <div className="photo-row">
        {value && <PhotoThumb id={value} label="Foto catatan" />}
        <button type="button" className="btn ghost" disabled={busy} onClick={() => input.current?.click()}><Icon name="plus" size={16} /> {busy ? 'Menyiapkan…' : value ? 'Ganti foto' : 'Tambah foto'}</button>
        {value && <button type="button" className="btn ghost danger-text" onClick={() => onChange(null)}>Lepas</button>}
        <input ref={input} type="file" accept="image/*" hidden aria-label="Pilih foto" onChange={(e) => void pick(e.target.files?.[0])} />
      </div>
    </div>
  );
}
