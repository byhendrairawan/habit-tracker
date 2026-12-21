import { type CheckIn, type Habit, SKIP_VALUE, today, validateCheckIn, validateHabit } from '@habit/core';
import { saveFile, toCsv } from '../lib/files';
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Logo } from '../components/Art';
import { Glyph } from '../components/Glyph';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { ApiError, api } from '../lib/api';
import { desktopBridge, notificationPermission, notifyNow, platformName, requestNotificationPermission } from '../lib/platform';
import { type Accent, type Settings as SettingsT, type Theme, actions, getState, useStore } from '../lib/store';
import { signOut, signedIn, syncNow } from '../lib/sync';
import { DEMO } from '../lib/demo';
import { APP_VERSION, applyUpdate, checkForUpdate, useUpdate } from '../lib/update';

export { APP_VERSION };

function CardHead({ icon, title, sub }: { icon: string; title: string; sub?: string }) {
  return (
    <div className="card-head">
      <span className="ic"><Glyph name={icon} size={20} /></span>
      <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub?: ReactNode; children: ReactNode }) {
  return (
    <div className="setting-row">
      <div><strong>{title}</strong>{sub && <span>{sub}</span>}</div>
      {children}
    </div>
  );
}

const ACCENTS: [Accent, string][] = [['evergreen', 'Evergreen'], ['terracotta', 'Terakota'], ['ocean', 'Samudra'], ['lavender', 'Lavender'], ['mono', 'Monokrom']];

export function Settings({ onShortcuts }: { onShortcuts: () => void }) {
  const settings = useStore((s) => s.settings);
  const auth = useStore((s) => s.auth);
  const sync = useStore((s) => s.sync);
  const pending = useStore((s) => s.dirtyHabits.length + s.dirtyCheckins.length);
  const update = useUpdate();
  const [msg, setMsg] = useState<string | null>(null);
  const [perm, setPerm] = useState<string>('default');
  const [showDelete, setShowDelete] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { void notificationPermission().then(setPerm).catch(() => setPerm('unsupported')); }, []);
  const desk = desktopBridge();
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => { void desk?.getAutostart?.().then(setAutostart).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Nyalakan setelan notifikasi; minta izin dulu bila perlu. */
  const setNotif = async (patch: Partial<SettingsT>, on: boolean) => {
    if (on) {
      const ok = await requestNotificationPermission();
      setPerm(await notificationPermission().catch(() => 'unsupported'));
      if (!ok) {
        setMsg('Izin notifikasi ditolak. Aktifkan lewat pengaturan sistem atau browser, lalu coba lagi.');
        return;
      }
    }
    actions.setSettings(patch);
  };

  const testNotif = async () => {
    if (!(await requestNotificationPermission())) return setMsg('Izin notifikasi belum diberikan.');
    await notifyNow('Notifikasi aktif', 'Pengingat kebiasaan akan muncul seperti ini.');
  };

  const stamp = () => today();
  const exportData = async () => {
    const s = getState();
    const blob = new Blob([JSON.stringify({ app: 'habit-tracker', version: 1, exportedAt: new Date().toISOString(), habits: Object.values(s.habits), checkins: Object.values(s.checkins) }, null, 2)], { type: 'application/json' });
    try {
      await saveFile(`habit-tracker-${stamp()}.json`, blob, { title: 'Cadangan Habit Tracker' });
    } catch {
      setMsg('Ekspor gagal. Coba lagi.');
    }
  };

  /** CSV: satu baris per kebiasaan per tanggal yang punya catatan, untuk Excel/Sheets. */
  const exportCsv = async () => {
    const s = getState();
    const habits = Object.values(s.habits).filter((h) => !h.deleted);
    const byId = new Map(habits.map((h) => [h.id, h]));
    const rows: unknown[][] = [['tanggal', 'kebiasaan', 'kategori', 'jenis', 'nilai', 'target', 'satuan', 'status', 'suasana_hati', 'catatan']];
    const list = Object.values(s.checkins).filter((c) => !c.deleted && byId.has(c.habitId)).sort((a, b) => (a.date === b.date ? a.habitId.localeCompare(b.habitId) : a.date < b.date ? -1 : 1));
    for (const c of list) {
      const h = byId.get(c.habitId)!;
      const avoid = h.kind === 'avoid';
      const status = c.value === SKIP_VALUE ? 'dilewati' : avoid ? (c.value > 0 ? 'terjadi' : 'bersih') : c.value >= h.target ? 'selesai' : c.value > 0 ? 'sebagian' : '';
      rows.push([c.date, h.name, h.category ?? '', avoid ? 'dihindari' : 'dibangun', c.value === SKIP_VALUE ? '' : c.value, avoid ? '' : h.target, h.unit, status, c.mood ?? '', c.note ?? '']);
    }
    try {
      await saveFile(`habit-tracker-${stamp()}.csv`, new Blob([toCsv(rows)], { type: 'text/csv' }), { title: 'Data Habit Tracker (CSV)' });
    } catch {
      setMsg('Ekspor gagal. Coba lagi.');
    }
  };

  const importData = async (file: File) => {
    try {
      const data = JSON.parse(await file.text()) as { habits?: unknown[]; checkins?: unknown[] };
      const habits = (data.habits ?? []).filter((h) => validateHabit(h) === null) as Habit[];
      const checkins = (data.checkins ?? []).filter((c) => validateCheckIn(c) === null) as CheckIn[];
      const skipped = (data.habits?.length ?? 0) + (data.checkins?.length ?? 0) - habits.length - checkins.length;
      const r = actions.importData({ habits, checkins });
      setMsg(`Impor selesai: ${r.habits} kebiasaan, ${r.checkins} check-in diperbarui${skipped ? `, ${skipped} record tidak valid dilewati` : ''}.`);
    } catch {
      setMsg('File tidak bisa dibaca. Pastikan file JSON hasil ekspor aplikasi ini.');
    }
  };

  const updateLine =
    update.status === 'checking' ? 'Memeriksa…'
    : update.status === 'available' ? `Versi ${update.info.version} tersedia`
    : update.status === 'current' ? `Sudah versi terbaru · dicek ${new Date(update.checkedAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`
    : update.status === 'error' ? `Gagal memeriksa: ${update.message}`
    : update.status === 'unavailable' ? (DEMO ? 'Tidak tersedia di prototipe' : 'Atur alamat server di bagian Akun untuk memeriksa pembaruan')
    : 'Belum diperiksa';

  return (
    <section className="screen settings">
      <header className="screen-head">
        <div>
          <p className="eyebrow">Versi {APP_VERSION} · {platformName()}</p>
          <h1 className="title">Pengaturan</h1>
        </div>
      </header>
      {msg && <p className="notice" role="status"><Glyph name="bell" size={18} /> <span className="grow">{msg}</span> <button className="link" onClick={() => setMsg(null)}>Tutup</button></p>}

      <div className="settings-grid">
        <div className="card">
          <CardHead icon="palette" title="Profil & tampilan" sub="Nama sapaan dan tema warna" />
          <label className="field">
            <span>Nama panggilan</span>
            <input value={settings.name} maxLength={40} onChange={(e) => actions.setSettings({ name: e.target.value })} placeholder="mis. Hendra" />
          </label>
          <fieldset className="field">
            <legend>Tema</legend>
            <div className="segmented">
              {([['system', 'Ikuti sistem'], ['light', 'Terang'], ['dark', 'Gelap']] as [Theme, string][]).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? 'on' : ''} aria-pressed={settings.theme === k} onClick={() => actions.setSettings({ theme: k })}>{l}</button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Warna aksen</legend>
            <div className="accent-pick">
              {ACCENTS.map(([k, l]) => (
                <button key={k} className={`accent-opt${settings.accent === k ? ' on' : ''}`} data-accent-swatch={k} aria-pressed={settings.accent === k} onClick={() => actions.setSettings({ accent: k })}>
                  <i aria-hidden="true" /> {l}
                </button>
              ))}
            </div>
          </fieldset>
          <Row title="Hitam pekat (AMOLED)" sub="Latar hitam murni saat tema gelap, lebih hemat baterai di layar OLED">
            <input type="checkbox" className="toggle" aria-label="Hitam pekat (AMOLED)" checked={settings.amoled} onChange={(e) => actions.setSettings({ amoled: e.target.checked })} />
          </Row>
          <button className="btn ghost desktop-only" onClick={onShortcuts}><Icon name="keyboard" size={16} /> Pintasan keyboard</button>
        </div>

        <div className="card">
          <CardHead icon="bell" title="Notifikasi" sub={perm === 'denied' ? 'Izin ditolak di sistem' : perm === 'unsupported' ? 'Tidak didukung di perangkat ini' : 'Pengingat, ringkasan, dan capaian'} />
          <Row title="Pengingat kebiasaan" sub="Pada jam yang diatur di setiap kebiasaan">
            <input type="checkbox" className="toggle" aria-label="Pengingat kebiasaan" checked={settings.reminders} onChange={(e) => void setNotif({ reminders: e.target.checked }, e.target.checked)} />
          </Row>
          <Row title="Ringkasan harian" sub="Sisa kebiasaan yang belum dicentang">
            <input type="time" aria-label="Jam ringkasan" value={settings.summaryTime} disabled={!settings.dailySummary} onChange={(e) => e.target.value && actions.setSettings({ summaryTime: e.target.value })} />
            <input type="checkbox" className="toggle" aria-label="Ringkasan harian" checked={settings.dailySummary} onChange={(e) => void setNotif({ dailySummary: e.target.checked }, e.target.checked)} />
          </Row>
          {desk?.setAutostart && (
            <Row title="Jalankan saat komputer menyala" sub="Tetap di system tray agar pengingat muncul walau jendela ditutup">
              <input type="checkbox" className="toggle" aria-label="Jalankan saat komputer menyala" checked={!!autostart} onChange={(e) => { desk.setAutostart!(e.target.checked); setAutostart(e.target.checked); }} />
            </Row>
          )}
          <Row title="Suara centang" sub="Bunyi lembut saat mencentang kebiasaan">
            <input type="checkbox" className="toggle" aria-label="Suara centang" checked={settings.sound} onChange={(e) => actions.setSettings({ sound: e.target.checked })} />
          </Row>
          <Row title="Rayakan capaian" sub="Streak 3, 7, 30, 100 hari dan hari sempurna">
            <input type="checkbox" className="toggle" aria-label="Rayakan capaian" checked={settings.milestones} onChange={(e) => actions.setSettings({ milestones: e.target.checked })} />
          </Row>
          <p className="muted small">Di Android notifikasi dijadwalkan sistem, jadi tetap muncul saat aplikasi ditutup. Di komputer dan web, notifikasi muncul selama aplikasi terbuka.</p>
          <button className="btn ghost" onClick={() => void testNotif()} disabled={perm === 'unsupported'}><Glyph name="bell" size={18} /> Kirim notifikasi uji</button>
        </div>

        <div className="card">
          <CardHead icon="cloud" title="Akun & sinkronisasi" sub="Satu akun untuk HP, tablet, dan komputer" />
          {DEMO ? (
            <p className="notice">Ini prototipe interaktif: data hanya tersimpan di browser ini. Sinkronisasi antar perangkat tersedia di aplikasi Android, Windows, Linux, dan web yang terhubung ke server.</p>
          ) : auth ? (
            <>
              <p>Masuk sebagai <strong>{auth.email}</strong></p>
              <p className="muted small">Server: {auth.server || 'server ini (web)'}</p>
              <p className={`sync-line ${sync.status}`} role="status">
                <Icon name={sync.status === 'offline' ? 'cloudOff' : 'sync'} size={16} />
                {sync.status === 'syncing' ? 'Menyinkronkan…'
                  : sync.status === 'offline' ? 'Offline, perubahan akan dikirim saat online'
                  : sync.status === 'error' ? `Gagal: ${sync.error}`
                  : sync.lastSyncAt ? `Tersinkron ${new Date(sync.lastSyncAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}` : 'Belum sinkron'}
                {pending > 0 && <span className="pill small">{pending} menunggu</span>}
              </p>
              <div className="btn-row">
                <button className="btn primary" onClick={() => void syncNow()} disabled={sync.status === 'syncing'}><Icon name="sync" size={16} /> Sinkronkan</button>
                <button className="btn ghost" onClick={() => setShowLogout(true)}>Keluar</button>
                <button className="btn ghost danger-text" onClick={() => setShowDelete(true)}>Hapus akun</button>
              </div>
            </>
          ) : (
            <AuthForm defaultServer={settings.server} />
          )}
        </div>

        <div className="card">
          <CardHead icon="database" title="Data" sub="Tersimpan di perangkat, bisa dipakai tanpa internet" />
          <p className="muted small">Cadangkan atau pindahkan data lewat file JSON. CSV bisa dibuka di Excel atau Google Sheets.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => void exportData()}><Icon name="download" size={16} /> Ekspor JSON</button>
            <button className="btn ghost" onClick={() => void exportCsv()}><Icon name="download" size={16} /> Ekspor CSV</button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> Impor JSON</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importData(f); e.target.value = ''; }} />
          </div>
        </div>

        <div className="card span-2">
          <div className="about">
            <Logo size={52} />
            <div className="grow">
              <strong>Habit Tracker</strong>
              <p className="muted small">Versi {APP_VERSION} untuk {platformName()}</p>
            </div>
          </div>
          <Row title="Pembaruan" sub={<span role="status">{updateLine}</span>}>
            {update.status === 'available' ? (
              <button className="btn primary" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> {platformName() === 'Web' ? 'Muat ulang' : 'Unduh'}</button>
            ) : (
              <button className="btn ghost" onClick={() => void checkForUpdate()} disabled={update.status === 'checking'}><Icon name="sync" size={16} /> Periksa pembaruan</button>
            )}
          </Row>
          <Row title="Periksa otomatis" sub="Saat aplikasi dibuka dan setiap 12 jam">
            <input type="checkbox" className="toggle" aria-label="Periksa pembaruan otomatis" checked={settings.updateCheck} onChange={(e) => actions.setSettings({ updateCheck: e.target.checked })} />
          </Row>
          {update.status === 'available' && update.info.notes && <p className="notice small"><Glyph name="star" size={18} /> {update.info.notes}</p>}
        </div>
      </div>

      {showLogout && (
        <Modal title="Keluar dari akun" onClose={() => setShowLogout(false)}>
          <p>Data di server tetap aman. Apa yang dilakukan dengan data di perangkat ini?</p>
          <div className="btn-row">
            <button className="btn primary" onClick={() => { signOut(false); setShowLogout(false); }}>Keluar, simpan data lokal</button>
            <button className="btn ghost danger-text" onClick={() => { signOut(true); setShowLogout(false); }}>Keluar & hapus data lokal</button>
          </div>
        </Modal>
      )}
      {showDelete && auth && <DeleteAccount onClose={() => setShowDelete(false)} onDone={() => { setShowDelete(false); signOut(false); setMsg('Akun dan data di server telah dihapus. Data lokal tetap ada di perangkat ini.'); }} />}
    </section>
  );
}

function AuthForm({ defaultServer }: { defaultServer: string }) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [server, setServer] = useState(defaultServer);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const srv = server.trim().replace(/\/+$/, '');
    if (srv && !/^https?:\/\/[^\s]+$/.test(srv)) return setError('Alamat server harus diawali http:// atau https://');
    setBusy(true);
    try {
      const r = mode === 'login' ? await api.login(srv, email.trim(), password) : await api.register(srv, email.trim(), password);
      actions.setSettings({ server: srv });
      await signedIn(srv, r.token, r.user.email);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Terjadi kesalahan');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">Masuk untuk menyinkronkan kebiasaan antara HP, tablet, dan komputer.</p>
      <div className="segmented small">
        <button type="button" className={mode === 'login' ? 'on' : ''} aria-pressed={mode === 'login'} onClick={() => setMode('login')}>Masuk</button>
        <button type="button" className={mode === 'register' ? 'on' : ''} aria-pressed={mode === 'register'} onClick={() => setMode('register')}>Daftar</button>
      </div>
      <label className="field">
        <span>Alamat server</span>
        <input value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://habit.contoh.id" inputMode="url" autoCapitalize="off" />
        <small className="muted">Versi web yang dibuka dari server itu sendiri boleh dikosongkan.</small>
      </label>
      <label className="field">
        <span>Email</span>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
      </label>
      <label className="field">
        <span>Kata sandi</span>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>{busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : 'Buat akun'}</button>
    </form>
  );
}

function DeleteAccount({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const auth = useStore((s) => s.auth)!;
  const [pw, setPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.deleteAccount(auth.server, auth.token, pw);
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menghapus akun');
    }
  };
  return (
    <Modal title="Hapus akun" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <p>Semua data di server akan dihapus permanen. Masukkan kata sandi untuk konfirmasi.</p>
        <label className="field"><span>Kata sandi</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} required /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row"><button type="button" className="btn ghost" onClick={onClose}>Batal</button><button className="btn danger">Hapus permanen</button></div>
      </form>
    </Modal>
  );
}
