import { MUSHAF_PAGES, type Ramadan, addDays, diffDays, isValidKey, khatamPages, nextRamadan, ramadanDay } from '@habit/core';
import { useMemo, useState } from 'react';
import { dayTitle, fullDate, shortDate } from '../lib/format';
import { useData, useToday } from '../lib/hooks';
import { currentRamadan, debtNow, endRamadan, ramadanHabits, ramadanStage, saveQadha, saveRamadan } from '../lib/ramadan';
import { clock, timesFor } from '../lib/salat';
import { actions, getState, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { NumberInput } from './NumberInput';
import { ReminderOff } from './ReminderOff';
import { CityPicker } from './Salat';

const SAHUR: [number, string][] = [[-1, 'Tanpa pengingat'], [30, '30 menit sebelum Subuh'], [45, '45 menit sebelum Subuh'], [60, '1 jam sebelum Subuh'], [90, '1,5 jam sebelum Subuh'], [120, '2 jam sebelum Subuh']];

/** Tanggal, kebiasaan, pengingat sahur dan berbuka, dan utang puasa. */
export function RamadanDialog({ onClose }: { onClose: () => void }) {
  const t = useToday();
  const s = useStore((x) => x.settings);
  const saved = currentRamadan(s.ramadan, t);
  const first = useMemo<Ramadan>(() => saved ?? nextRamadan(t) ?? { start: t, end: addDays(t, 29) }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = useMemo(() => ramadanHabits(getState().habits, saved), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [start, setStart] = useState(first.start);
  const [days, setDays] = useState(diffDays(first.end, first.start) + 1);
  const [puasa, setPuasa] = useState(!saved || !!mine.puasa);
  const [tarawih, setTarawih] = useState(!saved || !!mine.tarawih);
  const [khatam, setKhatam] = useState(mine.khatam?.aim ? Math.round(mine.khatam.aim.total / MUSHAF_PAGES) : 0);
  const [before, setBefore] = useState(s.fastBefore);
  const ok = isValidKey(start);
  const r = { start, end: ok ? addDays(start, days - 1) : start };
  const over = !!saved && t > saved.end;
  const save = () => {
    if (!ok) return;
    actions.setSettings({ fastBefore: before });
    saveRamadan({ ...r, puasa, tarawih, khatam }, t);
    toast({ title: saved ? 'Mode Ramadan diperbarui' : 'Mode Ramadan aktif', body: t < start ? `Mulai ${dayTitle(start)}.` : `Hari ke-${ramadanDay(r, t) ?? days}.`, icon: 'check' });
    onClose();
  };
  if (over) return <AfterDialog r={saved} onClose={onClose} />;
  return (
    <Modal title="Mode Ramadan" onClose={onClose} footer={<>
      {saved && <button className="btn ghost danger-text" onClick={() => { endRamadan(t); toast({ title: 'Mode Ramadan dimatikan', icon: 'check' }); onClose(); }}>Matikan</button>}
      <span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="ramadan-form" className="btn primary" disabled={!ok}>{saved ? 'Simpan' : 'Nyalakan'}</button></>}>
      <form id="ramadan-form" className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="row-2">
          <label className="field"><span>Hari pertama puasa</span><input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></label>
          <fieldset className="field">
            <legend>Lama</legend>
            <div className="segmented fill">{[29, 30].map((n) => <button type="button" key={n} className={days === n ? 'on' : ''} aria-pressed={days === n} onClick={() => setDays(n)}>{n} hari</button>)}</div>
          </fieldset>
        </div>
        <p className="muted small">{ok && `Sampai ${fullDate(r.end)}. `}Tanggal awal adalah perkiraan hisab. Ubah bila penetapan resmi berbeda sehari.</p>
        <fieldset className="field">
          <legend>Kebiasaan</legend>
          <div className="check-list">
            <label className="goal-check"><input type="checkbox" checked={puasa} onChange={(e) => setPuasa(e.target.checked)} /><span>Puasa Ramadan</span></label>
            <label className="goal-check"><input type="checkbox" checked={tarawih} onChange={(e) => setTarawih(e.target.checked)} /><span>Tarawih</span></label>
            <label className="goal-check"><input type="checkbox" checked={khatam > 0} onChange={(e) => setKhatam(e.target.checked ? 1 : 0)} /><span>Khatam Al-Quran</span></label>
          </div>
          {khatam > 0 && (
            <label className="inline">Target <NumberInput min={1} max={10} value={khatam} label="Berapa kali khatam" onChange={setKhatam} /> kali khatam, {khatamPages(r, khatam)} halaman per hari</label>
          )}
        </fieldset>
        <CityPicker />
        {puasa && (
          <>
            <label className="field">
              <span>Pengingat sahur</span>
              <select value={s.sahurLead} onChange={(e) => actions.setSettings({ sahurLead: Number(e.target.value) })}>{SAHUR.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </label>
            <label className="goal-check"><input type="checkbox" checked={s.buka} onChange={(e) => actions.setSettings({ buka: e.target.checked })} /><span>Ingatkan saat waktu berbuka</span></label>
            {s.city ? <ReminderOff /> : <p className="muted small">Pengingat sahur dan berbuka memerlukan kota.</p>}
            <label className="inline">Utang puasa sebelum Ramadan ini <NumberInput min={0} max={400} value={before} label="Utang puasa sebelumnya (hari)" onChange={setBefore} /> hari</label>
            <p className="muted small">Hari yang dilewati atau tidak dicentang menambah utang puasa. Setelah Ramadan, utangnya bisa dicicil sebagai kebiasaan.</p>
          </>
        )}
      </form>
    </Modal>
  );
}

/** Setelah Ramadan: berapa utangnya, dan mulai mencicil. */
function AfterDialog({ r, onClose }: { r: Ramadan; onClose: () => void }) {
  const t = useToday();
  const before = useStore((s) => s.settings.fastBefore);
  useData(); // hitung ulang bila centang puasa diubah
  const d = debtNow(t);
  const finish = (pay: boolean) => {
    if (pay) saveQadha(t);
    endRamadan(t);
    toast({ title: pay ? 'Bayar utang puasa ditambahkan' : 'Mode Ramadan selesai', body: 'Kebiasaan Ramadan dipindah ke arsip.', icon: 'check' });
    onClose();
  };
  return (
    <Modal title="Ramadan selesai" onClose={onClose} footer={<><span className="spacer" />
      {d.left > 0 ? <><button className="btn ghost" onClick={() => finish(false)}>Arsipkan saja</button><button className="btn primary" onClick={() => finish(true)}>Mulai mencicil</button></> : <button className="btn primary" onClick={() => finish(false)}>Arsipkan</button>}</>}>
      <div className="form">
        <p>{d.left > 0 ? `Utang puasa ${d.left} hari.` : 'Tidak ada utang puasa.'}</p>
        <label className="inline">Termasuk dari tahun sebelumnya <NumberInput min={0} max={400} value={before} label="Utang puasa sebelumnya (hari)" onChange={(n) => actions.setSettings({ fastBefore: n })} /> hari</label>
        <p className="muted small">Dihitung dari hari puasa yang tidak dicentang, {shortDate(r.start)} sampai {shortDate(r.end)}. Bila ada yang lupa dicentang, buka tanggalnya di Hari Ini dulu.</p>
      </div>
    </Modal>
  );
}

const HIDE = 'habit-tracker:ramadan-offer';

/** Baris Ramadan di Hari Ini: tawaran sebelum, jadwal selama, dan utang sesudahnya. */
export function useRamadan(offer: boolean) {
  const raw = useStore((s) => s.settings.ramadan);
  const t = useToday();
  const x = useMemo(() => ramadanStage(raw, t), [raw, t]);
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(HIDE) ?? ''; } catch { return ''; } });
  if (!x) return null;
  const key = `${x.stage}:${x.r.start}`;
  if ((x.stage === 'soon' && !offer) || hidden === key) return null;
  return { ...x, hide: () => { try { localStorage.setItem(HIDE, key); } catch { /* abaikan */ } setHidden(key); } };
}

export function RamadanStrip({ stage, r, hide, onOpen }: { stage: 'soon' | 'on' | 'before' | 'after'; r: Ramadan; hide: () => void; onOpen: () => void }) {
  const t = useToday();
  const s = useStore((x) => x.settings);
  const times = stage === 'on' ? timesFor(s, t) : null;
  const left = diffDays(r.start, t);
  return (
    <div className="strip ramadan">
      <Icon name="calendar" size={18} />
      <span className="grow">
        {stage === 'on' ? <><strong>Hari ke-{ramadanDay(r, t)} Ramadan</strong> {times ? `imsak ${clock(times.imsak)}, berbuka ${clock(times.magrib)}` : 'pilih kota untuk jam imsak dan berbuka'}</>
          : stage === 'after' ? <><strong>Ramadan selesai</strong> lihat utang puasa dan arsipkan</>
          : <><strong>{left > 0 ? `Ramadan ${left} hari lagi` : 'Ramadan sudah mulai'}</strong> {stage === 'soon' ? 'puasa, tarawih, dan jadwal imsak' : `mulai ${shortDate(r.start)}`}</>}
      </span>
      <button className="btn small" onClick={onOpen}>{stage === 'soon' ? 'Siapkan' : stage === 'after' ? 'Lihat' : 'Atur'}</button>
      {stage !== 'on' && <button className="icon-btn small" onClick={hide} aria-label="Sembunyikan baris Ramadan"><Icon name="close" size={16} /></button>}
    </div>
  );
}
