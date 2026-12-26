import { ApiError, api } from './api';
import { getState, uid } from './store';
import { toast } from './toast';

/**
 * Foto pada catatan. Berkasnya ada di IndexedDB perangkat ini; check-in dan catatan hari hanya menyimpan nomornya.
 * Bila masuk akun, foto diunggah setelah sinkron dan diunduh di perangkat lain saat dilihat.
 */
interface Stored { id: string; blob: Blob; /** Sudah ada di server. */ sent: boolean; at: number }

export const PHOTO_SIDE = 1280;
const QUALITY = 0.8;
/** Foto yang batal dipakai baru dihapus setelah sehari, supaya Urungkan tetap punya gambarnya. */
const KEEP_MS = 86_400_000;

const mem = new Map<string, Stored>();
let opening: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  return (opening ??= new Promise((resolve) => {
    try {
      const r = indexedDB.open('habit-tracker-foto', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('foto', { keyPath: 'id' });
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => resolve(null);
    } catch {
      resolve(null); // penyimpanan diblokir: foto hanya bertahan selama aplikasi terbuka
    }
  }));
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const d = await db();
  if (!d) return undefined;
  return new Promise((resolve, reject) => {
    const tx = d.transaction('foto', mode);
    const r = fn(tx.objectStore('foto'));
    tx.oncomplete = () => resolve(r.result);
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error('Penyimpanan foto gagal'));
  });
}
const get = async (id: string) => mem.get(id) ?? (await run<Stored | undefined>('readonly', (s) => s.get(id)));
const all = async () => ((await run<Stored[]>('readonly', (s) => s.getAll())) ?? [...mem.values()]);
async function put(p: Stored) {
  if (!(await db())) return void mem.set(p.id, p);
  await run('readwrite', (s) => s.put(p));
}
async function drop(id: string) {
  mem.delete(id);
  const u = urls.get(id);
  if (u) URL.revokeObjectURL(u);
  urls.delete(id);
  await run('readwrite', (s) => s.delete(id));
}

/** Kecilkan ke sisi terpanjang 1280 px dan ubah ke JPEG; data lokasi di dalam foto ikut hilang. */
async function shrink(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, PHOTO_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff'; // bagian tembus pandang (PNG) menjadi putih, bukan hitam
  g.fillRect(0, 0, c.width, c.height);
  g.drawImage(img, 0, 0, c.width, c.height);
  img.close?.();
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('kosong'))), 'image/jpeg', QUALITY));
}

/** Simpan foto baru di perangkat ini dan kembalikan nomornya. */
export async function addPhoto(file: Blob): Promise<string> {
  const blob = await shrink(file);
  const id = uid();
  await put({ id, blob, sent: false, at: Date.now() });
  todo = true;
  return id;
}

const urls = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

/** Alamat gambar untuk <img>; diunduh dari akun bila belum ada di perangkat ini. null = tidak tersedia. */
export function photoUrl(id: string): Promise<string | null> {
  const known = urls.get(id);
  if (known) return Promise.resolve(known);
  const busy = pending.get(id);
  if (busy) return busy;
  const p = (async () => {
    let blob = (await get(id))?.blob;
    const { auth } = getState();
    if (!blob && auth) {
      blob = await api.photo(auth.server, auth.token, id).catch(() => undefined);
      if (blob) await put({ id, blob, sent: true, at: Date.now() }).catch(() => undefined);
    }
    if (!blob) return null;
    const u = URL.createObjectURL(blob);
    urls.set(id, u);
    return u;
  })().finally(() => pending.delete(id));
  pending.set(id, p);
  return p;
}

function used(): Set<string> {
  const s = getState();
  const out = new Set<string>();
  for (const c of Object.values(s.checkins)) if (c.photo && !c.deleted) out.add(c.photo);
  for (const d of Object.values(s.days)) if (d.photo && !d.deleted) out.add(d.photo);
  return out;
}

let syncing = false;
/** Ada foto yang belum diperiksa. Selain itu berkasnya tidak dibaca lagi pada setiap sinkron. */
let todo = true;
let full = false;
/** Setelah sinkron berhasil: kirim foto baru, dan hapus foto yang tidak lagi dipakai catatan mana pun. */
export async function syncPhotos(): Promise<void> {
  if (syncing || !todo) return;
  syncing = true;
  try {
    const keep = used();
    for (const p of await all()) {
      const { auth } = getState();
      if (!keep.has(p.id)) {
        if (Date.now() - p.at < KEEP_MS) continue;
        if (p.sent && auth) await api.photoDelete(auth.server, auth.token, p.id);
        if (!p.sent || auth) await drop(p.id);
      } else if (!p.sent && auth && !full) {
        await api.photoPut(auth.server, auth.token, p.id, p.blob);
        await put({ ...p, sent: true });
      }
    }
    todo = !getState().auth;
  } catch (e) {
    // Offline atau server lama: dicoba lagi pada sinkron berikutnya.
    if (e instanceof ApiError && e.status === 507) {
      full = true;
      toast({ title: 'Foto baru tidak ikut tersinkron', body: e.message, icon: 'alert', tone: 'gold' });
    }
  } finally {
    syncing = false;
  }
}

/** Masuk ke akun (mungkin akun lain): semua foto diperiksa ulang ke server. */
export async function resendPhotos() {
  full = false;
  todo = true;
  for (const p of await all()) if (p.sent) await put({ ...p, sent: false });
}

export async function clearPhotos() {
  for (const p of await all()) await drop(p.id);
}
