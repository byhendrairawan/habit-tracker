import { HEALTH_INFO, type HealthSource, today } from '@habit/core';
import { LOCALE, fullDate, shortDate } from '../lib/format';
import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import { LockSettingsDialog } from '../components/Lock';
import { AccountTools, AuthForm } from '../components/SettingsAccount';
import { BuddyCard } from '../components/Buddies';
import { DataCard } from '../components/SettingsData';
import { CONNECT_SOURCES, type HealthAccess, type HealthState, checkHealth, connectHealth, healthAvailable, healthStatus, openHealthSettings, openHealthStore, pullHealth, usedSources } from '../lib/health';
import { Logo } from '../components/Art';
import { RamadanDialog } from '../components/Ramadan';
import { SalatSettings } from '../components/Salat';
import { Glyph } from '../components/Glyph';
import { useLateAlarms } from '../components/ExactAlarm';
import { Icon } from '../components/Icon';
import { Modal } from '../components/Modal';
import { Head } from '../components/Head';
import { SubTabs, useSubTab } from '../components/SubTabs';
import { SETTINGS_INDEX, type SettingEntry, SettingsSearch, type SettingsTab } from '../components/SettingsSearch';
import { ApiError, api } from '../lib/api';
import { currentRamadan } from '../lib/ramadan';
import { timesFor } from '../lib/salat';
import { hijriText } from '../lib/hijri';
import { desktopBridge, isNative, notificationPermission, notifyNow, platformName, requestNotificationPermission } from '../lib/platform';
import { type Accent, type FontStyle, type Look, type Settings as SettingsT, type TextSize, type Theme, actions, getState, useStore } from '../lib/store';
import { pendingCount, signOut, syncNow } from '../lib/sync';
import { toast } from '../lib/toast';
import { DEMO } from '../lib/demo';
import { APP_VERSION, applyUpdate, checkForUpdate, openNotificationSettings, setAutoUpdate, useUpdate } from '../lib/update';
import { type Lang, lang, setLang, tr } from '../lib/i18n';

export { APP_VERSION };

function CardHead({ title, sub, icon, aside }: { title: string; sub?: string; icon?: string; aside?: ReactNode }) {
  return (
    <div className="card-head">
      {icon && <span className="ch-ico" aria-hidden="true"><Icon name={icon} size={18} /></span>}
      <div className="grow"><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
      {aside}
    </div>
  );
}

/** Satu baris pengaturan: judul dan keterangan di kiri, kontrol di kanan. `id` dipakai kotak cari untuk menuju ke baris ini. */
function Row({ title, sub, children, id }: { title: string; sub?: ReactNode; children: ReactNode; id?: string }) {
  return (
    <div className="setting-row" data-set={id}>
      <div><strong>{title}</strong>{sub && <span>{sub}</span>}</div>
      <div className="sr-ctl">{children}</div>
    </div>
  );
}

const FONTS: [FontStyle, string, string][] = [['modern', 'Modern', 'Judul Cormorant, isi Figtree'], ['serif', 'Serif', 'Judul Instrument Serif'], ['mudah', 'Mudah dibaca', 'Atkinson Hyperlegible']];

const LOOKS: [Look, string][] = [['tenang', 'Tenang'], ['ceria', 'Ceria']];

const ACCENTS: [Accent, string][] = [['evergreen', 'Evergreen'], ['terracotta', 'Terakota'], ['ocean', 'Samudra'], ['lavender', 'Lavender'], ['mono', 'Monokrom']];

const TABS: { id: SettingsTab; label: string; icon: string; desc: string }[] = [
  { id: 'tampilan', label: 'Tampilan', icon: 'palette', desc: 'Tema, huruf, dan bahasa' },
  { id: 'akun', label: 'Akun', icon: 'user', desc: 'Masuk, sinkron, dan perangkat' },
  { id: 'notifikasi', label: 'Notifikasi', icon: 'bell', desc: 'Pengingat, ringkasan, dan suara' },
  { id: 'cadangan', label: 'Cadangan', icon: 'archive', desc: 'Cadangan, ekspor, dan impor' },
  { id: 'lainnya', label: 'Lainnya', icon: 'info', desc: 'Keamanan, Ramadan, dan pembaruan' },
];
const TAB_IDS = TABS.map((x) => x.id);
const tabLabel = (t: SettingsTab) => TABS.find((x) => x.id === t)!.label;

/** Status izin notifikasi untuk lencana di kepala kartu. */
const PERM: Record<string, [string, string]> = {
  granted: ['Diizinkan', 'ok'], denied: ['Belum diizinkan', 'warn'], default: ['Belum diminta', 'idle'],
};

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
  const hijriNow = hijriText(today(), settings.hijriAdjust);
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

  const has = useMemo(() => new Set([
    ...(matchMedia?.('(min-width: 760px)').matches ? ['pointer'] : []),
    ...(auth && !DEMO ? ['auth'] : []),
    ...(desk?.setAutostart ? ['autostart'] : []),
    ...(salat || settings.ramadan ? ['salat'] : []),
  ]), [auth, salat, settings.ramadan]); // eslint-disable-line react-hooks/exhaustive-deps
  const entries = useMemo(() => SETTINGS_INDEX.filter((e) => !e.when || has.has(e.when)), [has]);
  /** Dari kotak cari: buka bagiannya, gulir ke pengaturannya, sorot sebentar, dan pindahkan fokus ke kontrolnya. */
  const goTo = useCallback((e: SettingEntry) => {
    setTab(e.tab);
    const find = (n = 0) => {
      const el = document.querySelector<HTMLElement>(`[data-set="${e.key}"]`);
      if (!el) return void (n < 10 && setTimeout(() => find(n + 1), 50));
      const still = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      el.scrollIntoView?.({ block: 'center', behavior: still ? 'auto' : 'smooth' });
      el.querySelector<HTMLElement>('input:not([type=hidden]), select, button')?.focus({ preventScroll: true });
      el.classList.remove('set-flash');
      void el.offsetWidth;
      el.classList.add('set-flash');
      setTimeout(() => el.classList.remove('set-flash'), 1800);
    };
    requestAnimationFrame(() => find());
  }, [setTab]);
  const current = TABS.find((x) => x.id === tab)!;
  const permTag = PERM[perm];

  return (
    <section className="screen settings">
      <Head title="Pengaturan" plain />
      {msg && <p className="notice" role="status"><Glyph name="bell" size={18} /> <span className="grow">{msg}</span> <button className="link" onClick={() => setMsg(null)}>Tutup</button></p>}

      <SubTabs
        label="Bagian pengaturan" className="set-nav" value={tab} onPick={setTab}
        tabs={TABS.map((x) => ({ ...x, icon: <Icon name={x.icon} size={18} />, dot: x.id === 'lainnya' && hasUpdate }))}
      />
      <div className="set-pane">
        <header className="set-head">
          <div className="set-title">
            <h2>{current.label}</h2>
            <p>{current.desc}</p>
          </div>
          <SettingsSearch entries={entries} tabLabel={tabLabel} onGo={goTo} />
        </header>
      <div className="settings-grid">
        {tab === 'tampilan' && (
          <>
        <div className="card">
          <CardHead icon="palette" title="Tema & gaya" sub="Warna dan huruf untuk perangkat ini" />
          <fieldset className="field" data-set="look">
            <legend>Gaya tampilan</legend>
            <div className="look-pick">
              {LOOKS.map(([k, l]) => (
                <button key={k} className={`look-opt${settings.look === k ? ' on' : ''}`} data-look-sample={k} aria-pressed={settings.look === k} onClick={() => actions.setSettings({ look: k })}>
                  <span className="look-art" aria-hidden="true"><i /><i /><i /></span><strong>{l}</strong>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field" data-set="theme">
            <legend>Tema</legend>
            <div className="segmented even">
              {([['system', 'Ikuti sistem'], ['light', 'Terang'], ['dark', 'Gelap']] as [Theme, string][]).map(([k, l]) => (
                <button key={k} className={settings.theme === k ? 'on' : ''} aria-pressed={settings.theme === k} onClick={() => actions.setSettings({ theme: k })}>{l}</button>
              ))}
            </div>
          </fieldset>
          {settings.look !== 'ceria' && <fieldset className="field" data-set="accent">
            <legend>Warna aksen</legend>
            <div className="accent-pick">
              {ACCENTS.map(([k, l]) => (
                <button key={k} className={`accent-opt${settings.accent === k ? ' on' : ''}`} data-accent-swatch={k} aria-pressed={settings.accent === k} onClick={() => actions.setSettings({ accent: k })}>
                  <i aria-hidden="true" /> {l}
                </button>
              ))}
            </div>
          </fieldset>}
          <fieldset className="field" data-set="font">
            <legend>Gaya huruf</legend>
            <div className="font-pick">
              {FONTS.map(([k, l, d]) => (
                <button key={k} className={`font-opt${font === k ? ' on' : ''}`} data-font-sample={k} aria-pressed={font === k} onClick={() => actions.setSettings({ fontStyle: k })}>
                  <span className="font-aa" aria-hidden="true">Aa</span><strong>{l}</strong><small>{k === 'modern' && settings.look === 'ceria' ? 'Poppins' : d}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset className="field" data-set="size">
            <legend>Ukuran teks</legend>
            <div className="segmented even">
              {([['s', 'Kecil'], ['m', 'Normal'], ['l', 'Besar']] as [TextSize, string][]).map(([k, l]) => (
                <button key={k} className={settings.textSize === k ? 'on' : ''} aria-pressed={settings.textSize === k} onClick={() => actions.setSettings({ textSize: k })}>{l}</button>
              ))}
            </div>
            {isNative() && <small className="muted">Juga mengikuti ukuran huruf di pengaturan Android.</small>}
          </fieldset>
          <Row id="amoled" title="Hitam pekat (AMOLED)" sub="Latar hitam murni saat tema gelap, lebih hemat baterai di layar OLED">
            <input type="checkbox" className="toggle" aria-label="Hitam pekat (AMOLED)" checked={settings.amoled} onChange={(e) => actions.setSettings({ amoled: e.target.checked })} />
          </Row>
        </div>
        {/* Kartu kedua: di layar lebar berdampingan dengan kartu tampilan. */}
        <div className="card">
          <CardHead icon="settings" title="Umum" sub="Nama, bahasa, awal hari, dan tanggal Hijriah" />
          <label className="field" data-set="name">
            <span>Nama panggilan</span>
            <input value={settings.name} maxLength={40} onChange={(e) => actions.setSettings({ name: e.target.value })} placeholder="mis. Hendra" />
          </label>
          <Row id="lang" title="Bahasa" sub={lang === 'en' ? 'Bahasa untuk perangkat ini' : 'Language for this device'}>
            <select aria-label="Bahasa" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              <option value="id" lang="id">Indonesia</option>
              <option value="en" lang="en">English</option>
            </select>
          </Row>
          <Row id="daystart" title="Hari berganti jam" sub={earlySubuh ? `Di kotamu Subuh sudah masuk sebelum jam ${settings.dayStart}. Pilih jam yang lebih awal supaya tidak masuk hari sebelumnya.` : settings.dayStart ? `Centang sebelum jam ${settings.dayStart} pagi masih masuk hari sebelumnya` : 'Untuk yang sering tidur lewat tengah malam'}>
            <select aria-label="Hari berganti jam" value={settings.dayStart} onChange={(e) => actions.setSettings({ dayStart: Number(e.target.value) })}>
              {[0, 1, 2, 3, 4].map((h) => <option key={h} value={h}>{`0${h}.00`}</option>)}
            </select>
          </Row>
          <Row id="quotes" title="Kutipan Atomic Habits" sub="Satu kutipan atau gagasan per hari di layar Hari Ini">
            <input type="checkbox" className="toggle" aria-label="Kutipan Atomic Habits" checked={settings.quotes} onChange={(e) => actions.setSettings({ quotes: e.target.checked })} />
          </Row>
          <Row id="hijri" title="Tanggal Hijriah" sub={hijriNow ? (settings.hijri ? `Hari ini ${hijriNow}` : 'Tampil di bawah judul Hari Ini') : 'Perangkat ini belum punya kalender Hijriah'}>
            <input type="checkbox" className="toggle" aria-label="Tanggal Hijriah" disabled={!hijriNow} checked={settings.hijri && !!hijriNow} onChange={(e) => actions.setSettings({ hijri: e.target.checked })} />
          </Row>
          {settings.hijri && hijriNow && (
            <>
              <Row id="hijriadjust" title="Koreksi tanggal Hijriah" sub="Bila berbeda dengan penetapan di tempatmu">
                <select aria-label="Koreksi tanggal Hijriah" value={settings.hijriAdjust} onChange={(e) => actions.setSettings({ hijriAdjust: Number(e.target.value) })}>
                  {[-2, -1, 0, 1, 2].map((n) => <option key={n} value={n}>{n === 0 ? 'Sesuai hisab' : n < 0 ? `Mundur ${-n} hari` : `Maju ${n} hari`}</option>)}
                </select>
              </Row>
              <Row id="sunnah" title="Tanda puasa sunnah" sub="Senin, Kamis, Ayyamul Bidh, Arafah, Tasu'a, dan Asyura">
                <input type="checkbox" className="toggle" aria-label="Tanda puasa sunnah" checked={settings.sunnah} onChange={(e) => actions.setSettings({ sunnah: e.target.checked })} />
              </Row>
            </>
          )}
          <div className="setting-row desktop-only" data-set="shortcuts">
            <div><strong>Pintasan keyboard</strong><span>Ctrl+, membuka Pengaturan, ? menampilkan semua pintasan</span></div>
            <div className="sr-ctl"><button className="btn ghost small" onClick={onShortcuts}>Lihat</button></div>
          </div>
        </div>
          </>
        )}
        {tab === 'akun' && (
        <div className="card" data-set="account">
          <CardHead icon="user" title="Akun & sinkronisasi" sub="Satu akun untuk HP, tablet, dan komputer" />
          {DEMO ? (
            <p className="notice">Ini prototipe interaktif: data hanya tersimpan di browser ini. Sinkronisasi antar perangkat tersedia di aplikasi Android, Windows, Linux, dan web yang terhubung ke server.</p>
          ) : auth ? (
            <>
              <div className="acct">
                <span className="acct-avatar" aria-hidden="true">{auth.email.slice(0, 1).toUpperCase()}</span>
                <div className="acct-id">
                  <p>Masuk sebagai <strong>{auth.email}</strong></p>
                  <p className="muted small">Server: {auth.server || 'server ini (web)'}</p>
                </div>
              </div>
              <div className="acct-sync">
                <p className={`sync-line ${sync.status}`} role="status">
                  <Icon name={sync.status === 'offline' ? 'cloudOff' : 'sync'} size={16} />
                  {sync.status === 'syncing' ? 'Menyinkronkan…'
                    : sync.status === 'offline' ? 'Offline, perubahan akan dikirim saat online'
                    : sync.status === 'error' ? `Gagal: ${sync.error}`
                    : sync.lastSyncAt ? `Tersinkron ${new Date(sync.lastSyncAt).toLocaleTimeString(LOCALE, { hour: '2-digit', minute: '2-digit' })}` : 'Belum sinkron'}
                  {pending > 0 && <span className="pill small">{pending} menunggu</span>}
                </p>
                <button className="btn primary" onClick={() => void syncNow()} disabled={sync.status === 'syncing'}><Icon name="sync" size={16} /> Sinkronkan</button>
              </div>
              <div data-set="tools"><AccountTools /></div>
            </>
          ) : (
            <>
              {ended && <p className="notice"><span className="grow">Sesi akun berakhir. Masuk lagi agar catatan di perangkat ini tersinkron.</span></p>}
              <AuthForm defaultServer={ended?.server ?? settings.server} defaultEmail={ended?.email} />
            </>
          )}
        </div>
        )}
        {tab === 'akun' && auth && !DEMO && <div className="set-wrap" data-set="buddies"><BuddyCard /></div>}
        {tab === 'akun' && auth && !DEMO && (
        <div className="card danger-zone" data-set="danger">
          <CardHead icon="alert" title="Zona berbahaya" sub="Langkah yang menyangkut data akunmu" />
          <Row title="Keluar dari akun" sub="Pilih menyimpan atau menghapus data di perangkat ini">
            <button className="btn ghost small" onClick={() => setShowLogout(true)}>Keluar</button>
          </Row>
          <Row title="Hapus akun" sub="Akun dan semua data di server dihapus permanen">
            <button className="btn ghost small danger-text" onClick={() => setShowDelete(true)}>Hapus akun</button>
          </Row>
        </div>
        )}
        {tab === 'notifikasi' && (
        <div className="card">
          <CardHead
            icon="bell" title="Pengingat" sub={perm === 'unsupported' ? 'Tidak didukung di perangkat ini' : 'Pengingat dan ringkasan yang muncul di perangkat ini'}
            aside={permTag && <span className={['perm-tag', permTag[1]].join(' ')}>{permTag[0]}</span>}
          />
          {perm === 'denied' && (
            <div className="perm-help">
              <p><strong>Notifikasi belum diizinkan.</strong> {isNative()
                ? 'Buka pengaturan Android, izinkan notifikasi untuk Habitku, lalu kembali ke sini.'
                : desk ? 'Buka pengaturan notifikasi di komputer ini, izinkan Habitku, lalu buka lagi aplikasinya.'
                : 'Buka info situs di samping alamat browser, izinkan notifikasi, lalu muat ulang halaman ini.'}</p>
              {isNative() && <button className="btn small" onClick={() => void openNotificationSettings().catch((e: Error) => setMsg(e.message))}>Buka pengaturan</button>}
            </div>
          )}
          <Row id="reminders" title="Pengingat kebiasaan" sub="Pada jam yang diatur di setiap kebiasaan">
            <input type="checkbox" className="toggle" aria-label="Pengingat kebiasaan" checked={settings.reminders} onChange={(e) => void setNotif({ reminders: e.target.checked }, e.target.checked)} />
          </Row>
          <Row id="summary" title="Ringkasan harian" sub="Sisa kebiasaan yang belum dicentang">
            <input type="time" aria-label="Jam ringkasan" value={settings.summaryTime} disabled={!settings.dailySummary} onChange={(e) => e.target.value && actions.setSettings({ summaryTime: e.target.value })} />
            <input type="checkbox" className="toggle" aria-label="Ringkasan harian" checked={settings.dailySummary} onChange={(e) => void setNotif({ dailySummary: e.target.checked }, e.target.checked)} />
          </Row>
          {late && (
            <Row title="Alarm tepat waktu" sub="Belum diizinkan Android, jadi pengingat bisa terlambat">
              <button className="btn ghost small" onClick={() => void askExact()}>Izinkan</button>
            </Row>
          )}
          {desk?.setAutostart && (
            <Row id="autostart" title="Jalankan saat komputer menyala" sub="Tetap di system tray agar pengingat muncul walau jendela ditutup">
              <input type="checkbox" className="toggle" aria-label="Jalankan saat komputer menyala" checked={!!autostart} onChange={(e) => { desk.setAutostart!(e.target.checked); setAutostart(e.target.checked); }} />
            </Row>
          )}
          <p className="muted small card-note">Di Android notifikasi dijadwalkan sistem, jadi tetap muncul saat aplikasi ditutup. Di komputer dan web, notifikasi muncul selama aplikasi terbuka.</p>
          <button className="btn ghost" onClick={() => void testNotif()} disabled={perm === 'unsupported'}>Kirim notifikasi uji</button>
        </div>
        )}
        {tab === 'notifikasi' && (
        <div className="card">
          <CardHead icon="volume" title="Suara & perayaan" sub="Umpan balik kecil saat mencentang" />
          <Row id="sound" title="Suara centang" sub="Bunyi lembut saat mencentang kebiasaan">
            <input type="checkbox" className="toggle" aria-label="Suara centang" checked={settings.sound} onChange={(e) => actions.setSettings({ sound: e.target.checked })} />
          </Row>
          <Row id="milestones" title="Rayakan capaian" sub="Streak 3, 7, 30, 100 hari dan hari sempurna">
            <input type="checkbox" className="toggle" aria-label="Rayakan capaian" checked={settings.milestones} onChange={(e) => actions.setSettings({ milestones: e.target.checked })} />
          </Row>
        </div>
        )}
        {tab === 'notifikasi' && (salat || !!settings.ramadan) && (
        <div className="card" data-set="salat">
          <CardHead icon="timer" title="Jadwal salat" sub="Dipakai kebiasaan salat dan mode Ramadan" />
          <SalatSettings />
        </div>
        )}
        {tab === 'cadangan' && <DataCard CardHead={CardHead} />}
        {tab === 'lainnya' && (
          <>
        <div className="card">
          <CardHead icon="shield" title="Keamanan & kesehatan" />
          <Row id="lock" title="Kunci aplikasi" sub={settings.lock ? `Aktif · ${settings.lock.biometric ? 'PIN atau biometrik' : 'PIN'}${settings.lock.code ? '' : ' · belum ada kode pemulihan'}` : 'Minta PIN saat aplikasi dibuka'}>
            <button className="btn ghost small" onClick={() => setShowLock(true)}><Icon name="lock" size={16} /> {settings.lock ? 'Atur' : 'Aktifkan'}</button>
          </Row>
          {healthAvailable() && <HealthRow />}
          {!healthAvailable() && <p className="muted small card-note" data-set="health">Check-in otomatis dari langkah, tidur, dan olahraga tersedia di aplikasi Android lewat Health Connect.</p>}
        </div>
        <div className="card">
          <Row id="ramadan" title="Mode Ramadan" sub={ramadan ? `${shortDate(ramadan.start)} sampai ${fullDate(ramadan.end)}` : 'Puasa, tarawih, khatam, serta pengingat sahur dan berbuka'}>
            <button className="btn ghost small" onClick={() => setShowRamadan(true)}>{ramadan ? 'Atur' : 'Siapkan'}</button>
          </Row>
        </div>
        <div className="card about-card">
          <div className="about">
            <Logo size={48} />
            <div className="grow">
              <strong>Habitku</strong>
              <p className="muted small">Versi {APP_VERSION} untuk {platformName()}</p>
            </div>
            {hasUpdate && <span className="perm-tag ok">Ada versi baru</span>}
          </div>
          <Row id="update" title="Pembaruan" sub={<span role="status">{updateLine}</span>}>
            {update.status === 'available' ? (
              <button className="btn primary" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> {platformName() === 'Web' ? 'Muat ulang' : 'Unduh'}</button>
            ) : update.status === 'ready' ? (
              <button className="btn primary" onClick={() => void applyUpdate(update.info)}><Glyph name="update" size={18} /> Pasang</button>
            ) : (
              <button className="btn ghost" onClick={() => void checkForUpdate()} disabled={['checking', 'downloading', 'installing'].includes(update.status)}><Icon name="sync" size={16} /> Periksa pembaruan</button>
            )}
          </Row>
          <Row id="autoupdate" title="Perbarui otomatis" sub={platformName() === 'Web' ? 'Diperiksa saat dibuka dan setiap 6 jam' : 'Diunduh di latar belakang, lalu dipasang saat aplikasi tidak dipakai'}>
            <input type="checkbox" className="toggle" aria-label="Perbarui otomatis" checked={settings.updateCheck} onChange={(e) => { actions.setSettings({ updateCheck: e.target.checked }); setAutoUpdate(e.target.checked); }} />
          </Row>
          {update.status === 'available' && update.info.notes && <p className="notice small"><Glyph name="star" size={18} /> {update.info.notes}</p>}
        </div>
          </>
        )}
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

/** Status Health Connect + tombol hubungkan / tarik sekarang / izin. */
export function HealthRow() {
  const habits = useStore((s) => Object.values(s.habits).filter((h) => h.health && !h.deleted).length);
  const [st, setSt] = useState<HealthState | null>(null);
  const [access, setAccess] = useState<HealthAccess | null>(null);
  const refresh = async () => {
    const s = await healthStatus();
    setSt(s);
    setAccess(s === 'ok' ? await checkHealth([...CONNECT_SOURCES, ...usedSources()]) : null);
  };
  useEffect(() => {
    void refresh();
    // Kembali dari layar izin Health Connect: baca ulang statusnya.
    const onVis = () => document.visibilityState === 'visible' && void refresh();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const names = (list: HealthSource[]) => list.map((k) => tr(HEALTH_INFO[k].label).toLowerCase()).join(', ');
  const askPermission = { label: 'Buka izin', run: () => void openHealthSettings() };
  const connect = async () => {
    const r = await connectHealth();
    setAccess(r);
    if (!r) toast({ title: 'Health Connect tidak bisa dibuka', body: 'Pastikan Health Connect terpasang dan sudah diperbarui.', icon: 'alert', tone: 'gold' });
    else if (!r.granted.length) toast({ title: 'Izin Health Connect belum diberikan', body: 'Izinkan Habitku membaca data di Health Connect.', icon: 'alert', tone: 'gold', action: askPermission });
    else {
      toast({ title: 'Tersambung ke Health Connect', body: r.denied.length ? `Belum diizinkan: ${names(r.denied)}.` : habits ? 'Progres kebiasaan diambil otomatis.' : 'Pilih sumber data di formulir kebiasaan agar tercentang otomatis.', icon: 'heart' });
      if (habits) await pullHealth(true);
    }
  };
  const pull = async () => {
    const used = usedSources();
    const r = await checkHealth(used);
    if (r && r.denied.length) {
      toast({ title: 'Izin Health Connect belum lengkap', body: `Belum diizinkan: ${names(r.denied)}.`, icon: 'alert', tone: 'gold', action: { label: 'Hubungkan', run: () => void connect() } });
      if (!r.granted.length) return;
    }
    const n = await pullHealth(true);
    toast({ title: n ? `${n} check-in diperbarui dari Health Connect` : 'Sudah terbaru', icon: 'heart' });
  };
  const linked = access?.granted ?? [];
  const sub = st === 'unsupported' ? 'Tidak didukung di HP ini'
    : st === 'missing' ? 'Pasang Health Connect dari Play Store'
    : st === 'update' ? 'Health Connect perlu diperbarui dulu'
    : !linked.length ? 'Belum tersambung. Data Samsung Health dan aplikasi lain masuk lewat Health Connect.'
    : habits ? `Tersambung: ${names(linked)} · ${habits} kebiasaan tercentang otomatis`
    : `Tersambung: ${names(linked)} · pilih sumbernya di formulir kebiasaan`;
  return (
    <Row id="health" title="Health Connect" sub={sub}>
      {(st === 'missing' || st === 'update') && <button className="btn ghost small" onClick={openHealthStore}>{st === 'missing' ? 'Pasang' : 'Perbarui'}</button>}
      {st === 'ok' && (!linked.length || (access?.denied.length ?? 0) > 0) && <button className="btn ghost small" onClick={() => void connect()}><Icon name="heart" size={16} /> Hubungkan</button>}
      {st === 'ok' && habits > 0 && linked.length > 0 && <button className="btn ghost small" onClick={() => void pull()}><Icon name="sync" size={16} /> Tarik</button>}
      {st === 'ok' && <button className="btn ghost small" onClick={() => void openHealthSettings()}>Izin</button>}
    </Row>
  );
}
