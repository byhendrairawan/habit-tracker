import { useEffect, useState } from 'react';
import { saveFile } from '../lib/files';
import { useData, useToday } from '../lib/hooks';
import { type RecapRange, buildRecap, canvasBlob, drawRecap } from '../lib/shareCard';
import { useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Pratinjau dan bagikan kartu rekap mingguan/bulanan sebagai gambar PNG. */
export function ShareDialog({ onClose }: { onClose: () => void }) {
  const { habits, idx } = useData();
  const t = useToday();
  const name = useStore((s) => s.settings.name);
  const [range, setRange] = useState<RecapRange>(7);
  const [url, setUrl] = useState<string | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);

  // Gambar baru dibuat setiap data/rentang berubah. URL lama baru dicabut
  // setelah penggantinya siap (atau saat dialog ditutup), supaya pratinjau
  // tidak sempat menampilkan gambar rusak.
  useEffect(() => {
    let alive = true;
    void drawRecap(buildRecap(habits, idx, t, range, name)).then(canvasBlob).then((b) => {
      if (!alive) return;
      setBlob(b);
      setUrl(URL.createObjectURL(b));
    }).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [habits, idx, t, range, name]);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const share = async () => {
    if (!blob) return;
    setBusy(true);
    try {
      const r = await saveFile(`rekap-kebiasaan-${t}.png`, blob, { share: true, title: 'Rekap kebiasaanku' });
      if (r === 'downloaded') toast({ title: 'Gambar rekap disimpan', icon: 'share' });
    } catch {
      toast({ title: 'Gagal membagikan', body: 'Coba lagi sebentar.', icon: 'alert' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Bagikan rekap"
      onClose={onClose}
      footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Tutup</button><button className="btn primary" disabled={!blob || busy} onClick={() => void share()}><Icon name="share" size={16} /> Bagikan</button></>}
    >
      <div className="form">
        <div className="segmented small" role="group" aria-label="Rentang rekap">
          {([7, 30] as RecapRange[]).map((r) => <button key={r} className={range === r ? 'on' : ''} aria-pressed={range === r} onClick={() => setRange(r)}>{r === 7 ? '7 hari' : '30 hari'}</button>)}
        </div>
        <div className="share-preview">{url ? <img src={url} alt="Pratinjau kartu rekap" /> : <span className="muted small">Menyiapkan gambar…</span>}</div>
      </div>
    </Modal>
  );
}
