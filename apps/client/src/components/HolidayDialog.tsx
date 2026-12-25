import { addDays, diffDays, isValidKey } from '@habit/core';
import { useState } from 'react';
import { MAX_HOLIDAY_DAYS, endHoliday, parseHoliday, startHoliday } from '../lib/checkin';
import { longDate, shortDate } from '../lib/format';
import { useToday } from '../lib/hooks';
import { useStore } from '../lib/store';
import { toast } from '../lib/toast';
import { Icon } from './Icon';
import { Modal } from './Modal';

/** Libur yang sedang berjalan atau akan datang (null bila tidak ada atau sudah lewat). */
export function useHoliday() {
  const raw = useStore((s) => s.settings.holiday);
  const t = useToday();
  const r = parseHoliday(raw);
  return r && r.to >= t ? { ...r, active: r.from <= t } : null;
}

export function HolidayDialog({ onClose }: { onClose: () => void }) {
  const t = useToday();
  const [from, setFrom] = useState(t);
  const [to, setTo] = useState(addDays(t, 6));
  const days = isValidKey(from) && isValidKey(to) ? diffDays(to, from) + 1 : 0;
  const error = days < 1 ? 'Tanggal selesai harus sama atau setelah tanggal mulai.' : days > MAX_HOLIDAY_DAYS ? `Paling lama ${MAX_HOLIDAY_DAYS} hari.` : null;
  const save = () => {
    if (error) return;
    startHoliday(from, to);
    toast({ title: `Libur sampai ${shortDate(to)}`, body: 'Streak tidak terputus selama libur.', icon: 'holiday', action: { label: 'Urungkan', run: () => endHoliday(true) } });
    onClose();
  };
  return (
    <Modal title="Libur" onClose={onClose} footer={<><span className="spacer" /><button className="btn ghost" onClick={onClose}>Batal</button><button type="submit" form="holiday-form" className="btn primary" disabled={!!error}>Mulai libur</button></>}>
      <form id="holiday-form" className="form" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <p className="muted">Untuk sakit, bepergian, atau cuti. Semua kebiasaan di rentang ini ditandai dilewati: tidak ada pengingat, dan streak tidak terputus. Hari yang sudah terisi tidak berubah.</p>
        <div className="row-2">
          <label className="field"><span>Mulai</span><input type="date" value={from} min={addDays(t, -30)} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="field"><span>Sampai</span><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        </div>
        {error ? <p className="form-error" role="alert">{error}</p> : <p className="muted small">{days} hari, kembali {longDate(addDays(to, 1))}.</p>}
      </form>
    </Modal>
  );
}

/** Pemberitahuan libur di Hari Ini, dengan tombol untuk mengakhirinya lebih cepat. */
export function HolidayStrip({ holiday }: { holiday: { from: string; to: string; active: boolean } }) {
  return (
    <div className="strip">
      <Icon name="holiday" size={18} />
      <span className="grow">{holiday.active ? <><strong>Sedang libur</strong> sampai {shortDate(holiday.to)}</> : <><strong>Libur</strong> {shortDate(holiday.from)} sampai {shortDate(holiday.to)}</>}</span>
      <button className="btn small" onClick={() => { endHoliday(); toast({ title: holiday.active ? 'Libur diakhiri' : 'Libur dibatalkan', icon: 'check' }); }}>{holiday.active ? 'Akhiri' : 'Batalkan'}</button>
    </div>
  );
}
