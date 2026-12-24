import { type FormEvent, useEffect, useRef, useState } from 'react';
import { biometricAvailable, forgetPin, makeLock, unlockWithBiometric, unlockWithPin, validPin, waitLeft } from '../lib/lock';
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
        <h1 className="lock-title">{name ? `Hai, ${name}` : 'Habit Tracker'}</h1>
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
      {forgot && (
        <Modal title="Lupa PIN" onClose={() => setForgot(false)}>
          <p>Demi keamanan, PIN tidak bisa dipulihkan. Kamu bisa menghapus data di perangkat ini dan keluar dari akun.</p>
          <p className="muted small">Bila memakai sinkronisasi, data tetap aman di server: masuk lagi dengan email dan kata sandi untuk mengambilnya.</p>
          <div className="btn-row">
            <button className="btn ghost" onClick={() => setForgot(false)}>Batal</button>
            <button className="btn danger" onClick={() => forgetPin(true)}>Hapus data lokal & buka</button>
          </div>
        </Modal>
      )}
    </div>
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
  useEffect(() => { void biometricAvailable().then(setBioOk); }, []);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!lock || pin) {
      if (!validPin(pin)) return setError('PIN 4–8 angka.');
      if (pin !== again) return setError('PIN tidak sama.');
    }
    setBusy(true);
    try {
      const next = pin ? await makeLock(pin, after, bio && bioOk) : { ...lock!, after, biometric: bio && bioOk };
      actions.setSettings({ lock: next });
      toast({ title: lock ? 'Kunci diperbarui' : 'Kunci aplikasi aktif', icon: 'lock' });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title={lock ? 'Kunci aplikasi' : 'Aktifkan kunci aplikasi'} onClose={onClose}>
      <form className="form" onSubmit={save}>
        <p className="muted small">PIN hanya tersimpan di perangkat ini (dalam bentuk hash) dan tidak ikut sinkron.</p>
        <label className="field"><span>{lock ? 'PIN baru (kosongkan bila tetap)' : 'PIN (4–8 angka)'}</span><input type="password" inputMode="numeric" autoComplete="new-password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 8))} /></label>
        {(pin || !lock) && <label className="field"><span>Ulangi PIN</span><input type="password" inputMode="numeric" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value.replace(/\D/g, '').slice(0, 8))} /></label>}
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
