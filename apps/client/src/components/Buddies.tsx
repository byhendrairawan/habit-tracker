import { type BuddyHabit, type BuddyList, addDays, isValidKey, weekday } from '@habit/core';
import { type FormEvent, useMemo, useState } from 'react';
import { ApiError } from '../lib/api';
import { changeShared, cheer, cheersSeen, invite, join, loadBuddies, unlink, useBuddies } from '../lib/buddies';
import { LOCALE, DAY_SHORT, shortDate } from '../lib/format';
import { useData } from '../lib/hooks';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { HabitTile } from './Glyph';
import { Icon } from './Icon';
import { Modal } from './Modal';

type Mine = BuddyList['mine'][number];
type Watching = BuddyList['watching'][number];
const msg = (e: unknown) => (e instanceof ApiError ? e.message : 'Terjadi kesalahan');
const UNIT = { days: 'hari', weeks: 'minggu', months: 'bulan' } as const;
const fmtCode = (c: string) => `${c.slice(0, 4)}-${c.slice(4)}`;
const who = (n: string) => n || 'Teman';
const since = (at: number) => {
  const m = Math.max(0, Math.round((Date.now() - at) / 60_000));
  return m < 2 ? 'baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.round(m / 60)} jam lalu` : `${Math.round(m / 1440)} hari lalu`;
};
const PRESETS = ['Bagus, lanjutkan', 'Tidak apa-apa, mulai lagi hari ini', 'Aku ikut hari ini', 'Pelan-pelan saja'];
const STATE: Record<string, [string, string]> = { d: ['done', 'selesai'], p: ['partial', 'sebagian'], m: ['missed', 'terlewat'], s: ['skip', 'dilewati'], o: ['off', 'tidak terjadwal'], x: ['pending', 'belum'] };

function BuddyWeek({ h, date }: { h: BuddyHabit; date: string }) {
  const days = [...h.week].map((c, i) => ({ d: addDays(date, i - 6), s: STATE[c] ?? STATE.x! }));
  return (
    <span className="week-dots" role="img" aria-label={`7 hari: ${days.map((x) => `${shortDate(x.d)} ${x.s[1]}`).join(', ')}`}>
      {days.map((x) => <span key={x.d} className={`wd ${x.s[0]}`}><i /><small>{DAY_SHORT[weekday(x.d)]!.slice(0, 1)}</small></span>)}
    </span>
  );
}

/** Kartu "Teman penyemangat" di Pengaturan › Akun. */
export function BuddyCard() {
  const { list, old, error } = useBuddies();
  const [open, setOpen] = useState<'invite' | 'join' | null>(null);
  const [edit, setEdit] = useState<Mine | null>(null);
  const [cut, setCut] = useState<{ id: string; name: string; watching: boolean } | null>(null);
  return (
    <div className="card buddy-card">
      <div className="card-head"><span className="ch-ico" aria-hidden="true"><Icon name="heart" size={18} /></span><div className="grow"><h2>Teman penyemangat</h2><p>Orang yang bisa melihat kebiasaan pilihanmu dan mengirim semangat</p></div></div>
      {old ? <p className="muted">Server sinkron perlu diperbarui untuk fitur ini.</p> : (
        <>
          {error && !list && <p className="form-error" role="alert">{error} <button className="link" onClick={() => void loadBuddies(true)}>Coba lagi</button></p>}
          {list && list.mine.length > 0 && (
            <ul className="buddy-list" aria-label="Yang melihat kebiasaanmu">
              {list.mine.map((m) => (
                <li key={m.id}>
                  <div className="buddy-line">
                    <span className="grow"><strong>{m.joined ? who(m.name) : 'Undangan belum dipakai'}</strong><span className="muted small">{m.joined ? `Melihat ${m.habits.length} kebiasaanmu` : `Berlaku sampai ${new Date(m.expiresAt!).toLocaleDateString(LOCALE, { day: 'numeric', month: 'long' })}`}</span></span>
                    <button className="btn ghost small" onClick={() => setEdit(m)} aria-label={`Atur yang dibagikan ke ${m.joined ? who(m.name) : 'undangan'}`}>Atur</button>
                    <button className="btn ghost small danger-text" onClick={() => setCut({ id: m.id, name: m.joined ? who(m.name) : '', watching: false })} aria-label={m.joined ? `Putuskan ${who(m.name)}` : 'Batalkan undangan'}>{m.joined ? 'Putuskan' : 'Batalkan'}</button>
                  </div>
                  {m.code && <InviteCode code={m.code} />}
                  {m.cheers.slice(0, 3).map((c) => <p key={c.id} className="buddy-cheer">{c.text} <span className="muted small">{since(c.at)}</span></p>)}
                </li>
              ))}
            </ul>
          )}
          {list && list.watching.map((w) => <FriendPanel key={w.id} w={w} onCut={() => setCut({ id: w.id, name: who(w.name), watching: true })} />)}
          <div className="btn-row">
            <button className="btn primary" disabled={!list} onClick={() => setOpen('invite')}><Icon name="plus" size={16} /> Undang teman</button>
            <button className="btn ghost" disabled={!list} onClick={() => setOpen('join')}>Punya kode undangan</button>
          </div>
          <p className="muted small">Temanmu hanya melihat nama kebiasaan yang kamu pilih, tujuh hari terakhir, dan streak-nya. Catatan, foto, dan kebiasaan lain tidak pernah dikirim.</p>
        </>
      )}
      {open === 'invite' && <ShareDialog onClose={() => setOpen(null)} />}
      {open === 'join' && <JoinDialog onClose={() => setOpen(null)} />}
      {edit && <ShareDialog link={edit} onClose={() => setEdit(null)} />}
      {cut && (
        <Modal title={cut.name ? `Putuskan ${cut.name}?` : 'Batalkan undangan?'} onClose={() => setCut(null)} footer={<><span className="spacer" /><button className="btn ghost" onClick={() => setCut(null)}>Batal</button><button className="btn danger" onClick={() => { void unlink(cut.id).catch((e: unknown) => toast({ title: 'Belum terhapus', body: msg(e), icon: 'alert', tone: 'red' })); setCut(null); }}>{cut.name ? 'Putuskan' : 'Batalkan undangan'}</button></>}>
          <p>{!cut.name ? 'Kodenya tidak bisa dipakai lagi.' : cut.watching ? 'Kamu tidak bisa melihat kebiasaannya lagi. Untuk terhubung lagi perlu undangan baru.' : 'Dia tidak bisa melihat kebiasaanmu lagi, dan ringkasan serta pesannya dihapus dari server.'}</p>
        </Modal>
      )}
    </div>
  );
}

function InviteCode({ code }: { code: string }) {
  const text = `Mau jadi teman penyemangatku di Habitku? Buka Pengaturan, Akun, Teman penyemangat, lalu masukkan kode ${fmtCode(code)}. Kode berlaku 7 hari.`;
  const share = async () => {
    try {
      if (navigator.share) return await navigator.share({ text });
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: 'Undangan disalin', icon: 'check' });
    } catch {
      toast({ title: 'Tidak bisa menyalin', body: 'Tulis kodenya secara manual.', icon: 'alert', tone: 'red' });
    }
  };
  return (
    <div className="buddy-code">
      <strong className="num" aria-label={`Kode ${code.split('').join(' ')}`}>{fmtCode(code)}</strong>
      <button className="btn small" onClick={() => void share()}><Icon name="share" size={16} /> Kirim undangan</button>
    </div>
  );
}

/** Ringkasan seorang teman, dengan tempat mengirim semangat. */
export function FriendPanel({ w, onCut }: { w: Watching; onCut?: () => void }) {
  const [asking, setAsking] = useState(false);
  const s = w.share && isValidKey(w.share.date) ? w.share : null;
  return (
    <section className="buddy-friend" aria-label={`Kebiasaan ${who(w.name)}`}>
      <div className="buddy-line">
        <span className="grow"><strong>{who(w.name)}</strong><span className="muted small">Diperbarui {since(w.updatedAt)}{w.cheeredAt ? `, kamu menyemangati ${since(w.cheeredAt)}` : ''}</span></span>
        <button className="btn small" onClick={() => setAsking(true)} aria-label={`Semangati ${who(w.name)}`}>Semangati</button>
        {onCut && <button className="btn ghost small danger-text" onClick={onCut} aria-label={`Putuskan ${who(w.name)}`}>Putuskan</button>}
      </div>
      {s?.habits.length ? (
        <ul>
          {s.habits.map((h) => (
            <li key={h.id} style={{ ['--habit' as string]: h.color }}>
              <HabitTile icon={h.icon} color={h.color} size="sm" />
              <span className="grow"><strong>{h.name}</strong>{h.streak > 0 && <span className="muted small">{h.streak} {UNIT[h.unit]} beruntun</span>}</span>
              <BuddyWeek h={h} date={s.date} />
            </li>
          ))}
        </ul>
      ) : <p className="muted small">Belum ada kebiasaan yang dibagikan.</p>}
      {asking && <CheerDialog w={w} onClose={() => setAsking(false)} />}
    </section>
  );
}

function CheerDialog({ w, onClose }: { w: Watching; onClose: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (t: string) => {
    if (!t.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      await cheer(w.id, t.trim());
      toast({ title: `Terkirim ke ${who(w.name)}`, icon: 'check' });
      onClose();
    } catch (e) {
      setError(msg(e));
      setBusy(false);
    }
  };
  return (
    <Modal title={`Semangati ${who(w.name)}`} onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="cheer-form" className="btn primary" disabled={busy || !text.trim()}>Kirim</button></>}>
      <form id="cheer-form" className="form" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <div className="chips-row" role="group" aria-label="Pesan siap kirim">{PRESETS.map((p) => <button key={p} type="button" className={`chip${text === p ? ' on' : ''}`} aria-pressed={text === p} onClick={() => setText(p)}>{p}</button>)}</div>
        <label className="field"><span>Pesan</span><input value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="Tulis sendiri" /></label>
        <p className="muted small">Tampil di aplikasinya saat dibuka.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

function NameField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return <label className="field"><span>Namamu di layar teman</span><input value={value} maxLength={40} onChange={(e) => onChange(e.target.value)} placeholder="mis. Rani" autoComplete="nickname" /></label>;
}

/** Undang teman, atau ubah kebiasaan yang dilihat seorang teman. */
function ShareDialog({ link, onClose }: { link?: Mine; onClose: () => void }) {
  const { habits } = useData();
  const live = useMemo(() => habits.filter((h) => !h.archived), [habits]);
  const [ids, setIds] = useState<string[]>(() => (link ? link.habits.filter((id) => live.some((h) => h.id === id)) : []));
  const [name, setName] = useState(useStore((s) => s.settings.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flip = (id: string) => setIds((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id]));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !ids.length) return;
    setBusy(true);
    setError(null);
    try {
      actions.setSettings({ name: name.trim() });
      await (link ? changeShared(link.id, ids) : invite(ids));
      onClose();
    } catch (err) {
      setError(msg(err));
      setBusy(false);
    }
  };
  return (
    <Modal title={link ? 'Yang dibagikan' : 'Undang teman'} onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="share-form" className="btn primary" disabled={busy || !ids.length}>{busy ? 'Memproses…' : link ? 'Simpan' : 'Buat kode'}</button></>}>
      <form id="share-form" className="form" onSubmit={(e) => void submit(e)}>
        <fieldset className="field">
          <legend>Kebiasaan yang boleh dilihat</legend>
          {live.length ? (
            <ul className="check-list">
              {live.map((h) => <li key={h.id}><label className="goal-check"><input type="checkbox" checked={ids.includes(h.id)} disabled={!ids.includes(h.id) && ids.length >= 12} onChange={() => flip(h.id)} /> <span>{h.name}</span></label></li>)}
            </ul>
          ) : <p className="muted">Buat satu kebiasaan dulu.</p>}
          {ids.length >= 12 && <small className="muted">Paling banyak 12 kebiasaan.</small>}
        </fieldset>
        <NameField value={name} onChange={setName} />
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

function JoinDialog({ onClose }: { onClose: () => void }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState(useStore((s) => s.settings.name));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clean = code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || clean.length !== 8) return;
    setBusy(true);
    setError(null);
    try {
      actions.setSettings({ name: name.trim() });
      const r = await join(clean);
      toast({ title: `Terhubung dengan ${who(r?.name ?? '')}`, icon: 'check' });
      onClose();
    } catch (err) {
      setError(msg(err));
      setBusy(false);
    }
  };
  return (
    <Modal title="Kode undangan" onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="join-form" className="btn primary" disabled={busy || clean.length !== 8}>{busy ? 'Memproses…' : 'Hubungkan'}</button></>}>
      <form id="join-form" className="form" onSubmit={(e) => void submit(e)}>
        <label className="field"><span>Kode dari temanmu</span><input value={code} maxLength={12} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-2345" autoCapitalize="characters" autoComplete="off" /></label>
        <NameField value={name} onChange={setName} />
        <p className="muted small">Kamu akan melihat kebiasaan yang dia pilih. Kebiasaanmu tidak ikut terlihat.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
      </form>
    </Modal>
  );
}

/** Semangat baru di Hari Ini, tampil sampai ditutup. */
export function CheerStrip() {
  const { list } = useBuddies();
  const fresh = (list?.mine ?? []).flatMap((m) => m.cheers.filter((c) => !c.seen).map((c) => ({ ...c, name: m.name })));
  if (!fresh.length) return null;
  return (
    <div className="strip cheer" role="status">
      <span className="grow">{fresh.slice(0, 3).map((c) => <span key={c.id} className="cheer-line"><strong>{who(c.name)}</strong> {c.text}</span>)}{fresh.length > 3 && <span className="muted small">dan {fresh.length - 3} pesan lagi di Pengaturan, Akun</span>}</span>
      <button className="icon-btn small" onClick={cheersSeen} aria-label="Tandai semangat sudah dibaca"><Icon name="close" size={16} /></button>
    </div>
  );
}

/** Kebiasaan teman di layar Progres; hanya tampil bila ada teman yang diikuti. */
export function FriendsProgress() {
  const { list } = useBuddies();
  if (!list?.watching.length) return null;
  return <div className="card"><h2 className="card-title">Teman</h2>{list.watching.map((w) => <FriendPanel key={w.id} w={w} />)}</div>;
}
