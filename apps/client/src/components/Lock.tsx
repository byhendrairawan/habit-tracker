import { type FormEvent, useEffect, useRef, useState } from 'react';
import { locationLabel } from '../lib/backup';
import { LOCALE } from '../lib/format';
import { saveFile } from '../lib/files';
import { biometricAvailable, eraseDevice, makeLock, openApp, unlockWithBiometric, unlockWithPin, validPin, verifyBiometric, verifyCode, verifyPassword, waitLeft } from '../lib/lock';
import { newCode } from '../lib/seal';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Logo } from './Art';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Layar kunci penuh: menutupi isi aplikasi sampai PIN/biometrik benar. */
export function LockScreen() {
  const lock = useStore((s) => s.settings.lock);
  const name = useStore((s) => s.settings.name);
  const [pin, setPin] = useState('');
  const [wait, setWait] = useState(waitLeft);
  const [error, setError] = useState<string | null>(wait ? 'Terlalu banyak percobaan. Tunggu sebentar.' : null);
  const [forgot, setForgot] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (lock?.biometric) void unlockWithBiometric();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!wait) return;
    const t = setInterval(() => {
      const left = waitLeft();
      setWait(left);
      if (!left) {
        setError(null);
        input.current?.focus();
      }
    }, 500);
    return () => clearInterval(t);
  }, [wait]);

  const checking = useRef(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    // Enter dua kali cepat: PIN yang sama jangan dihitung sebagai dua percobaan salah.
    if (!pin || checking.current) return;
    checking.current = true;
    const r = await unlockWithPin(pin).finally(() => { checking.current = false; });
    setPin('');
    if (r === 'wrong') setError('PIN salah');
    if (r === 'wait') {
      setWait(waitLeft());
      setError('Terlalu banyak percobaan. Tunggu sebentar.');
    }
  };

  const press = (d: string) => {
    if (wait) return;
    setError(null);
    setPin((p) => (p.length < 8 ? p + d : p));
  };
  // Kirim otomatis saat panjang PIN sama dengan yang disimpan tidak bisa diketahui (hanya hash), jadi pakai tombol OK.

  return (
    <div className="lock-screen" role="dialog" aria-modal="true" aria-label="Aplikasi terkunci">
      <form className="lock-card" onSubmit={submit}>
        <Logo size={56} />
        <h1 className="lock-title">{name ? `Hai, ${name}` : 'Habitku'}</h1>
        <p className="muted">Masukkan PIN untuk membuka</p>
        <input
          ref={input}
          className="pin-input"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-label="PIN"
          maxLength={8}
          value={pin}
          disabled={!!wait}
          autoFocus
          onChange={(e) => { setError(null); setPin(e.target.value.replace(/\D/g, '').slice(0, 8)); }}
        />
        <div className="pin-dots" aria-hidden="true">{Array.from({ length: Math.max(4, pin.length) }, (_, i) => <i key={i} className={i < pin.length ? 'on' : ''} />)}</div>
        <p className="form-error lock-error" role="alert">{error ? `${error}${wait ? ` (${Math.ceil(wait / 1000)} detik)` : ''}` : '\u00a0'}</p>
        <div className="keypad">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button type="button" key={d} onClick={() => press(d)} disabled={!!wait}>{d}</button>)}
          {lock?.biometric ? (
            <button type="button" aria-label="Buka dengan biometrik" onClick={() => void unlockWithBiometric()}><Icon name="fingerprint" size={24} /></button>
          ) : <span />}
          <button type="button" onClick={() => press('0')} disabled={!!wait}>0</button>
          <button type="button" aria-label="Hapus angka" onClick={() => setPin((p) => p.slice(0, -1))}><Icon name="left" size={22} /></button>
        </div>
        <button className="btn primary block" disabled={!pin || !!wait}>Buka</button>
        <button type="button" className="link" onClick={() => setForgot(true)}>Lupa PIN?</button>
      </form>
      {forgot && <ForgotPin onClose={() => setForgot(false)} />}
    </div>
  );
}

/** Kolom PIN dan ulangannya. */
function PinFields({ pin, again, setPin, setAgain, label, optional }: { pin: string; again: string; setPin: (s: string) => void; setAgain: (s: string) => void; label: string; optional?: boolean }) {
  const digits = (s: string) => s.replace(/\D/g, '').slice(0, 8);
  return (
    <>
      <label className="field"><span>{label}</span><input type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(digits(e.target.value))} /></label>
      {(pin || !optional) && <label className="field"><span>Ulangi PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(digits(e.target.value))} /></label>}
    </>
  );
}
const pinError = (pin: string, again: string) => (!validPin(pin) ? 'PIN 4–8 angka.' : pin !== again ? 'PIN tidak sama.' : null);

/** Kode pemulihan PIN, ditampilkan satu kali. */
function CodeView({ code }: { code: string }) {
  const save = () => {
    const text = `Kode pemulihan PIN Habitku\nDibuat: ${new Date().toLocaleString(LOCALE)}\n\n${code}\n\nDipakai di layar kunci lewat "Lupa PIN?", hanya untuk perangkat ini.\n`;
    saveFile('kode-pemulihan-pin.txt', new Blob([text], { type: 'text/plain' }), { title: 'Kode pemulihan PIN' })
      .catch(() => toast({ title: 'Gagal menyimpan', icon: 'alert', tone: 'red' }));
  };
  return (
    <div className="form">
      <p>Catat kode ini di tempat lain, bukan di perangkat ini. Bila lupa PIN, kode ini membuka aplikasi tanpa menghapus data.</p>
      <ul className="codes"><li><code>{code}</code></li></ul>
      <p className="muted small">Kode tidak ditampilkan lagi setelah ini, tetapi bisa dibuat ulang di Pengaturan.</p>
      <button type="button" className="btn ghost" onClick={save}><Icon name="download" size={16} /> Simpan ke file</button>
    </div>
  );
}

type Step = 'menu' | 'password' | 'code' | 'new' | 'show' | 'erase';

/** Lupa PIN: pemilik yang bisa membuktikan diri membuat PIN baru tanpa kehilangan data; selain itu perangkat dikosongkan. */
function ForgotPin({ onClose }: { onClose: () => void }) {
  const lock = useStore((s) => s.settings.lock);
  const auth = useStore((s) => s.auth);
  const [step, setStep] = useState<Step>('menu');
  const [text, setText] = useState('');
  const [again, setAgain] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const go = (s: Step) => { setStep(s); setText(''); setAgain(''); setError(null); };

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (step === 'password') return (await verifyPassword(text)) ? go('new') : setError('Kata sandi salah');
      if (step === 'code') return (await verifyCode(text)) ? go('new') : setError('Kode tidak cocok');
      const bad = pinError(text, again);
      if (bad) return setError(bad);
      // Kode lama mungkin yang baru saja dipakai: buat yang baru sekalian.
      const c = await newCode();
      actions.setSettings({ lock: await makeLock(text, lock?.after ?? 60, lock?.biometric ?? false, c.saved) });
      setCode(c.text);
      go('show');
    });
  };
  const erase = () => void run(async () => {
    await eraseDevice();
    toast({ title: 'Perangkat dikosongkan', body: 'Catatan lama tersimpan terkunci. Buka lewat Pengaturan, Cadangan, dengan PIN lama atau kode pemulihannya.', icon: 'lock', ttl: 12_000 });
  });
  const back = <button type="button" className="btn ghost" onClick={() => go('menu')} disabled={busy}>Kembali</button>;
  const err = error && <p className="form-error" role="alert">{error}</p>;

  // Setelah PIN baru tersimpan, menutup dialog berarti selesai.
  return (
    <Modal title={step === 'new' ? 'Buat PIN baru' : step === 'show' ? 'Kode pemulihan PIN' : step === 'erase' ? 'Kosongkan perangkat?' : 'Lupa PIN'} onClose={step === 'show' ? openApp : busy ? () => undefined : onClose}>
      {step === 'menu' && (
        <div className="form">
          <p>Buktikan bahwa ini kamu, lalu buat PIN baru. Data tidak dihapus.</p>
          <div className="tool-grid">
            {lock?.biometric && <button className="tool" onClick={() => void verifyBiometric().then((ok) => ok && go('new'))}><Icon name="fingerprint" size={20} /><span><strong>Sidik jari atau wajah</strong><small>Yang terdaftar di HP ini</small></span></button>}
            {auth && <button className="tool" onClick={() => go('password')}><Icon name="cloud" size={20} /><span><strong>Kata sandi akun</strong><small>Perlu internet</small></span></button>}
            {lock?.code && <button className="tool" onClick={() => go('code')}><Icon name="key" size={20} /><span><strong>Kode pemulihan PIN</strong><small>Dibuat saat kunci diaktifkan</small></span></button>}
            <button className="tool" onClick={() => go('erase')}><Icon name="trash" size={20} /><span><strong>Kosongkan perangkat</strong><small>Bila tidak punya cara lain</small></span></button>
          </div>
        </div>
      )}
      {(step === 'password' || step === 'code' || step === 'new') && (
        <form className="form" onSubmit={submit}>
          {step === 'password' && <label className="field"><span>Kata sandi untuk {auth?.email}</span><input type="password" autoComplete="current-password" autoFocus value={text} onChange={(e) => setText(e.target.value)} /></label>}
          {step === 'code' && <label className="field"><span>Kode pemulihan PIN</span><input autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus placeholder="XXXXX-XXXXX" value={text} onChange={(e) => setText(e.target.value)} /></label>}
          {step === 'new' && <PinFields pin={text} again={again} setPin={setText} setAgain={setAgain} label="PIN baru (4–8 angka)" />}
          {err}
          <div className="btn-row">
            {back}
            <span className="spacer" />
            <button className="btn primary" disabled={busy || !text}>{busy ? 'Memeriksa…' : step === 'new' ? 'Simpan PIN' : 'Lanjut'}</button>
          </div>
        </form>
      )}
      {step === 'show' && (
        <div className="form">
          <CodeView code={code} />
          <div className="btn-row"><span className="spacer" /><button className="btn primary" onClick={openApp}>Buka aplikasi</button></div>
        </div>
      )}
      {step === 'erase' && (
        <div className="form">
          <p>Semua catatan dihapus dari aplikasi di perangkat ini{auth ? ' dan akunmu dikeluarkan' : ''}.</p>
          <p className="muted small">Salinan terakhir dan semua cadangan di perangkat ini dikunci. Kamu masih bisa memulihkannya bila nanti ingat PIN lama{lock?.code ? ' atau menemukan kode pemulihannya' : ''}. {auth ? 'Data yang sudah tersinkron juga bisa diambil lagi dengan masuk ke akun.' : 'Tanpa itu, catatan lama tidak bisa dibuka oleh siapa pun.'}</p>
          {err}
          <div className="btn-row">
            {back}
            <button className="btn danger" onClick={erase} disabled={busy}>{busy ? 'Mengunci cadangan…' : 'Kosongkan perangkat'}</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

const AFTER: [number, string][] = [[0, 'Langsung'], [60, '1 menit'], [300, '5 menit'], [900, '15 menit']];

/** Atur / ubah / matikan kunci aplikasi. */
export function LockSettingsDialog({ onClose }: { onClose: () => void }) {
  const lock = useStore((s) => s.settings.lock);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [after, setAfter] = useState(lock?.after ?? 60);
  const [bio, setBio] = useState(lock?.biometric ?? false);
  const [bioOk, setBioOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState('');
  useEffect(() => { void biometricAvailable().then(setBioOk); }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!lock || pin) {
      const bad = pinError(pin, again);
      if (bad) return setError(bad);
    }
    setBusy(true);
    try {
      const fresh = lock?.code ? null : await newCode();
      const saved = fresh?.saved ?? lock?.code;
      const next = pin ? await makeLock(pin, after, bio && bioOk, saved) : { ...lock!, after, biometric: bio && bioOk, code: saved };
      actions.setSettings({ lock: next });
      toast({ title: lock ? 'Kunci diperbarui' : 'Kunci aplikasi aktif', icon: 'lock' });
      if (fresh) setCode(fresh.text);
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  const renew = async () => {
    setBusy(true);
    try {
      const c = await newCode();
      actions.setSettings({ lock: { ...lock!, code: c.saved } });
      setCode(c.text);
    } finally {
      setBusy(false);
    }
  };

  if (code) return (
    <Modal title="Kode pemulihan PIN" onClose={onClose}>
      <div className="form">
        <CodeView code={code} />
        <div className="btn-row"><span className="spacer" /><button className="btn primary" onClick={onClose}>Sudah saya catat</button></div>
      </div>
    </Modal>
  );
  return (
    <Modal title={lock ? 'Kunci aplikasi' : 'Aktifkan kunci aplikasi'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="muted small">PIN hanya tersimpan di perangkat ini (dalam bentuk hash) dan tidak ikut sinkron. Kunci ini menutup aplikasi, bukan file cadangan di {locationLabel()}.</p>
        <PinFields pin={pin} again={again} setPin={setPin} setAgain={setAgain} label={lock ? 'PIN baru (kosongkan bila tetap)' : 'PIN (4–8 angka)'} optional={!!lock} />
        <fieldset className="field">
          <legend>Kunci lagi setelah ditinggal</legend>
          <div className="segmented small">
            {AFTER.map(([v, l]) => <button type="button" key={v} className={after === v ? 'on' : ''} aria-pressed={after === v} onClick={() => setAfter(v)}>{l}</button>)}
          </div>
        </fieldset>
        {bioOk && (
          <label className="setting-row">
            <div><strong>Sidik jari / wajah</strong><span>Buka tanpa mengetik PIN</span></div>
            <input type="checkbox" className="toggle" checked={bio} onChange={(e) => setBio(e.target.checked)} />
          </label>
        )}
        {lock && (
          <div className="setting-row">
            <div><strong>Kode pemulihan PIN</strong><span>{lock.code ? 'Sudah dibuat. Kode baru menggantikan yang lama.' : 'Belum ada. Buat supaya data aman bila lupa PIN.'}</span></div>
            <button type="button" className="btn ghost small" onClick={() => void renew()} disabled={busy}>{lock.code ? 'Buat ulang' : 'Buat'}</button>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="btn-row">
          {lock && <button type="button" className="btn ghost danger-text" onClick={() => { actions.setSettings({ lock: null }); toast({ title: 'Kunci aplikasi dimatikan', icon: 'lock' }); onClose(); }}>Matikan kunci</button>}
          <span className="spacer" />
          <button type="button" className="btn ghost" onClick={onClose}>Batal</button>
          <button className="btn primary" disabled={busy}>{busy ? 'Menyimpan…' : 'Simpan'}</button>
        </div>
      </form>
    </Modal>
  );
}
