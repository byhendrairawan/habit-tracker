import { CITIES, type Habit, PRAYERS, PRAYER_METHODS, type PrayerMethod, SALAT_STEPS, hasSteps } from '@habit/core';
import { useMemo, useState } from 'react';
import { useToday } from '../lib/hooks';
import { adjustments, cityValue, clock, placeOf, prayerAt, timesFor } from '../lib/salat';
import { actions, useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';
import { NumberInput } from './NumberInput';
import { ReminderOff } from './ReminderOff';

const OTHER = '*';
const LEADS: [number, string][] = [[0, 'Tepat waktu'], [5, '5 menit sebelum'], [10, '10 menit sebelum'], [15, '15 menit sebelum'], [30, '30 menit sebelum'], [-1, 'Tanpa pengingat']];

/** Pilihan kota untuk jadwal salat, atau koordinat sendiri bila kotanya tidak ada di daftar. */
export function CityPicker() {
  const s = useStore((x) => x.settings);
  const place = placeOf(s);
  const known = !!place && CITIES.some((c) => c[0] === place.name);
  const [own, setOwn] = useState(!!place && !known);
  const [lat, setLat] = useState(place ? String(place.lat) : '');
  const [lng, setLng] = useState(place ? String(place.lng) : '');
  const save = (la: string, ln: string) => {
    const [a, b] = [Number(la.replace(',', '.')), Number(ln.replace(',', '.'))];
    if (la && ln && Math.abs(a) <= 66 && Math.abs(b) <= 180) actions.setSettings({ city: `Lokasi sendiri|${a}|${b}` });
  };
  return (
    <>
      <label className="field">
        <span>Kota</span>
        <select value={own ? OTHER : known ? place.name : ''} onChange={(e) => {
          const v = e.target.value;
          setOwn(v === OTHER);
          if (v !== OTHER) actions.setSettings({ city: cityValue(v) });
        }}>
          <option value="">Pilih kota</option>
          {CITIES.map(([name]) => <option key={name} value={name}>{name}</option>)}
          <option value={OTHER}>Kota lain (isi koordinat)</option>
        </select>
      </label>
      {own && (
        <div className="row-2">
          <label className="field"><span>Lintang</span><input inputMode="text" value={lat} placeholder="mis. -6.18" onChange={(e) => { setLat(e.target.value); save(e.target.value, lng); }} /></label>
          <label className="field"><span>Bujur</span><input inputMode="text" value={lng} placeholder="mis. 106.83" onChange={(e) => { setLng(e.target.value); save(lat, e.target.value); }} /></label>
        </div>
      )}
    </>
  );
}

/** Kota, metode, jam pengingat, dan koreksi; berlaku langsung dan ikut tersinkron. */
export function SalatSettings() {
  const s = useStore((x) => x.settings);
  const t = useToday();
  const times = useMemo(() => timesFor(s, t), [s, t]);
  const adj = adjustments(s.salatAdjust);
  return (
    <div className="form salat-set">
      <CityPicker />
      {times && (
        <>
          <dl className="salat-times" aria-label="Jadwal salat hari ini">
            {SALAT_STEPS.map((x) => <div key={x.k}><dt>{x.text}</dt><dd className="num">{clock(prayerAt(times, x.k))}</dd></div>)}
          </dl>
          <label className="field">
            <span>Pengingat</span>
            <select value={s.salatLead} onChange={(e) => actions.setSettings({ salatLead: Number(e.target.value) })}>
              {LEADS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          {s.salatLead >= 0 && <ReminderOff />}
          <details className="more">
            <summary><span>Metode dan koreksi</span><span className="muted small">{PRAYER_METHODS[times.place.method].label}{adj.some(Boolean) ? ', dikoreksi' : ''}</span></summary>
            <fieldset className="field">
              <legend>Metode hitung</legend>
              <div className="chips-row">
                {(Object.keys(PRAYER_METHODS) as PrayerMethod[]).map((k) => (
                  <button type="button" key={k} className={`chip${times.place.method === k ? ' on' : ''}`} aria-pressed={times.place.method === k} onClick={() => actions.setSettings({ salatMethod: k })}>{PRAYER_METHODS[k].label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset className="field">
              <legend>Koreksi menit</legend>
              <div className="salat-adj">
                {PRAYERS.map((p, i) => (
                  <label key={p}><span>{SALAT_STEPS[i]!.text}</span><NumberInput min={-30} max={30} value={adj[i]!} label={`Koreksi ${SALAT_STEPS[i]!.text} (menit)`} onChange={(n) => actions.setSettings({ salatAdjust: adj.map((x, j) => (j === i ? n : x)).join(',') })} /></label>
                ))}
              </div>
              <small className="muted">Jadwal dihitung di perangkat ini, tanpa internet. Bila jadwal masjid di dekatmu berbeda, koreksi di sini.</small>
            </fieldset>
          </details>
        </>
      )}
      {!times && <p className="muted small">Pilih kota supaya jam salat tampil dan pengingatnya mengikuti jadwal setiap hari.</p>}
    </div>
  );
}

/** "Salat lima waktu" dengan nama apa pun yang serupa, bukan salat sunah. */
export const isSalatName = (name: string) => /\b(salat|sholat|shalat|solat|prayers)\b/i.test(name) && !/\b(sunn?ah?|sunat|dh?uha|tahaj+ud|witir|tarawih|jumat|istikharah|rawatib|subuh|d[zh]uhur|zuhur|as[ah]?ar|magh?rib|isya)\b/i.test(name);

const SEEN = 'habit-tracker:salat-offer';

/** Kebiasaan salat lama yang masih berupa hitungan 5 kali; ditawarkan sekali untuk dicentang per waktu. */
export function useSalatOffer(): [Habit | null, () => void] {
  const habits = useStore((s) => s.habits);
  const [seen, setSeen] = useState(() => { try { return !!localStorage.getItem(SEEN); } catch { return true; } });
  const h = seen ? undefined : Object.values(habits).find((x) => !x.deleted && !x.archived && x.kind !== 'avoid' && !hasSteps(x) && x.target === 5 && x.frequency.kind === 'daily' && isSalatName(x.name));
  return [h ?? null, () => { try { localStorage.setItem(SEEN, '1'); } catch { /* abaikan */ } setSeen(true); }];
}

/** Ubah hitungan "2 dari 5" menjadi centang per waktu. Riwayatnya tetap. */
export function SalatDialog({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const save = () => {
    const before = { steps: habit.steps, salat: habit.salat, unit: habit.unit, target: habit.target, reminder: habit.reminder, reminders: habit.reminders, step: habit.step, past: habit.past };
    actions.updateHabit(habit.id, { steps: SALAT_STEPS, salat: true, unit: 'waktu', reminder: null, reminders: [], step: undefined });
    toast({ title: 'Salat dicentang per waktu', icon: 'check', action: { label: 'Urungkan', run: () => actions.updateHabit(habit.id, before) } });
    onClose();
  };
  return (
    <Modal title="Salat per waktu" onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button className="btn primary" onClick={save}>Pakai</button></>}>
      <p className="muted small">Subuh sampai Isya dicentang sendiri-sendiri, jadi terlihat waktu mana yang terlewat. Riwayat {habit.name} tetap tersimpan.</p>
      <SalatSettings />
    </Modal>
  );
}

export function SalatStrip({ onOpen, onHide }: { onOpen: () => void; onHide: () => void }) {
  return (
    <div className="strip">
      <Icon name="check" size={18} />
      <span className="grow"><strong>Salat bisa dicentang per waktu</strong> dengan pengingat sesuai jadwal kotamu</span>
      <button className="btn small" onClick={onOpen}>Atur</button>
      <button className="icon-btn small" onClick={onHide} aria-label="Sembunyikan tawaran salat per waktu"><Icon name="close" size={16} /></button>
    </div>
  );
}
