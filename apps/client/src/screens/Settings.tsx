import { type CheckIn, type Habit, validateCheckIn, validateHabit } from '@habit/core';
import { type FormEvent, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { ApiError, api } from '../lib/api';
import { platformName, requestNotificationPermission } from '../lib/platform';
import { type Theme, actions, getState, useStore } from '../lib/store';
import { signOut, signedIn, syncNow } from '../lib/sync';
import { DEMO } from '../lib/demo';

export const APP_VERSION = '1.0.0';

export function Settings({ onShortcuts }: { onShortcuts: () => void }) {
  const settings = useStore((s) => s.settings);
  const auth = useStore((s) => s.auth);
  const sync = useStore((s) => s.sync);
  const pending = useStore((s) => s.dirtyHabits.length + s.dirtyCheckins.length);
  const [msg, setMsg] = useState<string | null>(null);
  const [showDelete, setShowDelete] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleReminders = async (on: boolean) => {
    if (on && !(await requestNotificationPermission())) {
      setMsg('Izin notifikasi ditolak. Aktifkan di pengaturan sistem.');
      return;
    }
    actions.setSettings({ reminders: on });
  };

  const exportData = () => {
    const s = getState();
    const blob = new Blob([JSON.stringify({ app: 'habit-tracker', version: 1, exportedAt: new Date().toISOString(), habits: Object.values(s.habits), checkins: Object.values(s.checkins) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `habit-tracker-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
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

  return (
    <section className="screen settings">
      <header className="screen-head">
        <div>
          <p className="eyebrow">Versi {APP_VERSION} · {platformName()}</p>
          <h1 className="title">Pengaturan</h1>
        </div>
      </header>
      {msg && <p className="notice" role="status">{msg} <button className="link" onClick={() => setMsg(null)}>Tutup</button></p>}

      <div className="settings-grid">
        <div className="card">
          <h3 className="card-title"><Icon name="user" size={16} /> Profil & tampilan</h3>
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
          <label className="switch">
            <input type="checkbox" checked={settings.reminders} onChange={(e) => void toggleReminders(e.target.checked)} />
            <span>Pengingat notifikasi</span>
          </label>
          <p className="muted small">Di Android pengingat dijadwalkan oleh sistem. Di komputer dan web, pengingat muncul selama aplikasi terbuka.</p>
          <button className="btn ghost" onClick={onShortcuts}><Icon name="keyboard" size={16} /> Pintasan keyboard</button>
        </div>

        <div className="card">
          <h3 className="card-title"><Icon name="cloud" size={16} /> Akun & sinkronisasi</h3>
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
          <h3 className="card-title"><Icon name="download" size={16} /> Data</h3>
          <p className="muted small">Data selalu tersimpan di perangkat ini (bisa dipakai tanpa internet). Cadangkan atau pindahkan lewat file JSON.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={exportData}><Icon name="download" size={16} /> Ekspor JSON</button>
            <button className="btn ghost" onClick={() => fileRef.current?.click()}><Icon name="upload" size={16} /> Impor JSON</button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void importData(f); e.target.value = ''; }} />
          </div>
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
