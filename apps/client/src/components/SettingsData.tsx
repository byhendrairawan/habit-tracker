import { type BackupData, SKIP_VALUE, backupSummary, targetOn, today } from '@habit/core';
import { useEffect, useRef, useState } from 'react';
import { ApiError, type SnapshotInfo, api } from '../lib/api';
import {
  type BackupEntry, KEEP, backupJson, backupNow, listBackups, locationLabel, openBackupFolder, parseBackupText, readBackup, removeBackup, restoreFrom,
} from '../lib/backup';
import { openSealed } from '../lib/lock';
import { isSealed } from '../lib/seal';
import { LOCALE } from '../lib/format';
import { saveFile, toCsv } from '../lib/files';
import { applyImport, planImport, readImportFile } from '../lib/importer';
import { type BackupFreq, actions, getState, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Glyph } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';

const fmtTime = (t: number) => new Date(t).toLocaleString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
const fmtDay = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(LOCALE, { weekday: 'long', day: 'numeric', month: 'long' });

type Pending = { title: string; data: BackupData; source: string };

/** Kartu "Data": cadangan otomatis, titik pemulihan server, ekspor, dan impor. */
export function DataCard({ CardHead }: { CardHead: (p: { title: string; sub?: string; icon?: string }) => React.ReactElement }) {
  const freq = useStore((s) => s.settings.backup);
  const last = useStore((s) => s.lastBackupAt);
  const auth = useStore((s) => s.auth);
  const [files, setFiles] = useState<BackupEntry[] | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [snaps, setSnaps] = useState<SnapshotInfo[] | null | 'error'>(null);
  const [importPlan, setImportPlan] = useState<{ name: string; plan: ReturnType<typeof planImport>; source: string } | null>(null);
  /** Impor JSON yang memuat kebiasaan yang sudah dihapus di sini. */
  const [kept, setKept] = useState<{ n: number; pending: Pending } | null>(null);
  /** Cadangan terkunci yang menunggu PIN lama atau kode. */
  const [sealed, setSealed] = useState<{ text: string; then: (json: string) => void } | null>(null);
  const jsonRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const refresh = () => void listBackups().then(setFiles).catch(() => setFiles([]));
  useEffect(refresh, [last]);

  const doBackup = async () => {
    setBusy(true);
    try {
      await backupNow();
      toast({ title: 'Cadangan dibuat', body: `Tersimpan di ${locationLabel()}`, icon: 'database' });
    } catch (e) {
      toast({ title: 'Gagal membuat cadangan', body: (e as Error).message, icon: 'alert', tone: 'red' });
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const openLocal = async (f: BackupEntry, json?: string) => {
    try {
      const text = json ?? (await readBackup(f.name));
      if (isSealed(text)) return setSealed({ text, then: (j) => void openLocal(f, j) });
      setPending({ title: fmtTime(f.at), data: parseBackupText(text).data, source: 'cadangan lokal' });
    } catch (e) {
      toast({ title: 'Cadangan tidak bisa dibaca', body: (e as Error).message, icon: 'alert', tone: 'red' });
    }
  };

  const remove = async (f: BackupEntry) => {
    try {
      const undo = await removeBackup(f.name);
      toast({
        title: `Cadangan ${fmtTime(f.at)} dihapus`, icon: 'undo', ttl: 8000,
        ...(undo && { action: { label: 'Urungkan', run: () => void undo().catch(() => toast({ title: 'Cadangan tidak bisa dikembalikan', icon: 'alert', tone: 'red' })).then(refresh) } }),
      });
    } catch {
      toast({ title: 'Cadangan tidak bisa dihapus', icon: 'alert', tone: 'red' });
    }
    refresh();
  };

  const loadSnaps = async () => {
    if (!auth) return;
    setSnaps(null);
    try {
      setSnaps((await api.snapshots(auth.server, auth.token)).snapshots);
    } catch {
      setSnaps('error');
    }
  };
  useEffect(() => { void loadSnaps(); }, [auth?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSnap = async (s: SnapshotInfo) => {
    if (!auth) return;
    try {
      const d = await api.snapshot(auth.server, auth.token, s.day);
      setPending({ title: fmtDay(s.day), data: { habits: d.habits, checkins: d.checkins, categories: d.categories, prefs: d.prefs, reviews: d.reviews, scores: d.scores, tasks: d.tasks, days: d.days }, source: 'titik pemulihan server' });
    } catch (e) {
      toast({ title: 'Gagal memuat titik pemulihan', body: e instanceof ApiError ? e.message : 'Periksa koneksi', icon: 'alert', tone: 'red' });
    }
  };

  const doRestore = async () => {
    if (!pending) return;
    const r = await restoreFrom(pending.data);
    setPending(null);
    toast({ title: 'Data dipulihkan', body: `${r.habits} kebiasaan dan ${r.checkins} check-in diperbarui. Keadaan sebelumnya disimpan sebagai cadangan.`, icon: 'undo' });
    refresh();
  };

  const exportJson = async () => {
    try {
      await saveFile(`habitku-${today()}.json`, new Blob([backupJson()], { type: 'application/json' }), { title: 'Cadangan Habitku' });
    } catch {
      toast({ title: 'Ekspor gagal', icon: 'alert', tone: 'red' });
    }
  };

  /** CSV: satu baris per kebiasaan per tanggal yang punya catatan, untuk Excel/Sheets. */
  const exportCsv = async () => {
    const s = getState();
    const habits = Object.values(s.habits).filter((h) => !h.deleted);
    const byId = new Map(habits.map((h) => [h.id, h]));
    // i18n-off
    const rows: unknown[][] = [['tanggal', 'kebiasaan', 'kategori', 'jenis', 'nilai', 'target', 'satuan', 'status', 'suasana_hati', 'catatan']];
    const list = Object.values(s.checkins).filter((c) => !c.deleted && byId.has(c.habitId)).sort((a, b) => (a.date === b.date ? a.habitId.localeCompare(b.habitId) : a.date < b.date ? -1 : 1));
    for (const c of list) {
      const h = byId.get(c.habitId)!;
      const avoid = h.kind === 'avoid';
      const status = c.value === SKIP_VALUE ? 'dilewati' : avoid ? (c.value > 0 ? 'terjadi' : 'bersih') : c.value >= targetOn(h, c.date) ? 'selesai' : c.mini && h.frequency.kind !== 'weeklyTotal' ? 'versi kecil' : c.value > 0 ? 'sebagian' : '';
      rows.push([c.date, h.name, h.category ?? '', avoid ? 'dihindari' : 'dibangun', c.value === SKIP_VALUE ? '' : c.value, avoid ? '' : targetOn(h, c.date), h.unit, status, c.mood ?? '', c.note ?? '']);
    }
    // i18n-on
    try {
      await saveFile(`habitku-${today()}.csv`, new Blob([toCsv(rows)], { type: 'text/csv' }), { title: 'Data Habitku (CSV)' });
    } catch {
      toast({ title: 'Ekspor gagal', icon: 'alert', tone: 'red' });
    }
  };

  const importJson = async (file: File, json?: string) => {
    try {
      const text = json ?? (await file.text());
      if (isSealed(text)) return setSealed({ text, then: (j) => void importJson(file, j) });
      const { data, skipped } = parseBackupText(text);
      const r = actions.importData(data);
      // Impor menggabungkan yang terbaru, jadi kebiasaan yang dihapus setelah cadangan dibuat tetap terhapus. Katakan itu dan tawarkan pemulihan penuh.
      const now = getState().habits;
      const gone = data.habits.filter((h) => !h.deleted && now[h.id]?.deleted).length;
      if (gone) return setKept({ n: gone, pending: { title: file.name, data, source: 'berkas' } });
      toast({ title: 'Impor selesai', body: `${r.habits} kebiasaan, ${r.checkins} check-in diperbarui${skipped ? `, ${skipped} record tidak valid dilewati` : ''}.`, icon: 'upload' });
    } catch (e) {
      toast({ title: 'Impor gagal', body: (e as Error).message, icon: 'alert', tone: 'red' });
    }
  };

  const importOther = async (file: File) => {
    try {
      const r = await readImportFile(file);
      if (!r.habits.length) throw new Error('Tidak ada kebiasaan yang dikenali di file ini.');
      setImportPlan({ name: file.name, plan: planImport(r), source: r.source === 'loop' ? 'Loop Habit Tracker' : 'CSV' });
    } catch (e) {
      toast({ title: 'File tidak bisa diimpor', body: (e as Error).message, icon: 'alert', tone: 'red' });
    }
  };

  const shown = files ? (showAll ? files : files.slice(0, 3)) : [];
  const sum = pending ? backupSummary(pending.data) : null;

  return (
    <div className="card span-2 data-card">
      <CardHead icon="archive" title="Cadangan & data" sub="Tersimpan di perangkat, bisa dipakai tanpa internet" />
      <div className="data-cols">
        <section>
          <h3 className="sub-title" data-set="backup">Cadangan otomatis</h3>
          <fieldset className="field">
            <legend className="sr-only">Frekuensi cadangan otomatis</legend>
            <div className="segmented small">
              {([['off', 'Mati'], ['daily', 'Harian'], ['weekly', 'Mingguan']] as [BackupFreq, string][]).map(([k, l]) => (
                <button key={k} className={freq === k ? 'on' : ''} aria-pressed={freq === k} onClick={() => actions.setSettings({ backup: k })}>{l}</button>
              ))}
            </div>
          </fieldset>
          <p className="muted small">Disimpan di {locationLabel()}, {KEEP} cadangan terakhir. {last ? `Terakhir ${fmtTime(last)}.` : 'Belum ada cadangan.'} Foto tidak ikut dalam berkas cadangan. Masuk ke akun agar foto tersimpan juga di server.</p>
          {files === null ? (
            <ul className="file-list" aria-busy="true">{[0, 1].map((i) => <li key={i} className="skeleton-row"><i className="skel" /><i className="skel short" /></li>)}</ul>
          ) : files.length ? (
            <ul className="file-list">
              {shown.map((f) => (
                <li key={f.name}>
                  <Glyph name="database" size={18} />
                  <span className="grow"><strong>{fmtTime(f.at)}</strong><span className="muted small">{fmtSize(f.size)}</span></span>
                  <button className="btn ghost small" onClick={() => void openLocal(f)} aria-label={`Pulihkan cadangan ${fmtTime(f.at)}`}>Pulihkan</button>
                  <button className="icon-btn small" onClick={() => void remove(f)} aria-label={`Hapus cadangan ${fmtTime(f.at)}`}><Icon name="trash" size={16} /></button>
                </li>
              ))}
              {files.length > 3 && <li className="more"><button className="link" onClick={() => setShowAll(!showAll)}>{showAll ? 'Tampilkan lebih sedikit' : `Lihat semua (${files.length})`}</button></li>}
            </ul>
          ) : null}
          <div className="btn-row">
            <button className="btn ghost" onClick={() => void doBackup()} disabled={busy}><Glyph name="database" size={18} /> {busy ? 'Mencadangkan…' : 'Cadangkan sekarang'}</button>
            {openBackupFolder && locationLabel().startsWith('folder Dokumen') && <button className="btn ghost" onClick={() => void openBackupFolder()}><Icon name="folder" size={16} /> Buka folder</button>}
          </div>

          {auth && (
            <>
              <h3 className="sub-title">Titik pemulihan di server</h3>
              <p className="muted small">Server menyimpan salinan harian selama 30 hari. Pulihkan bila data terhapus tidak sengaja di perangkat mana pun.</p>
              {snaps === null ? (
                <ul className="file-list" aria-busy="true">{[0, 1].map((i) => <li key={i} className="skeleton-row"><i className="skel" /><i className="skel short" /></li>)}</ul>
              ) : snaps === 'error' ? (
                <p className="muted small">Tidak bisa memuat daftar. <button className="link" onClick={() => void loadSnaps()}>Coba lagi</button></p>
              ) : snaps.length ? (
                <ul className="file-list">
                  {snaps.slice(0, 7).map((s) => (
                    <li key={s.day}>
                      <Glyph name="cloud" size={18} />
                      <span className="grow"><strong>{fmtDay(s.day)}</strong><span className="muted small">{s.habits} kebiasaan · {s.checkins} check-in</span></span>
                      <button className="btn ghost small" onClick={() => void openSnap(s)} aria-label={`Pulihkan titik ${fmtDay(s.day)}`}>Pulihkan</button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted small">Belum ada. Titik pertama dibuat saat sinkron berikutnya.</p>
              )}
            </>
          )}
        </section>

        <section>
          <h3 className="sub-title" data-set="export">Ekspor & impor</h3>
          <p className="muted small">JSON berisi semuanya (kebiasaan, check-in, tugas, catatan, kategori, setelan). CSV bisa dibuka di Excel atau Google Sheets.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => void exportJson()}><Icon name="download" size={16} /> Ekspor JSON</button>
            <button className="btn ghost" onClick={() => void exportCsv()}><Icon name="download" size={16} /> Ekspor CSV</button>
            <button className="btn ghost" onClick={() => jsonRef.current?.click()}><Icon name="upload" size={16} /> Impor JSON</button>
          </div>
          <input ref={jsonRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importJson(f); e.target.value = ''; }} />
          <h3 className="sub-title" data-set="migrate">Pindah dari aplikasi lain</h3>
          <p className="muted small">Cadangan <strong>Loop Habit Tracker</strong> (.zip atau Habits.csv), atau CSV dari aplikasi lain/Google Sheets dengan kolom tanggal, kebiasaan, dan nilai.</p>
          <button className="btn ghost" onClick={() => importRef.current?.click()}><Icon name="upload" size={16} /> Impor dari Loop / CSV</button>
          <input ref={importRef} type="file" accept=".zip,.csv,text/csv,application/zip" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importOther(f); e.target.value = ''; }} />
        </section>
      </div>

      {sealed && <UnsealDialog text={sealed.text} onClose={() => setSealed(null)} onOpen={(j) => { setSealed(null); sealed.then(j); }} />}
      {kept && (
        <Modal title={`${kept.n} kebiasaan tidak ikut kembali`} onClose={() => setKept(null)}>
          <div className="form">
            <p>Berkas ini memuat {kept.n} kebiasaan yang sudah kamu hapus. Impor hanya menambah isi yang lebih baru, jadi yang dihapus tetap terhapus. Selebihnya sudah diimpor.</p>
            <p className="muted small">Untuk mendapatkannya lagi, pulihkan seluruh data ke isi berkas ini.</p>
            <div className="btn-row">
              <button className="btn ghost" onClick={() => setKept(null)}>Biarkan</button>
              <button className="btn primary" onClick={() => { setPending(kept.pending); setKept(null); }}>Pulihkan dari berkas</button>
            </div>
          </div>
        </Modal>
      )}
      {pending && sum && (
        <Modal title="Pulihkan data?" onClose={() => setPending(null)}>
          <p>Kembalikan semua data ke {pending.source} <strong>{pending.title}</strong>: {sum.habits} kebiasaan dan {sum.checkins} check-in.</p>
          <p className="muted small">Perubahan setelah titik ini akan diganti, juga di perangkat lain yang tersinkron. Keadaan sekarang dicadangkan dulu, jadi bisa dibatalkan dari daftar cadangan.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setPending(null)}>Batal</button>
            <button className="btn primary" onClick={() => void doRestore()}>Pulihkan</button>
          </div>
        </Modal>
      )}
      {importPlan && (
        <Modal title={`Impor dari ${importPlan.source}`} onClose={() => setImportPlan(null)}>
          <p><strong>{importPlan.name}</strong></p>
          <ul className="import-sum">
            <li><strong>{importPlan.plan.created}</strong> kebiasaan baru</li>
            {importPlan.plan.matched > 0 && <li><strong>{importPlan.plan.matched}</strong> digabung dengan kebiasaan bernama sama</li>}
            <li><strong>{importPlan.plan.checkins.length}</strong> check-in</li>
            {importPlan.plan.skipped > 0 && <li className="muted">{importPlan.plan.skipped} baris dilewati (tanggal di masa depan atau tidak dikenali)</li>}
          </ul>
          <p className="muted small">Impor hanya menambah: nilai yang sudah ada tidak diturunkan.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setImportPlan(null)}>Batal</button>
            <button className="btn primary" onClick={() => { const r = applyImport(importPlan.plan); setImportPlan(null); toast({ title: 'Impor selesai', body: `${r.habits} kebiasaan dan ${r.checkins} check-in ditambahkan.`, icon: 'upload' }); }} disabled={!importPlan.plan.habits.length && !importPlan.plan.checkins.length}>Impor</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Minta PIN lama atau kode pemulihan untuk cadangan yang dikunci lewat "Lupa PIN". */
function UnsealDialog({ text, onClose, onOpen }: { text: string; onClose: () => void; onOpen: (json: string) => void }) {
  const [secret, setSecret] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !secret) return;
    setBusy(true);
    const { r, json } = await openSealed(text, secret).finally(() => setBusy(false));
    if (json !== null) return onOpen(json);
    setError(r === 'wait' ? 'Terlalu banyak percobaan. Tunggu 30 detik.' : 'PIN atau kode tidak cocok');
  };
  return (
    <Modal title="Cadangan terkunci" onClose={onClose}>
      <form className="form" onSubmit={(e) => void submit(e)}>
        <p>Cadangan ini dikunci saat perangkat dikosongkan lewat Lupa PIN.</p>
        <label className="field"><span>PIN lama atau kode pemulihan PIN</span><input type="password" autoComplete="off" autoFocus value={secret} onChange={(e) => { setSecret(e.target.value); setError(null); }} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row">
          <button type="button" className="btn ghost" onClick={onClose}>Batal</button>
          <button className="btn primary" disabled={busy || !secret}>{busy ? 'Membuka…' : 'Buka'}</button>
        </div>
      </form>
    </Modal>
  );
}
