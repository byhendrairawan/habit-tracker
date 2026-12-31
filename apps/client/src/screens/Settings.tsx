import { today } from '@habit/core';
import { LOCALE, fullDate, shortDate } from '../lib/format';
import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { LockSettingsDialog } from '../components/Lock';
import { AccountTools, AuthForm } from '../components/SettingsAccount';
import { BuddyCard } from '../components/Buddies';
import { DataCard } from '../components/SettingsData';
import { healthAvailable, healthStatus, openHealthSettings, pullHealth, requestHealth } from '../lib/health';
import { Logo } from '../components/Art';
import { RamadanDialog } from '../components/Ramadan';
import { SalatSettings } from '../components/Salat';
import { Glyph } from '../components/Glyph';
import { useLateAlarms } from '../components/ExactAlarm';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { Head } from '../components/Head';
import { SubTabs, useSubTab } from '../components/SubTabs';
import { ApiError, api } from '../lib/api';
import { currentRamadan } from '../lib/ramadan';
import { timesFor } from '../lib/salat';
import { desktopBridge, isNative, notificationPermission, notifyNow, platformName, requestNotificationPermission } from '../lib/platform';
import { type Accent, type FontStyle, type Look, type Settings as SettingsT, type TextSize, type Theme, actions, getState, useStore } from '../lib/store';
import { pendingCount, signOut, syncNow } from '../lib/sync';
import { toast } from '../lib/toast';
import { DEMO } from '../lib/demo';
import { APP_VERSION, applyUpdate, checkForUpdate, openNotificationSettings, setAutoUpdate, useUpdate } from '../lib/update';
import { type Lang, lang, setLang } from '../lib/i18n';

export { APP_VERSION };

function CardHead({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="card-head">
      <h2>{title}</h2>
      {sub && <p>{sub}</p>}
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

const FONTS: [FontStyle, string, string][] = [['modern', 'Modern', 'Judul Cormorant, isi Figtree'], ['serif', 'Serif', 'Judul Instrument Serif'], ['mudah', 'Mudah dibaca', 'Atkinson Hyperlegible']];

const LOOKS: [Look, string][] = [['tenang', 'Tenang'], ['ceria', 'Ceria']];

const ACCENTS: [Accent, string][] = [['evergreen', 'Evergreen'], ['terracotta', 'Terakota'], ['ocean', 'Samudra'], ['lavender', 'Lavender'], ['mono', 'Monokrom']];

const TABS = [
  { id: 'tampilan', label: 'Tampilan' },
  { id: 'akun', label: 'Akun' },
  { id: 'notifikasi', label: 'Notifikasi' },
  { id: 'cadangan', label: 'Cadangan' },
  { id: 'lainnya', label: 'Lainnya' },
] as const;
const TAB_IDS = TABS.map((x) => x.id);

export function Settings({ onShortcuts }: { onShortcuts: () => void }) {
  const settings = useStore((s) => s.settings);
  const auth = useStore((s) => s.auth);
  const salat = useStore((s) => Object.values(s.habits).some((h) => !h.deleted && !h.archived && (h.salat || h.role === 'puasa')));
  const ended = useStore((s) => s.ended);
  const sync = useStore((s) => s.sync);
  const pending = useStore(pendingCount);
  const update = useUpdate();
  const times = salat && settings.dayStart ? timesFor(settings, today()) : null;
  const earlySubuh = !!times && new Date(times.subuh).getHours() < settings.dayStart;
  const [tab, setTab] = useSubTab('pengaturan', TAB_IDS);
  const hasUpdate = update.status === 'available' || update.status === 'ready';
  // 'klasik' = nilai bawaan versi lama; sekarang tampil sama dengan Modern.
  const font = settings.fontStyle === 'klasik' ? 'modern' : settings.fontStyle;
  const [msg, setMsg] = useState<string | null>(null);
  const [perm, setPerm] = useState<string>('default');
  const [showDelete, setShowDelete] = useState(false);
  const [showLogout, setShowLogout] = useState(false);
  const [showLock, setShowLock] = useState(false);
  const [showRamadan, setShowRamadan] = useState(false);
  const ramadan = currentRamadan(settings.ramadan, today());

  useEffect(() => {
    // Izinnya diubah di luar aplikasi: periksa lagi begitu aplikasi terlihat.
    const check = () => void notificationPermission().then(setPerm).catch(() => setPerm('unsupported'));
    const onVis = () => document.visibilityState === 'visible' && check();
    check();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const [late, askExact] = useLateAlarms();
  const desk = desktopBridge();
  const [autostart, setAutostart] = useState<boolean | null>(null);
  useEffect(() => { void desk?.getAutostart?.().then(setAutostart).catch(() => undefined); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  /** Nyalakan setelan notifikasi; minta izin dulu bila perlu. */
  const setNotif = async (patch: Partial<SettingsT>, on: boolean) => {
    if (on) {
      const ok = await requestNotificationPermission();
      setPerm(await notificationPermission().catch(() => 'unsupported'));
      if (!ok) {
        setMsg('Notifikasi belum diizinkan. Ikuti langkah di bagian Notifikasi, lalu coba lagi.');
        return;
      }
    }
    actions.setSettings(patch);
  };

  const testNotif = async () => {
    if (!(await requestNotificationPermission())) return setMsg('Izin notifikasi belum diberikan.');
    await notifyNow('Notifikasi aktif', 'Pengingat kebiasaan akan muncul seperti ini.');
  };

  const updateLine =
    update.status === 'checking' ? 'Memeriksa…'
    : update.status === 'available' ? `Versi ${update.info.version} tersedia`
    : update.status === 'downloading' ? `Mengunduh versi ${update.info.version} · ${update.progress}%`
    : update.status === 'ready' ? `Versi ${update.info.version} siap. ${update.auto ? 'Dipasang sendiri saat aplikasi tidak dipakai.' : 'Tekan Pasang untuk memperbarui.'}`
    : update.status === 'installing' ? `Memasang versi ${update.info.version}…`
    : update.status === 'current' ? `Sudah versi terbaru · dicek ${new Date(update.checkedAt).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })}`
    : update.status === 'error' ? `Gagal memeriksa: ${update.message}`
    : update.status === 'unavailable' ? (DEMO ? 'Tidak tersedia di prototipe' : 'Atur alamat server di tab Akun untuk memeriksa pembaruan')
    : 'Belum diperiksa';

  return (
    <section className="screen settings">
      <Head title="Pengaturan" plain />
      {msg && <p className="notice" role="status"><Glyph name="bell" size={18} /> <span className="grow">{msg}</span> <button className="link" onClick={() => setMsg(null)}>Tutup</button></p>}

      <SubTabs label="Bagian pengaturan" tabs={TABS.map((x) => ({ ...x, dot: x.id === 'lainnya' && hasUpdate }))} value={tab} onPick={setTab} />
      <div className="settings-grid">
        {tab === 'tampilan' && (
          <>
        <div className="card">
          <fieldset className="field">
            <legend>Gaya tampilan</legend>
            <div className="look-pick">
              {LOOKS.map(([k, l]) => (
                <button key={k} className={`look-opt${settings.look === k ? ' on' : ''}`} data-look-sample={k} aria-pressed={settings.look === k} onClick={() => actions.setSettings({ look: k })}>
                  <span className="look-art" aria-hidden="true"><i /><i /><i /></span><strong>{l}</strong>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Tema</legend>
            <div className="segmented even">
              {([['system', 'Ikuti sistem'], ['light', 'Terang'], ['dark', 'Gelap']] as [Theme, string][]).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? 'on' : ''} aria-pressed={settings.theme === k} onClick={() => actions.setSettings({ theme: k })}>{l}</button>
              ))}
            </div>
          </fieldset>
          {settings.look !== 'ceria' && <fieldset className="field">
            <legend>Warna aksen</legend>
            <div className="accent-pick">
              {ACCENTS.map(([k, l]) => (
                <button key={k} className={`accent-opt${settings.accent === k ? ' on' : ''}`} data-accent-swatch={k} aria-pressed={settings.accent === k} onClick={() => actions.setSettings({ accent: k })}>
                  <i aria-hidden="true" /> {l}
                </button>
              ))}
            </div>
          </fieldset>}
          <fieldset className="field">
            <legend>Gaya huruf</legend>
            <div className="font-pick">
              {FONTS.map(([k, l, d]) => (
                <button key={k} className={`font-opt${font === k ? ' on' : ''}`} data-font-sample={k} aria-pressed={font === k} onClick={() => actions.setSettings({ fontStyle: k })}>
                  <span className="font-aa" aria-hidden="true">Aa</span><strong>{l}</strong><small>{k === 'modern' && settings.look === 'ceria' ? 'Poppins' : d}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field">
            <legend>Ukuran teks</legend>
            <div className="segmented even">
              {([['s', 'Kecil'], ['m', 'Normal'], ['l', 'Besar']] as [TextSize, string][]).map(([k, l]) => (
                <button key={k} className={settings.textSize === k ? 'on' : ''} aria-pressed={settings.textSize === k} onClick={() => actions.setSettings({ textSize: k })}>{l}</button>
              ))}
            </div>
            {isNative() && <small className="muted">Juga mengikuti ukuran huruf di pengaturan Android.</small>}
          </fieldset>
          <Row title="Hitam pekat (AMOLED)" sub="Latar hitam murni saat tema gelap, lebih hemat baterai di layar OLED">
            <input type="checkbox" className="toggle" aria-label="Hitam pekat (AMOLED)" checked={settings.amoled} onChange={(e) => actions.setSettings({ amoled: e.target.checked })} />
          </Row>
        </div>
        {/* Kartu kedua: di layar lebar berdampingan dengan kartu tampilan. */}
        <div className="card">
          <label className="field">
            <span>Nama panggilan</span>
            <input value={settings.name} maxLength={40} onChange={(e) => actions.setSettings({ name: e.target.value })} placeholder="mis. Hendra" />
          </label>
          <Row title="Bahasa" sub={lang === 'en' ? 'Bahasa untuk perangkat ini' : 'Language for this device'}>
            <select aria-label="Bahasa" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="id" lang="id">Indonesia</option>
              <option value="en" lang="en">English</option>
            </select>
          </Row>
          <Row title="Hari berganti jam" sub={earlySubuh ? `Di kotamu Subuh sudah masuk sebelum jam ${settings.dayStart}. Pilih jam yang lebih awal supaya tidak masuk hari sebelumnya.` : settings.dayStart ? `Centang sebelum jam ${settings.dayStart} pagi masih masuk hari sebelumnya` : 'Untuk yang sering tidur lewat tengah malam'}>
            <select aria-label="Hari berganti jam" value={settings.dayStart} onChange={(e) => actions.setSettings({ dayStart: Number(e.target.value) })}>
              {[0, 1, 2, 3, 4].map((h) => <option key={h} value={h}>{`0${h}.00`}</option>)}
            </select>
          </Row>
          <Row title="Kutipan Atomic Habits" sub="Satu kutipan atau gagasan per hari di layar Hari Ini">
            <input type="checkbox" className="toggle" aria-label="Kutipan Atomic Habits" checked={settings.quotes} onChange={(e) => actions.setSettings({ quotes: e.target.checked })} />
          </Row>
          <button className="btn ghost desktop-only" onClick={onShortcuts}>Pintasan keyboard</button>
        </div>
          </>
        )}
        {tab === 'akun' && (
        <div className="card">
          <CardHead title="Akun & sinkronisasi" sub="Satu akun untuk HP, tablet, dan komputer" />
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
                  : sync.lastSyncAt ? `Tersinkron ${new Date(sync.lastSyncAt).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })}` : 'Belum sinkron'}
                {pending > 0 && <span className="pill small">{pending} menunggu</span>}
              </p>
              <div className="btn-row">
                <button className="btn primary" onClick={() => void syncNow()} disabled={sync.status === 'syncing'}><Icon name="sync" size={16} /> Sinkronkan</button>
                <button className="btn ghost" onClick={() => setShowLogout(true)}>Keluar</button>
                <button className="btn ghost danger-text" onClick={() => setShowDelete(true)}>Hapus akun</button>
              </div>
              <AccountTools />
            </>
          ) : (
            <>
              {ended && <p className="notice"><span className="grow">Sesi akun berakhir. Masuk lagi agar catatan di perangkat ini tersinkron.</span></p>}
              <AuthForm defaultServer={ended?.server ?? settings.server} defaultEmail={ended?.email} />
            </>
          )}
        </div>
        )}
        {tab === 'akun' && auth && !DEMO && <BuddyCard />}
        {tab === 'notifikasi' && (
        <div className="card">
          <CardHead title="Notifikasi" sub={perm === 'unsupported' ? 'Tidak didukung di perangkat ini' : undefined} />
          {perm === 'denied' && (
            <div className="perm-help">
              <p><strong>Notifikasi belum diizinkan.</strong> {isNative()
                ? 'Buka pengaturan Android, izinkan notifikasi untuk Habitku, lalu kembali ke sini.'
                : desk ? 'Buka pengaturan notifikasi di komputer ini, izinkan Habitku, lalu buka lagi aplikasinya.'
                : 'Buka info situs di samping alamat browser, izinkan notifikasi, lalu muat ulang halaman ini.'}</p>
              {isNative() && <button className="btn small" onClick={() => void openNotificationSettings().catch((e: Error) => setMsg(e.message))}>Buka pengaturan</button>}
            </div>
          )}
          <Row title="Pengingat kebiasaan" sub="Pada jam yang diatur di setiap kebiasaan">
            <input type="checkbox" className="toggle" aria-label="Pengingat kebiasaan" checked={settings.reminders} onChange={(e) => void setNotif({ reminders: e.target.checked }, e.target.checked)} />
          </Row>
          <Row title="Ringkasan harian" sub="Sisa kebiasaan yang belum dicentang">
            <input type="time" aria-label="Jam ringkasan" value={settings.summaryTime} disabled={!settings.dailySummary} onChange={(e) => e.target.value && actions.setSettings({ summaryTime: e.target.value })} />
            <input type="checkbox" className="toggle" aria-label="Ringkasan harian" checked={settings.dailySummary} onChange={(e) => void setNotif({ dailySummary: e.target.checked }, e.target.checked)} />
          </Row>
          {late && (
            <Row title="Alarm tepat waktu" sub="Belum diizinkan Android, jadi pengingat bisa terlambat">
              <button className="btn ghost small" onClick={() => void askExact()}>Izinkan</button>
            </Row>
          )}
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
          <button className="btn ghost" onClick={() => void testNotif()} disabled={perm === 'unsupported'}>Kirim notifikasi uji</button>
        </div>
        )}
        {tab === 'notifikasi' && (salat || !!settings.ramadan) && (
        <div className="card">
          <CardHead title="Jadwal salat" sub="Dipakai kebiasaan salat dan mode Ramadan" />
          <SalatSettings />
        </div>
        )}
        {tab === 'cadangan' && <DataCard CardHead={CardHead} />}
        {tab === 'lainnya' && (
          <>
        <div className="card">
          <CardHead title="Keamanan & kesehatan" />
          <Row title="Kunci aplikasi" sub={settings.lock ? `Aktif · ${settings.lock.biometric ? 'PIN atau biometrik' : 'PIN'}${settings.lock.code ? '' : ' · belum ada kode pemulihan'}` : 'Minta PIN saat aplikasi dibuka'}>
            <button className="btn ghost small" onClick={() => setShowLock(true)}><Icon name="lock" size={16} /> {settings.lock ? 'Atur' : 'Aktifkan'}</button>
          </Row>
          {healthAvailable() && <HealthRow />}
          {!healthAvailable() && <p className="muted small">Check-in otomatis dari langkah, tidur, dan olahraga tersedia di aplikasi Android lewat Health Connect.</p>}
        </div>
        <div className="card">
          <Row title="Mode Ramadan" sub={ramadan ? `${shortDate(ramadan.start)} sampai ${fullDate(ramadan.end)}` : 'Puasa, tarawih, khatam, serta pengingat sahur dan berbuka'}>
            <button className="btn ghost small" onClick={() => setShowRamadan(true)}>{ramadan ? 'Atur' : 'Siapkan'}</button>
          </Row>
        </div>
        <div className="card">
          <div className="about">
            <Logo size={40} />
            <div className="grow">
              <strong>Habitku</strong>
              <p className="muted small">Versi {APP_VERSION} untuk {platformName()}</p>
            </div>
          </div>
          <Row title="Pembaruan" sub={<span role="status">{updateLine}</span>}>
            {update.status === 'available' ? (
              <button className="btn primary" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> {platformName() === 'Web' ? 'Muat ulang' : 'Unduh'}</button>
            ) : update.status === 'ready' ? (
              <button className="btn primary" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> Pasang</button>
            ) : (
              <button className="btn ghost" onClick={() => void checkForUpdate()} disabled={['checking', 'downloading', 'installing'].includes(update.status)}><Icon name="sync" size={16} /> Periksa pembaruan</button>
            )}
          </Row>
          <Row title="Perbarui otomatis" sub={platformName() === 'Web' ? 'Diperiksa saat dibuka dan setiap 6 jam' : 'Diunduh di latar belakang, lalu dipasang saat aplikasi tidak dipakai'}>
            <input type="checkbox" className="toggle" aria-label="Perbarui otomatis" checked={settings.updateCheck} onChange={(e) => { actions.setSettings({ updateCheck: e.target.checked }); setAutoUpdate(e.target.checked); }} />
          </Row>
          {update.status === 'available' && update.info.notes && <p className="notice small"><Glyph name="star" size={18} /> {update.info.notes}</p>}
        </div>
          </>
        )}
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
      {showRamadan && <RamadanDialog onClose={() => setShowRamadan(false)} />}
      {showLock && <LockSettingsDialog onClose={() => setShowLock(false)} />}
      {showDelete && auth && <DeleteAccount onClose={() => setShowDelete(false)} onDone={() => { setShowDelete(false); signOut(false); setMsg('Akun dan data di server telah dihapus. Data lokal tetap ada di perangkat ini.'); }} />}
    </section>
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

/** Status Health Connect + tombol izin / tarik sekarang. */
function HealthRow() {
  const habits = useStore((s) => Object.values(s.habits).filter((h) => h.health && !h.deleted).length);
  const [st, setSt] = useState<'ok' | 'missing' | 'unsupported' | null>(null);
  useEffect(() => { void healthStatus().then(setSt); }, []);
  const pull = async () => {
    const used = [...new Set(Object.values(getState().habits).filter((h) => h.health && !h.deleted).map((h) => h.health!))];
    if (used.length) await requestHealth(used);
    const n = await pullHealth(true);
    toast({ title: n ? `${n} check-in diperbarui dari Health Connect` : 'Sudah terbaru', icon: 'heart' });
  };
  return (
    <Row title="Health Connect" sub={st === 'unsupported' ? 'Tidak didukung di HP ini' : st === 'missing' ? 'Pasang Health Connect dari Play Store' : habits ? `${habits} kebiasaan tercentang otomatis` : 'Hubungkan kebiasaan lewat formulir kebiasaan'}>
      {st === 'ok' && habits > 0 && <button className="btn ghost small" onClick={() => void pull()}><Icon name="sync" size={16} /> Tarik</button>}
      {st !== 'unsupported' && <button className="btn ghost small" onClick={() => void openHealthSettings()}>{st === 'missing' ? 'Pasang' : 'Izin'}</button>}
    </Row>
  );
}
