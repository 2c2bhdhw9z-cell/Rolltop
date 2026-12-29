// All pictures of the cabinet, kept once for every Photos window, and the small pictures for the overview.
import { useEffect, useSyncExternalStore } from 'react';
import { api, clientId, files, live, os, plural, type FileNode, type Rec } from '@rt/sdk';

export interface Photo extends FileNode { hash: string; w: number; h: number; taken: string | null; lat?: number; lon?: number; camera?: string; thumb: boolean; when: string }
export interface Info { w?: number; h?: number; taken?: string; lat?: number; lon?: number; alt?: number; camera?: string; lens?: string; software?: string; artist?: string; copyright?: string; about?: string; exposure?: number; aperture?: number; iso?: number; bias?: number; focal?: number; focal35?: number; flash?: boolean; orientation?: number }
export type Album = Rec<{ title: string; note?: string; photos: string[]; cover?: string }>;
export type PlaceName = Rec<{ name: string; lat: number; lon: number }>;

const pad = (n: number) => String(n).padStart(2, '0');
export const localStamp = (t: number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
export const fromStamp = (s: string) => { const [d, t = '12:00:00'] = s.split('T'); const [y, m, x] = d.split('-').map(Number); const [h, i, c] = t.split(':').map(Number); return new Date(y, m - 1, x, h, i, c || 0); };
/** When it was taken: what the person said, then what the camera said, then when it came into the cabinet. */
const finish = (p: any): Photo => ({ ...p, when: p.meta?.taken || p.taken || localStamp(p.createdAt) });
export const placeOf = (p: Photo): { lat: number; lon: number } | null => (p.lat !== undefined && p.lon !== undefined ? { lat: p.lat, lon: p.lon } : null);

interface Snap { photos: Photo[]; byId: Map<string, Photo>; ready: boolean; error: any }
class Library {
  snap: Snap = { photos: [], byId: new Map(), ready: false, error: null }; subs = new Set<() => void>(); timer: any = 0; run = 0; asked = false;
  tell(photos: Photo[], ready = true, error: any = null) { photos.sort((a, b) => (a.when < b.when ? 1 : a.when > b.when ? -1 : a.name.localeCompare(b.name, undefined, { numeric: true }))); this.snap = { photos, byId: new Map(photos.map((p) => [p.id, p])), ready, error }; this.subs.forEach((f) => f()); }
  subscribe = (f: () => void) => { this.subs.add(f); if (!this.asked) { this.asked = true; this.load(); } return () => { this.subs.delete(f); }; };
  load = async () => { const my = ++this.run; try { const r = await api.get('photos/list'); if (my === this.run) this.tell(r.items.map(finish)); } catch (e) { if (my === this.run) this.tell(this.snap.photos, this.snap.ready, e); } };
  later = (ms = 120) => { clearTimeout(this.timer); this.timer = setTimeout(this.load, ms); };
  /** Shows a change at once; the server's list follows. */
  put(id: string, patch: Partial<Photo>) { if (this.snap.byId.has(id)) this.tell(this.snap.photos.map((p) => (p.id === id ? finish({ ...p, ...patch }) : p)), this.snap.ready); }
  drop(ids: string[]) { const s = new Set(ids); this.tell(this.snap.photos.filter((p) => !s.has(p.id)), this.snap.ready); }
}
export const library = new Library();
live.on('files', (m) => {
  if (!library.asked) return; const n: FileNode = m.node; const had = library.snap.byId.get(n.id);
  if (n.kind === 'folder') { if (m.verb !== 'created') library.later(); return; }
  if (!had && !n.mime?.startsWith('image/')) return;
  if (m.verb === 'trashed' || m.verb === 'destroyed') { if (had) library.drop([n.id]); return; }
  if (had && had.rev === n.rev && n.mime?.startsWith('image/')) { library.put(n.id, n as any); return; }
  library.later();
});
live.on('resync', () => { if (library.asked) library.load(); });
export const useLibrary = () => useSyncExternalStore(library.subscribe, () => library.snap);

/** Changes details of a picture: shows at once, goes back if the server refuses. */
export async function change(p: Photo, patch: { name?: string; starred?: boolean; tags?: string[]; meta?: Record<string, any> }) {
  const old = library.snap.byId.get(p.id) || p; const { meta, ...rest } = patch;
  library.put(p.id, { ...rest, ...(meta ? { meta: tidy({ ...old.meta, ...meta }) } : {}) });
  try { const n = await files.update(p.id, patch); library.put(p.id, n as any); return n; } catch (e) { library.put(p.id, { name: old.name, starred: old.starred, tags: old.tags, meta: old.meta }); throw e; }
}
const tidy = (o: Record<string, any>) => { for (const k of Object.keys(o)) if (o[k] === null) delete o[k]; return o; };
/** Runs work over many pictures, a few at a time. Returns how many did not work. */
export async function each<T>(list: T[], fn: (x: T, i: number) => Promise<any>, o: { at?: number; onDone?: (n: number) => void; stopped?: () => boolean } = {}) {
  let i = 0; let done = 0; const bad: any[] = [];
  await Promise.all(Array.from({ length: Math.min(o.at || 4, list.length) }, async () => { while (i < list.length && !o.stopped?.()) { const k = i++; try { await fn(list[k], k); } catch (e) { bad.push(e); } o.onDone?.(++done); } }));
  return bad;
}
export async function trash(list: Photo[]) {
  const ids = list.map((p) => p.id); library.drop(ids); const bad = await each(ids, (id) => files.trash(id)); if (bad.length) { library.load(); os.fail(bad[0], 'Some pictures could not be moved to the Trash.'); if (bad.length === ids.length) return; }
  os.toast(list.length === 1 ? `“${list[0].name}” is in the Trash` : `${plural(list.length, 'picture')} moved to the Trash`, { action: { label: 'Undo', run: async () => { const b = await each(ids, (id) => files.restore(id)); library.load(); if (b.length) os.fail(b[0], 'Not everything could be brought back.'); } } });
}
export async function star(list: Photo[], on = !list.every((p) => p.starred)) { const bad = await each(list.filter((p) => p.starred !== on), (p) => change(p, { starred: on })); if (bad.length) os.fail(bad[0]); }

// ---- small pictures
const made = new Map<string, string>(); const wanted: { key: string; p: Photo; done: ((u: string | null) => void)[] }[] = []; let busy = 0;
export const contentUrl = (p: Pick<Photo, 'id' | 'rev'>) => files.url(p.id, { rev: p.rev });
const small = (p: Photo) => p.w > 0 && p.w * p.h <= 420 * 420 && p.size < 120000;
export const readyThumb = (p: Photo): string | null => made.get(p.hash) || (small(p) ? contentUrl(p) : p.thumb ? `/api/photos/thumb/${p.id}?v=${p.rev}` : null);
const toBlob = (c: HTMLCanvasElement, type: string, q?: number) => new Promise<Blob | null>((r) => c.toBlob(r, type, q));
export async function decode(blob: Blob, o: ImageBitmapOptions = {}): Promise<ImageBitmap | HTMLImageElement> {
  if (!/svg/.test(blob.type)) { try { return await createImageBitmap(blob, { imageOrientation: 'from-image', ...o }); } catch { /* some kinds only open as an image element */ } }
  const url = URL.createObjectURL(blob); const img = new Image();
  try { img.src = url; await img.decode(); if (!img.naturalWidth) { img.width = 1000; img.height = 1000; } return img; } catch { throw new Error('This browser cannot show this picture.'); } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}
export const sizeOf = (i: ImageBitmap | HTMLImageElement) => (i instanceof HTMLImageElement ? { w: i.naturalWidth || i.width, h: i.naturalHeight || i.height } : { w: i.width, h: i.height });
export async function makeSmall(blob: Blob, w: number, h: number, short = 320, long = 960): Promise<{ blob: Blob; w: number; h: number }> {
  let k = w && h ? Math.min(1, short / Math.min(w, h), long / Math.max(w, h)) : 1; const o: ImageBitmapOptions = w && h && k < 1 ? { resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'medium' } : {};
  const img = await decode(blob, o); const s = sizeOf(img); k = Math.min(1, short / Math.min(s.w, s.h), long / Math.max(s.w, s.h)); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(s.w * k)); c.height = Math.max(1, Math.round(s.h * k));
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); if ('close' in img) img.close();
  const out = (await toBlob(c, 'image/webp', 0.82)) || (await toBlob(c, 'image/png')); if (!out) throw new Error('No small picture'); return { blob: out, w: c.width, h: c.height };
}
async function work() {
  while (busy < 2 && wanted.length) {
    const job = wanted.pop()!; if (!job.done.length) continue; busy++; const { p } = job;
    (async () => {
      let url: string | null = null;
      try {
        const res = await fetch(contentUrl(p)); if (!res.ok) throw new Error(String(res.status)); const t = await makeSmall(await res.blob(), p.w, p.h);
        url = URL.createObjectURL(t.blob); made.set(p.hash, url); if (made.size > 500) { const [k, u] = made.entries().next().value!; made.delete(k); setTimeout(() => URL.revokeObjectURL(u), 1000); }
        fetch(`/api/photos/thumb/${p.id}?rev=${p.rev}`, { method: 'PUT', body: t.blob, headers: { 'Content-Type': 'application/octet-stream', 'X-Rolltop-Client': clientId } }).then((r) => { if (r.ok) { const q = library.snap.byId.get(p.id); if (q && q.hash === p.hash) { q.thumb = true; if (!q.w) { q.w = t.w; q.h = t.h; } } } }).catch(() => {});
      } catch { /* shown as a picture that cannot be opened */ }
      job.done.forEach((f) => f(url)); busy--; work();
    })();
  }
}
/** Asks for a small picture. The newest request is made first; the answer stops the request when it is no longer needed. */
export function wantThumb(p: Photo, done: (url: string | null) => void) {
  let job = wanted.find((j) => j.key === p.hash); if (!job) wanted.push((job = { key: p.hash, p, done: [] })); const j = job; j.done.push(done); work();
  return () => { const i = j.done.indexOf(done); if (i >= 0) j.done.splice(i, 1); };
}

// ---- words
const monthName = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }); const dayName = new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); const clock = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' });
export const monthOf = (key: string) => monthName.format(fromStamp(`${key}-01T12:00:00`)); export const longDay = (s: string) => dayName.format(fromStamp(s)); export const timeOf = (s: string) => clock.format(fromStamp(s));
export const coords = (lat: number, lon: number, n = 4) => `${Math.abs(lat).toFixed(n)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(n)}° ${lon < 0 ? 'W' : 'E'}`;
export function kilometres(a: { lat: number; lon: number }, b: { lat: number; lon: number }) { const r = Math.PI / 180; const x = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2; return 12742 * Math.asin(Math.min(1, Math.sqrt(x))); }
export const nameOfPlace = (at: { lat: number; lon: number }, names: PlaceName[]) => { let best: PlaceName | null = null; let d = 3; for (const n of names) { const k = kilometres(at, n); if (k <= d) { best = n; d = k; } } return best; };
export const folderOf = (p: Photo) => p.path.slice(0, p.path.lastIndexOf('/')) || '/';
export const PICTURES = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;

// ---- bringing pictures in
export interface Import { total: number; done: number; name: string }
const sha = async (f: Blob) => { if (!crypto.subtle || f.size > 60e6) return null; const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer())); return [...h].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 24); };
export async function bring(list: File[], tell: (s: Import | null) => void, again = false): Promise<string[]> {
  const good = list.filter((f) => PICTURES.test(f.name)); const heic = list.filter((f) => /\.(heic|heif)$/i.test(f.name)).length;
  if (!good.length) { os.toast(heic ? 'HEIC pictures cannot be shown in a browser. Save them as JPEG on your phone or computer first.' : 'There was no picture in that. JPEG, PNG, WebP, GIF, AVIF, BMP and SVG can be added.', { tone: 'bad', ms: 7000 }); return []; }
  const have = new Set(library.snap.photos.map((p) => p.hash)); const twice: File[] = []; const ids: string[] = []; let folder: FileNode; let done = 0;
  tell({ total: good.length, done: 0, name: good[0].name });
  try { folder = await files.ensure('/Photos'); } catch (e) { tell(null); os.fail(e); return []; }
  const bad = await each(good, async (f) => {
    const h = await sha(f); if (h && have.has(h) && !again) { twice.push(f); return; } if (h) have.add(h);
    const n = await files.upload(folder.id, f, { onProgress: (x) => tell({ total: good.length, done: done + x * 0.95, name: f.name }) }); ids.push(n.id);
    // A picture without a date of its own gets the date of its file instead of "now".
    if (f.lastModified && Date.now() - f.lastModified > 120000) { const { info } = await api.get(`photos/info/${n.id}`); if (!info.taken) await files.update(n.id, { meta: { taken: localStamp(f.lastModified) } }); }
  }, { at: 3, onDone: (n) => { done = n; tell({ total: good.length, done: n, name: good[Math.min(n, good.length - 1)].name }); } });
  tell(null); await library.load(); const left = list.length - good.length;
  const words = [ids.length ? `${plural(ids.length, 'picture')} added` : '', twice.length ? `${ids.length ? twice.length : plural(twice.length, 'picture')} ${twice.length === 1 ? 'was' : 'were'} already here` : '', bad.length ? `${bad.length} did not work` : '', left ? `${plural(left, 'other file')} left out` : ''].filter(Boolean).join(', ');
  os.toast(words, { tone: bad.length ? 'bad' : 'good', ...(twice.length && !again ? { action: { label: 'Add anyway', run: () => { bring(twice, tell, true); } } } : {}) });
  return ids;
}
export function askForPictures(): Promise<File[]> { return new Promise((done) => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/*,.svg'; i.onchange = () => done([...(i.files || [])]); i.oncancel = () => done([]); i.click(); }); }
export function download(url: string, name: string) { const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); }
export const downloadPhotos = (list: Photo[]) => (list.length === 1 ? download(files.url(list[0].id, { download: true }), list[0].name) : download(`/api/files/zip?ids=${list.map((p) => p.id).join(',')}`, 'Photos.zip'));
/** Keeps the page from being opened by a wrong drop and tells whether files are over the window. */
export const hasFiles = (e: { dataTransfer: DataTransfer | null }) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
export function useOnce(fn: () => void) { useEffect(() => { fn(); }, []); } // eslint-disable-line react-hooks/exhaustive-deps
