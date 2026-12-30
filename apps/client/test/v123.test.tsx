import { type Habit, SALAT_STEPS, addDays, checkInId, dayItems, indexCheckIns, setDayStart, today, reviewMonth } from '@habit/core';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../src/App';
import { commit, logOnce } from '../src/lib/checkin';
import { handleReminderAction, initReminderActions, planReminders, prayerReminders, reminderDay } from '../src/lib/platform';
import { ramadanStage, saveQadha, saveRamadan } from '../src/lib/ramadan';
import { cityValue } from '../src/lib/salat';
import { actions, getState, resetStore, setState } from '../src/lib/store';
import { loadBuddies, resetBuddies } from '../src/lib/buddies';
import { addPhoto, clearPhotos, photoUrl, resendPhotos, syncPhotos } from '../src/lib/photos';

vi.hoisted(() => { process.env.TZ = 'Asia/Jakarta'; });
const T = today();
const base = { icon: 'water', color: '#2563eb', category: '', kind: 'build' as const, frequency: { kind: 'daily' as const }, target: 1, unit: 'kali', timeOfDay: 'morning' as const, reminder: null, startDate: addDays(T, -20) };
const pagi = { ...base, name: 'Rutinitas pagi', target: 3, unit: 'langkah', steps: [{ k: 0, text: 'Cuci muka' }, { k: 1, text: 'Peregangan' }, { k: 2, text: 'Sarapan' }] };
const salat = { ...base, name: 'Salat lima waktu', target: 5, unit: 'waktu', salat: true, steps: SALAT_STEPS };
const open = (hash = '') => { location.hash = hash; return render(<App />); };
const ck = (h: Habit, d = T) => getState().checkins[checkInId(h.id, d)];

beforeEach(() => {
  resetStore();
  localStorage.clear();
  // Di sekitar pergantian bulan, tawaran tinjauan bulanan mendahului saran lain yang diuji di sini.
  localStorage.setItem('habit-tracker:review-seen', reviewMonth(T) ?? '');
  location.hash = '';
  window.scrollTo = vi.fn() as never;
  window.matchMedia = vi.fn().mockImplementation((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => { vi.useRealTimers(); setDayStart(0); });

describe('Langkah di dalam kebiasaan', () => {
  it('dicentang satu per satu dalam urutan apa pun, dan selesai setelah semuanya', async () => {
    const h = actions.addHabit(pagi);
    open();
    fireEvent.click(await screen.findByRole('button', { name: '0 dari 3 langkah Rutinitas pagi' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sarapan' }));
    expect(ck(h)).toMatchObject({ value: 1, ticks: 4 });
    expect(document.querySelector('.habit-sub')!.textContent).toContain('Berikutnya Cuci muka');
    fireEvent.click(screen.getByRole('button', { name: 'Centang Cuci muka pada Rutinitas pagi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Centang Peregangan pada Rutinitas pagi' }));
    expect(ck(h)).toMatchObject({ value: 3, ticks: 7 });
  });
  it('Urungkan mengembalikan langkah yang sama, bukan hanya jumlahnya', () => {
    const h = actions.addHabit(pagi);
    actions.tickStep(h.id, T, 2);
    commit(h, T, 0, 'batal');
    expect(ck(h)?.value).toBe(0);
    actions.setValue(h.id, T, 1, false, 4);
    expect(ck(h)).toMatchObject({ value: 1, ticks: 4 });
  });
  it('dibuat dari formulir, termasuk langkah yang belum sempat ditambahkan', async () => {
    open('#kebiasaan');
    fireEvent.click((await screen.findAllByRole('button', { name: 'Tambah' }))[0]!);
    fireEvent.click(await screen.findByRole('button', { name: 'Buat sendiri' }));
    const dlg = await screen.findByRole('dialog', { name: 'Kebiasaan baru' });
    fireEvent.change(within(dlg).getByLabelText('Nama'), { target: { value: 'Sebelum tidur' } });
    const draft = within(dlg).getByLabelText('Langkah baru');
    fireEvent.change(draft, { target: { value: 'Sikat gigi' } });
    fireEvent.keyDown(draft, { key: 'Enter' });
    fireEvent.change(draft, { target: { value: 'Cuci muka' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Tambah' }));
    await waitFor(() => expect(Object.values(getState().habits)).toHaveLength(1));
    expect(Object.values(getState().habits)[0]).toMatchObject({ target: 2, unit: 'langkah', steps: [{ k: 0, text: 'Sikat gigi' }, { k: 1, text: 'Cuci muka' }] });
  });
});

describe('Salat per waktu', () => {
  beforeEach(() => actions.setSettings({ city: cityValue('Jakarta'), reminders: true }));
  const plan = (d: string) => { const s = getState(); return prayerReminders(Object.values(s.habits), indexCheckIns(Object.values(s.checkins)), d, s.settings, 1); };

  it('satu pengingat per waktu dengan jamnya; yang sudah dicentang tidak diingatkan', () => {
    const h = actions.addHabit({ ...salat, startDate: '2026-12-01' });
    expect(plan('2026-12-26').map((x) => x.title)).toEqual(['Subuh, 04.16', 'Dzuhur, 11.57', 'Asar, 15.23', 'Magrib, 18.11', 'Isya, 19.26']);
    actions.tickStep(h.id, '2026-12-26', 0);
    actions.setSettings({ salatLead: 10 });
    const p = plan('2026-12-26');
    expect(p.map((x) => x.title)[0]).toBe('Dzuhur, 11.57');
    expect(new Date(p[0]!.when).getMinutes()).toBe(47);
    expect(p[0]!.body).toBe('10 menit lagi di Jakarta.');
    actions.setSettings({ salatLead: -1 });
    expect(plan('2026-12-26')).toEqual([]);
    actions.setSettings({ salatLead: 0, city: '' });
    expect(plan('2026-12-26')).toEqual([]);
  });
  it('tombol Selesai di pengingat mencentang waktu itu saja', () => {
    initReminderActions(actions);
    const h = actions.addHabit(salat);
    handleReminderAction('done', `${h.id}#2`);
    handleReminderAction('done', `${h.id}#2`);
    expect(ck(h)).toMatchObject({ value: 1, ticks: 4 });
  });
  it('kebiasaan lama 5 kali ditawari centang per waktu dan riwayatnya tetap', async () => {
    const h = actions.addHabit({ ...base, name: 'Sholat 5 waktu', target: 5 });
    actions.setValue(h.id, addDays(T, -1), 5);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Atur' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: 'Salat per waktu' })).getByRole('button', { name: 'Pakai' }));
    expect(getState().habits[h.id]).toMatchObject({ salat: true, target: 5, unit: 'waktu' });
    expect(ck(h, addDays(T, -1))?.value).toBe(5);
    expect(await screen.findByRole('button', { name: /0 dari 5 langkah/ })).toBeTruthy();
  });
});

describe('Jam pergantian hari', () => {
  it('lewat tengah malam masih hari kemarin, dan pengingat setelah tengah malam pindah harinya', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 0, 30) });
    expect(today()).toBe('2026-12-28');
    actions.setSettings({ dayStart: 3 });
    expect(today()).toBe('2026-12-27');
    // Pengingat harian 23.00 yang ditekan pukul 00.30, dan pengingat 01.00 yang ditekan pukul 01.05.
    expect(reminderDay({ time: '23:00' })).toBe('2026-12-27');
    expect(reminderDay({ time: '01:00' }, new Date(2026, 11, 28, 1, 5))).toBe('2026-12-27');
    expect(reminderDay({ time: '08:00' }, new Date(2026, 11, 28, 9, 0))).toBe('2026-12-28');
    // Jadwal hari Senin jam 01.00 berbunyi pada Selasa dini hari (Capacitor: 1 = Minggu).
    const h = actions.addHabit({ ...base, startDate: '2026-12-01', name: 'Tidur', reminder: '01:00', frequency: { kind: 'weekdays', days: [1] } });
    const p = planReminders([h], new Map(), today(), Date.now());
    expect(p.map((x) => x.schedule)).toEqual([{ on: { weekday: 3, hour: 1, minute: 0 }, allowWhileIdle: true }]);
  });
  it('dipilih di Pengaturan', async () => {
    open('#pengaturan');
    fireEvent.change(await screen.findByLabelText('Hari berganti jam'), { target: { value: '3' } });
    expect(getState().settings.dayStart).toBe(3);
    expect(getState().prefsDirty).toBe(true);
  });
});

describe('Mode Ramadan', () => {
  it('tawaran sebulan sebelumnya, lalu kebiasaan dan pengingat sahur serta berbuka', () => {
    expect(ramadanStage('', '2026-12-26')).toBeNull();
    expect(ramadanStage('', '2027-01-20')).toMatchObject({ stage: 'soon', r: { start: '2027-02-08' } });
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 1, 1, 9, 0) });
    actions.setSettings({ city: cityValue('Jakarta'), reminders: true });
    saveRamadan({ start: '2027-02-08', end: '2027-03-09', puasa: true, tarawih: true, khatam: 1 }, today());
    const s = getState();
    const list = Object.values(s.habits);
    expect(list.map((h) => h.role).sort()).toEqual(['khatam', 'puasa', 'tarawih']);
    expect(list.find((h) => h.role === 'khatam')).toMatchObject({ target: 21, aim: { total: 604, by: '2027-03-09' } });
    expect(prayerReminders(list, new Map(), '2027-02-07', s.settings, 1)).toEqual([]);
    const p = prayerReminders(list, new Map(), '2027-02-08', s.settings, 1);
    expect(p.map((x) => x.title.split(',')[0])).toEqual(['Sahur', 'Berbuka']);
    // Tanggal digeser sehari: kebiasaan yang sama ikut bergeser, tidak dobel.
    saveRamadan({ start: '2027-02-09', end: '2027-03-09', puasa: true, tarawih: false, khatam: 0 }, today());
    const after = Object.values(getState().habits).filter((h) => !h.deleted);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ role: 'puasa', startDate: '2027-02-09' });
  });
  it('utang puasa dihitung dan menjadi kebiasaan mencicil', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 1, 8, 9, 0) });
    saveRamadan({ start: '2027-02-08', end: '2027-03-09', puasa: true, tarawih: false, khatam: 0 }, today());
    const h = Object.values(getState().habits)[0]!;
    for (let i = 0; i < 30; i++) if (i < 10 || i > 13) actions.setValue(h.id, addDays('2027-02-08', i), 1);
    vi.setSystemTime(new Date(2027, 2, 15, 9, 0));
    expect(ramadanStage(getState().settings.ramadan, today())?.stage).toBe('after');
    actions.setSettings({ fastBefore: 2 });
    saveQadha(today());
    expect(Object.values(getState().habits).find((x) => x.role === 'qadha')).toMatchObject({ aim: { total: 6 }, unit: 'hari' });
    // Setelah Ramadan kebiasaan puasa tidak lagi muncul di daftar harian.
    expect(dayItems([getState().habits[h.id]!], new Map(), today()).items).toHaveLength(0);
  });
  it('dinyalakan lewat dialog di Pengaturan', async () => {
    open('#pengaturan/lainnya');
    fireEvent.click(await screen.findByRole('button', { name: 'Siapkan' }));
    const dlg = await screen.findByRole('dialog', { name: 'Mode Ramadan' });
    fireEvent.click(within(dlg).getByLabelText('Khatam Al-Quran'));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Nyalakan' }));
    expect(getState().settings.ramadan).toMatch(/^\d{4}-\d\d-\d\d\/\d{4}-\d\d-\d\d$/);
    expect(Object.values(getState().habits)).toHaveLength(3);
  });
});

describe('Saran jam pengingat', () => {
  it('ditawarkan di Hari Ini dan memindahkan pengingat', async () => {
    const h = actions.addHabit({ ...base, name: 'Olahraga', reminder: '06:00', reminders: ['06:00'] });
    const real = Date.now;
    for (let i = 1; i <= 12; i++) {
      const at = new Date(`${addDays(T, -i)}T19:0${i % 10}:00`).getTime();
      Date.now = () => at;
      actions.setValue(h.id, addDays(T, -i), 1);
    }
    Date.now = real;
    // Waktu di store monotonik, jadi atur langsung.
    act(() => { for (let i = 1; i <= 12; i++) { const c = getState().checkins[checkInId(h.id, addDays(T, -i))]!; c.updatedAt = new Date(`${addDays(T, -i)}T19:0${i % 10}:00`).getTime(); } });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Pindahkan' }));
    expect(getState().habits[h.id]).toMatchObject({ reminder: '19:00', reminders: ['19:00'], timeAskedAt: T });
  });
});

describe('Pelacak angka', () => {
  it('dibuat, dicatat dengan koma, dan diperbarui dari Hari Ini', async () => {
    actions.addHabit(pagi);
    const m = actions.addMetric({ name: 'Berat badan', unit: 'kg', icon: 'target', color: '#2f6fb0', goal: 65 });
    actions.setPoint(m.id, addDays(T, -7), 70);
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Catat Berat badan' }));
    const dlg = screen.getByRole('dialog', { name: 'Berat badan' });
    fireEvent.change(within(dlg).getByLabelText('Angka (kg)'), { target: { value: '68,5' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    expect(Object.values(getState().points).find((p) => p.date === T)).toMatchObject({ metricId: m.id, value: 68.5 });
    expect(screen.getByRole('button', { name: 'Catat Berat badan' }).textContent).toContain('68,5 kg');
  });
  it('menolak yang bukan angka', async () => {
    actions.addHabit(pagi);
    actions.addMetric({ name: 'Tabungan', unit: 'Rp', icon: 'target', color: '#2f6fb0' });
    open();
    fireEvent.click(await screen.findByRole('button', { name: 'Catat Tabungan' }));
    const dlg = screen.getByRole('dialog', { name: 'Tabungan' });
    fireEvent.change(within(dlg).getByLabelText('Angka (Rp)'), { target: { value: 'banyak' } });
    expect((within(dlg).getByRole('button', { name: 'Simpan' }) as HTMLButtonElement).disabled).toBe(true);
  });
});

/** Server tiruan: mencatat permintaan dan menjawab menurut "METODE /jalur". */
function fakeServer(answers: Record<string, () => Response>) {
  const calls: { key: string; body: unknown }[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit = {}) => {
    const key = `${init.method ?? 'GET'} ${new URL(url, 'http://x').pathname}`;
    calls.push({ key, body: init.body });
    return answers[key]?.() ?? new Response('{"error":"tidak ada"}', { status: 404 });
  }));
  return calls;
}
const auth = { server: 'http://x', token: 't', email: 'a@contoh.id' };
const json = (v: unknown, status = 200) => () => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } });

describe('Foto di catatan', () => {
  beforeEach(async () => {
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4000, height: 3000 }));
    HTMLCanvasElement.prototype.getContext = (() => ({ fillRect() {}, drawImage() {} })) as never;
    HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, cb: (b: Blob) => void) { cb(new Blob([`${this.width}x${this.height}`], { type: 'image/jpeg' })); } as never;
    URL.createObjectURL = () => 'blob:foto';
    URL.revokeObjectURL = () => undefined;
    await clearPhotos();
  });
  afterEach(() => vi.unstubAllGlobals());
  it('dikecilkan, tersimpan pada catatan hari, dan bisa dilepas', async () => {
    actions.addHabit(pagi);
    open();
    fireEvent.click(await screen.findByRole('button', { name: /Tulis catatan|Catat hari|catatan/i }));
    const dlg = screen.getByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Pilih foto'), { target: { files: [new File(['x'], 'a.png', { type: 'image/png' })] } });
    await within(dlg).findByRole('button', { name: 'Ganti foto' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Simpan' }));
    const id = getState().days[T]!.photo!;
    expect(id).toBeTruthy();
    expect(await screen.findByRole('button', { name: /Lihat Foto/ })).toBeTruthy();
    expect(await photoUrl(id)).toBe('blob:foto');
  });
  it('diunggah sekali setelah masuk, dan yang tidak dipakai tidak dikirim', async () => {
    const id = await addPhoto(new Blob(['x']));
    const batal = await addPhoto(new Blob(['y']));
    actions.saveDay(T, { note: '', mood: null, photo: id });
    const calls = fakeServer({ [`POST /api/photos/${id}`]: json({ ok: true }, 201) });
    setState({ auth }, false);
    await resendPhotos();
    await syncPhotos();
    await syncPhotos();
    expect(calls.map((c) => c.key)).toEqual([`POST /api/photos/${id}`]);
    expect((calls[0]!.body as Blob).size).toBe('1280x960'.length);
    expect(batal).not.toBe(id);
  });
});

describe('Teman penyemangat', () => {
  const list = {
    mine: [{ id: 'b1', habits: ['h'], joined: true, name: 'Rani', cheers: [{ id: 'c1', text: 'Bagus, lanjutkan', at: Date.now(), seen: false }] }],
    watching: [{ id: 'b2', name: 'Budi', updatedAt: Date.now(), cheeredAt: null, share: { date: T, habits: [{ id: 'z', name: 'Lari', icon: 'run', color: '#2563eb', week: 'ddmddox', streak: 2, unit: 'days' }] } }],
  };
  beforeEach(() => { resetBuddies(); actions.addHabit(pagi); setState({ auth }, false); });
  afterEach(() => { resetBuddies(); vi.unstubAllGlobals(); });
  it('semangat baru tampil di Hari Ini sampai ditutup', async () => {
    const calls = fakeServer({ 'GET /api/buddies': json(list), 'POST /api/buddies/seen': json({ ok: true }) });
    open();
    expect((await screen.findByText('Rani')).parentElement!.textContent).toContain('Bagus, lanjutkan');
    fireEvent.click(screen.getByRole('button', { name: 'Tandai semangat sudah dibaca' }));
    expect(screen.queryByText('Rani')).toBeNull();
    await waitFor(() => expect(calls.some((c) => c.key === 'POST /api/buddies/seen')).toBe(true));
  });
  it('mengundang mengirim ringkasan tanpa catatan, dan menampilkan kodenya', async () => {
    const h = Object.values(getState().habits)[0]!;
    actions.setNote(h.id, T, 'rahasia', null);
    let done = false;
    const calls = fakeServer({
      'GET /api/buddies': () => json(done ? { mine: [{ id: 'b9', habits: [h.id], joined: false, name: '', code: 'ABCD2345', expiresAt: Date.now() + 1e8, cheers: [] }], watching: [] } : { mine: [], watching: [] })(),
      'POST /api/buddies': () => { done = true; return json({ id: 'b9', code: 'ABCD2345', expiresAt: 1 }, 201)(); },
    });
    open('#pengaturan/akun');
    await act(async () => { await loadBuddies(true); });
    fireEvent.click(await screen.findByRole('button', { name: 'Undang teman' }));
    const dlg = screen.getByRole('dialog', { name: 'Undang teman' });
    fireEvent.click(within(dlg).getByLabelText('Rutinitas pagi'));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Buat kode' }));
    expect(await screen.findByText('ABCD-2345')).toBeTruthy();
    const body = String(calls.find((c) => c.key === 'POST /api/buddies')!.body);
    expect(body).toContain('Rutinitas pagi');
    expect(body).not.toContain('rahasia');
  });
  it('menyemangati teman, dan server lama diberi tahu dengan jelas', async () => {
    const calls = fakeServer({ 'GET /api/buddies': json(list), 'POST /api/buddies/b2/cheer': json({ ok: true }, 201) });
    open('#pengaturan/akun');
    fireEvent.click(await screen.findByRole('button', { name: 'Semangati Budi' }));
    const dlg = screen.getByRole('dialog', { name: 'Semangati Budi' });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Aku ikut hari ini' }));
    fireEvent.click(within(dlg).getByRole('button', { name: 'Kirim' }));
    await waitFor(() => expect(calls.find((c) => c.key === 'POST /api/buddies/b2/cheer')?.body).toBe('{"text":"Aku ikut hari ini"}'));
    fakeServer({});
    await act(async () => { await loadBuddies(true); });
    expect(await screen.findByText('Server sinkron perlu diperbarui untuk fitur ini.')).toBeTruthy();
  });
});

describe('Catat dari widget dan pintasan ikon', () => {
  it('menambah satu langkah atau satu ketukan, lalu berhenti setelah selesai', () => {
    const a = actions.addHabit(pagi);
    const b = actions.addHabit({ ...base, name: 'Minum air', target: 2, unit: 'gelas' });
    for (let i = 0; i < 4; i++) { logOnce(a, T); logOnce(b, T); }
    expect(ck(a)).toMatchObject({ value: 3, ticks: 7 });
    expect(ck(b)!.value).toBe(2);
  });
});
