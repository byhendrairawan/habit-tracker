import { registerPlugin } from '@capacitor/core';
import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { ApiError, type Session, api } from '../lib/api';
import { LOCALE } from '../lib/format';
import { saveFile } from '../lib/files';
import { isElectron, isNative } from '../lib/platform';
import { DEFAULT_SERVER, actions, setState, useStore } from '../lib/store';
import { signedIn } from '../lib/sync';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';

const errMsg = (e: unknown, fallback = 'Terjadi kesalahan') => (e instanceof ApiError ? e.message : fallback);
const fmtCode = (c: string) => (c.length === 8 ? `${c.slice(0, 4)}-${c.slice(4)}` : c);
const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 2) return 'aktif sekarang';
  if (m < 60) return `${m} menit lalu`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} jam lalu`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d} hari lalu` : new Date(t).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Isi QR pemasangan: URL server + kode. Versi web membuka URL ini dan langsung masuk. */
export const pairUrl = (server: string, code: string) => `${(server || location.origin).replace(/\/+$/, '')}/#pasang=${code}`;

/** Baca hasil pindai/teks: URL ".../#pasang=KODE" atau kode saja. */
export function parsePair(text: string, fallbackServer: string): { server: string; code: string } | null {
  const t = text.trim();
  const m = /^(https?:\/\/[^#\s]+?)\/?#pasang=([A-Za-z0-9-]{6,12})$/.exec(t);
  if (m) return { server: m[1]!, code: m[2]!.replace(/-/g, '').toUpperCase() };
  const c = t.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return c.length === 8 ? { server: fallbackServer, code: c } : null;
}

export async function claimPair(server: string, code: string) {
  const r = await api.pairClaim(server, code);
  actions.setSettings({ server });
  await signedIn(server, r.token, r.user.email);
  return r;
}

async function scanQr(): Promise<string | null> {
  // Panggil plugin native langsung (tanpa pembungkus web yang membawa html5-qrcode ±370 KB).
  const scanner = registerPlugin<{ scanBarcode(o: object): Promise<{ ScanResult: string }> }>('CapacitorBarcodeScanner');
  const r = await scanner.scanBarcode({
    hint: 0 /* QR_CODE */, scanInstructions: 'Arahkan ke kode QR di Pengaturan perangkat lain', scanButton: false, scanText: ' ',
    cameraDirection: 1 /* BACK */, scanOrientation: 3 /* ADAPTIVE */,
  });
  return r.ScanResult || null;
}

/* ---------------- Belum masuk ---------------- */

export function AuthForm({ defaultServer, defaultEmail = '' }: { defaultServer: string; defaultEmail?: string }) {
  const [mode, setMode] = useState<'login' | 'register' | 'pair' | 'recover'>('login');
  const [server, setServer] = useState(defaultServer);
  // Aplikasi terpasang tanpa alamat bawaan tidak bisa masuk sebelum alamatnya diisi.
  const [ownServer, setOwnServer] = useState(!defaultServer && (isNative() || isElectron()));
  const [email, setEmail] = useState(defaultEmail);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const checkServer = () => {
    const srv = server.trim().replace(/\/+$/, '');
    if (srv && !/^https?:\/\/[^\s]+$/.test(srv)) throw new Error('Alamat server harus diawali http:// atau https://');
    return srv;
  };

  const run = async (fn: () => Promise<void>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof ApiError || err instanceof Error ? err.message : 'Terjadi kesalahan');
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const srv = checkServer();
      if (mode === 'pair') {
        const p = parsePair(code, srv);
        if (!p) throw new Error('Kode terdiri dari 8 huruf/angka, mis. ABCD-1234');
        await claimPair(p.server, p.code);
        return;
      }
      if (mode === 'recover') {
        const r = await api.recover(srv, email.trim(), code.trim(), password);
        actions.setSettings({ server: srv });
        await signedIn(srv, r.token, r.user.email);
        toast({ title: 'Kata sandi diganti', body: `Perangkat lain telah dikeluarkan. Sisa kode pemulihan: ${r.codesLeft}.`, icon: 'key', ttl: 8000 });
        return;
      }
      const r = mode === 'login' ? await api.login(srv, email.trim(), password) : await api.register(srv, email.trim(), password);
      actions.setSettings({ server: srv });
      await signedIn(srv, r.token, r.user.email);
    });
  };

  const scan = () => void run(async () => {
    const text = await scanQr();
    if (!text) return;
    const p = parsePair(text, checkServer());
    if (!p) throw new Error('QR tidak dikenali. Gunakan QR dari menu "Tambah perangkat".');
    await claimPair(p.server, p.code);
  });

  const tab = (m: typeof mode, label: string) => (
    <button type="button" className={mode === m ? 'on' : ''} aria-pressed={mode === m} onClick={() => { setMode(m); setError(null); }}>{label}</button>
  );

  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">Masuk untuk menyinkronkan kebiasaan antara HP, tablet, dan komputer.</p>
      <div className="segmented small">
        {tab('login', 'Masuk')}
        {tab('register', 'Daftar')}
        {tab('pair', 'Kode / QR')}
      </div>
      {mode === 'pair' ? (
        <>
          <p className="muted small">Di perangkat yang sudah masuk, buka Pengaturan › Akun › <strong>Tambah perangkat</strong>, lalu pindai QR atau ketik kodenya di sini.</p>
          {isNative() && <button type="button" className="btn primary" onClick={scan} disabled={busy}><Icon name="qr" size={18} /> Pindai QR</button>}
          <label className="field">
            <span>Kode pemasangan</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-1234" autoCapitalize="characters" autoComplete="one-time-code" spellCheck={false} />
          </label>
        </>
      ) : (
        <>
          <label className="field">
            <span>Email</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
          </label>
          {mode === 'recover' && (
            <label className="field">
              <span>Kode pemulihan</span>
              <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXX-XXXXX" autoCapitalize="characters" spellCheck={false} required />
            </label>
          )}
          <label className="field">
            <span>{mode === 'recover' ? 'Kata sandi baru' : 'Kata sandi'}</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={8} required />
          </label>
        </>
      )}
      <details className="more own-server" open={ownServer} onToggle={(e) => setOwnServer(e.currentTarget.open)}>
        <summary><span>Pakai server sendiri</span>{!ownServer && server && server !== DEFAULT_SERVER && <span className="muted small">{server.replace(/^https?:\/\//, '')}</span>}</summary>
        <label className="field">
          <span>Alamat server</span>
          <input value={server} onChange={(e) => setServer(e.target.value)} placeholder="https://habit.contoh.id" inputMode="url" autoCapitalize="off" />
          <small className="muted">{mode === 'pair' ? 'Tidak perlu diisi bila memindai QR.' : isNative() || isElectron() ? 'Hanya bila kamu menjalankan server sinkron sendiri.' : 'Kosongkan bila aplikasi dibuka dari server itu sendiri.'}</small>
        </label>
      </details>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="btn primary" disabled={busy}>
        {busy ? 'Memproses…' : mode === 'login' ? 'Masuk' : mode === 'register' ? 'Buat akun' : mode === 'pair' ? 'Hubungkan' : 'Ganti kata sandi & masuk'}
      </button>
      {mode === 'login' && <button type="button" className="link" onClick={() => { setMode('recover'); setError(null); }}>Lupa kata sandi?</button>}
      {mode === 'recover' && <p className="muted small">Pakai salah satu kode pemulihan yang kamu simpan. Tanpa kode, data lokal tetap aman di perangkat ini.</p>}
    </form>
  );
}

/* ---------------- Sudah masuk ---------------- */

export function AccountTools() {
  const [open, setOpen] = useState<'pair' | 'devices' | 'password' | 'codes' | null>(null);
  return (
    <>
      <div className="tool-grid">
        <button className="tool" onClick={() => setOpen('pair')}><Icon name="qr" size={20} /><span><strong>Tambah perangkat</strong><small>QR atau kode, tanpa ketik sandi</small></span></button>
        <button className="tool" onClick={() => setOpen('devices')}><Icon name="device" size={20} /><span><strong>Perangkat masuk</strong><small>Lihat dan cabut akses</small></span></button>
        <button className="tool" onClick={() => setOpen('password')}><Icon name="lock" size={20} /><span><strong>Ganti kata sandi</strong><small>Perangkat lain ikut keluar</small></span></button>
        <button className="tool" onClick={() => setOpen('codes')}><Icon name="key" size={20} /><span><strong>Kode pemulihan</strong><small>Bila lupa kata sandi</small></span></button>
      </div>
      {open === 'pair' && <PairDialog onClose={() => setOpen(null)} />}
      {open === 'devices' && <DevicesDialog onClose={() => setOpen(null)} />}
      {open === 'password' && <PasswordDialog onClose={() => setOpen(null)} />}
      {open === 'codes' && <RecoveryDialog onClose={() => setOpen(null)} />}
    </>
  );
}

function QrSvg({ text, size = 220 }: { text: string; size?: number }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void import('qrcode-generator').then(({ default: qrcode }) => {
      const qr = qrcode(0, 'M');
      qr.addData(text);
      qr.make();
      const n = qr.getModuleCount();
      let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`;
      if (live) setSvg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" width="${size}" height="${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0f241a"/></svg>`);
    });
    return () => { live = false; };
  }, [text, size]);
  // eslint-disable-next-line react/no-danger -- SVG dibuat sendiri dari modul QR, bukan dari input pengguna mentah
  return svg ? <div className="qr" role="img" aria-label="Kode QR pemasangan" dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="qr skel" style={{ width: size, height: size }} />;
}

function PairDialog({ onClose }: { onClose: () => void }) {
  const auth = useStore((s) => s.auth)!;
  const [p, setP] = useState<{ code: string; expiresAt: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nowMs, setNow] = useState(Date.now());
  const make = async () => {
    setError(null);
    try {
      setP(await api.pairCreate(auth.server, auth.token));
    } catch (e) {
      setError(errMsg(e, 'Tidak bisa membuat kode. Periksa koneksi.'));
    }
  };
  useEffect(() => { void make(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const left = p ? Math.max(0, Math.round((p.expiresAt - nowMs) / 1000)) : 0;
  const url = p ? pairUrl(auth.server, p.code) : '';
  return (
    <Modal title="Tambah perangkat" onClose={onClose}>
      <div className="pair">
        {error ? <p className="form-error" role="alert">{error}</p> : p && left > 0 ? (
          <>
            <QrSvg text={url} />
            <p className="pair-code" aria-label={`Kode ${p.code.split('').join(' ')}`}>{fmtCode(p.code)}</p>
            <p className="muted small" role="timer">Berlaku {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')} lagi · sekali pakai</p>
          </>
        ) : p ? <p className="muted">Kode kedaluwarsa.</p> : <QrSvg text="" />}
        <ol className="steps small">
          <li>Di HP Android: buka Habitku › Pengaturan › Akun › <strong>Kode / QR</strong> › Pindai QR.</li>
          <li>Di komputer atau browser: pilih <strong>Kode / QR</strong>, lalu ketik kodenya. Bila memakai server sendiri, isi dulu alamatnya.</li>
          <li>Pindai dari dalam aplikasi. Kamera HP biasa hanya bisa dipakai bila servermu juga menyajikan versi web.</li>
        </ol>
        <div className="btn-row">
          <button className="btn ghost" onClick={() => void make()}><Icon name="sync" size={16} /> Kode baru</button>
          <button className="btn primary" onClick={onClose}>Selesai</button>
        </div>
      </div>
    </Modal>
  );
}

const PLATFORM_ICON: Record<Session['platform'], 'device' | 'laptop'> = { android: 'device', web: 'laptop', windows: 'laptop', linux: 'laptop' };

function DevicesDialog({ onClose }: { onClose: () => void }) {
  const auth = useStore((s) => s.auth)!;
  const [list, setList] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = async () => {
    try {
      setList((await api.sessions(auth.server, auth.token)).sessions);
    } catch (e) {
      setError(errMsg(e, 'Tidak bisa memuat daftar perangkat.'));
    }
  };
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const revoke = async (s: Session) => {
    try {
      await api.revokeSession(auth.server, auth.token, s.id);
      toast({ title: `${s.name} dikeluarkan`, icon: 'shield' });
      await load();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  const revokeOthers = async () => {
    try {
      const r = await api.revokeOthers(auth.server, auth.token);
      if (r.token) setState((s) => ({ auth: s.auth ? { ...s.auth, token: r.token! } : s.auth }));
      toast({ title: 'Semua perangkat lain dikeluarkan', icon: 'shield' });
      await load();
    } catch (e) {
      setError(errMsg(e));
    }
  };
  const others = list?.filter((s) => !s.current).length ?? 0;
  return (
    <Modal title="Perangkat yang masuk" onClose={onClose}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <ul className="device-list" aria-busy={!list}>
        {!list && !error && [0, 1, 2].map((i) => <li key={i} className="skeleton-row"><i className="skel round" /><i className="skel" /><i className="skel short" /></li>)}
        {list?.map((s) => (
          <li key={s.id}>
            <span className="dev-ic"><Icon name={PLATFORM_ICON[s.platform] ?? 'laptop'} size={20} /></span>
            <span className="grow">
              <strong>{s.name}</strong>
              <span className="muted small">{s.current ? 'Perangkat ini' : ago(s.lastSeen)} · masuk {new Date(s.createdAt).toLocaleDateString(LOCALE, { day: 'numeric', month: 'short' })}</span>
            </span>
            {s.current ? <span className="pill small">Ini</span> : <button className="btn ghost small danger-text" onClick={() => void revoke(s)} aria-label={`Keluarkan ${s.name}`}>Keluarkan</button>}
          </li>
        ))}
      </ul>
      <p className="muted small">Perangkat yang dikeluarkan berhenti tersinkron. Datanya di perangkat itu tidak dihapus.</p>
      <div className="btn-row">
        <button className="btn ghost danger-text" disabled={!others} onClick={() => void revokeOthers()}>Keluarkan semua yang lain</button>
        <button className="btn primary" onClick={onClose}>Tutup</button>
      </div>
    </Modal>
  );
}

function PasswordDialog({ onClose }: { onClose: () => void }) {
  const auth = useStore((s) => s.auth)!;
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== again) return setError('Konfirmasi kata sandi tidak sama.');
    if (next.length < 8) return setError('Kata sandi baru minimal 8 karakter.');
    setBusy(true);
    try {
      const r = await api.changePassword(auth.server, auth.token, cur, next);
      if (r.token) setState((s) => ({ auth: s.auth ? { ...s.auth, token: r.token! } : s.auth }));
      toast({ title: 'Kata sandi diganti', body: 'Perangkat lain perlu masuk lagi.', icon: 'lock' });
      onClose();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Ganti kata sandi" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <label className="field"><span>Kata sandi sekarang</span><input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" required /></label>
        <label className="field"><span>Kata sandi baru</span><input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <label className="field"><span>Ulangi kata sandi baru</span><input type="password" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" minLength={8} required /></label>
        <p className="muted small">Semua perangkat lain akan dikeluarkan. Perangkat ini tetap masuk.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row"><button type="button" className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Ganti'}</button></div>
      </form>
    </Modal>
  );
}

function RecoveryDialog({ onClose }: { onClose: () => void }) {
  const auth = useStore((s) => s.auth)!;
  const [remaining, setRemaining] = useState<number | null>(null);
  const [pw, setPw] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { void api.recoveryStatus(auth.server, auth.token).then((r) => setRemaining(r.remaining)).catch(() => setRemaining(-1)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const text = useMemo(() => (codes ? `Kode pemulihan Habitku\nAkun: ${auth.email}\nDibuat: ${new Date().toLocaleString(LOCALE)}\n\n${codes.join('\n')}\n\nSetiap kode hanya bisa dipakai sekali.\n` : ''), [codes, auth.email]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Disalin', icon: 'check' });
    } catch {
      toast({ title: 'Tidak bisa menyalin', body: 'Tulis kodenya secara manual.', icon: 'alert', tone: 'red' });
    }
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      setCodes((await api.recoveryCreate(auth.server, auth.token, pw)).codes);
      setError(null);
    } catch (err) {
      setError(errMsg(err));
    }
  };
  return (
    <Modal title="Kode pemulihan" onClose={onClose}>
      {codes ? (
        <>
          <p>Simpan kode ini di tempat aman (pengelola kata sandi atau dicetak). Kode lama sudah tidak berlaku.</p>
          <ul className="codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ul>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => void copy()}><Icon name="copy" size={16} /> Salin</button>
            <button className="btn ghost" onClick={() => void saveFile('habitku-kode-pemulihan.txt', new Blob([text], { type: 'text/plain' }), { title: 'Kode pemulihan' }).catch(() => toast({ title: 'File gagal disimpan', body: 'Salin kodenya sebagai gantinya.', icon: 'alert', tone: 'red' }))}><Icon name="download" size={16} /> Simpan file</button>
            <button className="btn primary" onClick={onClose}>Sudah saya simpan</button>
          </div>
        </>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="muted small">Server ini tidak mengirim email. Kode pemulihan adalah cara mengganti kata sandi bila lupa: 8 kode, masing-masing sekali pakai.</p>
          <p role="status">{remaining === null ? 'Memeriksa…' : remaining > 0 ? `Tersisa ${remaining} kode yang belum dipakai.` : remaining === 0 ? 'Belum ada kode pemulihan.' : ''}</p>
          <label className="field"><span>Kata sandi untuk konfirmasi</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" required /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="btn-row"><button type="button" className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary">{remaining ? 'Buat kode baru' : 'Buat kode'}</button></div>
        </form>
      )}
    </Modal>
  );
}
