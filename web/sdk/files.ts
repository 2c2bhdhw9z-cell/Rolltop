import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, request, live, clientId, onFlush, ApiError } from './core';
import type { FileNode, FileVersion, Win } from './types';

const item = (id: string, rest = '') => `files/item/${encodeURIComponent(id)}${rest}`;
const enc = encodeURIComponent;
type Data = string | Blob | ArrayBuffer | Uint8Array;
const send = async (method: string, path: string, data: Data, keepalive = false) => (await request(method, `/api/${path}`, data, { raw: true, keepalive, headers: { 'Content-Type': 'application/octet-stream' } })).node as FileNode;
export const files = {
  list: async (ref: string = 'root') => (await api.get(`files/list?in=${enc(ref)}`)) as { folder: FileNode; items: FileNode[] },
  tree: async () => (await api.get('files/tree')).folders as FileNode[],
  get: async (id: string) => (await api.get(item(id))).node as FileNode,
  byPath: async (path: string) => { try { return (await api.get(`files/path?path=${enc(path)}`)).node as FileNode; } catch (e: any) { if (e.status === 404) return null; throw e; } },
  byEnding: async (endings: string[]) => (await api.get(`files/by-ending?endings=${enc(endings.join(','))}`)).items as FileNode[],
  mkdir: async (parentId: string, name: string) => (await api.post('files/folder', { parentId, name })).node as FileNode,
  ensure: async (path: string) => (await api.post('files/ensure', { path })).node as FileNode,
  url: (id: string, opts: { download?: boolean; rev?: number } = {}) => `/api/${item(id, '/content')}${opts.download ? '?download' : opts.rev ? `?v=${opts.rev}` : ''}`,
  thumb: (node: FileNode) => `/api/${item(node.id, '/content')}?v=${node.rev}`,
  readBlob: (id: string): Promise<Blob> => rawBlob(id),
  readText: async (id: string) => (await rawBlob(id)).text(),
  readJson: async <T = any>(id: string): Promise<T> => JSON.parse(await (await rawBlob(id)).text()),
  create: (parent: string, name: string, data: Data, o: { onConflict?: 'rename' | 'replace' | 'fail' } = {}) => send('POST', `files/create?in=${enc(parent)}&name=${enc(name)}&conflict=${o.onConflict || 'rename'}`, data),
  write: (id: string, data: Data, o: { rev?: number; keep?: boolean; keepalive?: boolean } = {}) => send('PUT', item(id, `/content?${o.rev !== undefined ? `rev=${o.rev}` : ''}${o.keep ? '&keep' : ''}`), data, o.keepalive),
  update: async (id: string, patch: Partial<Pick<FileNode, 'name' | 'parentId' | 'starred' | 'tags' | 'meta'>> & { onConflict?: 'rename' }) => (await api.patch(item(id), patch)).node as FileNode,
  copy: async (id: string, parentId?: string, name?: string) => (await api.post(item(id, '/copy'), { parentId, name })).node as FileNode,
  trash: async (id: string) => (await api.post(item(id, '/trash'))).node as FileNode,
  restore: async (id: string) => (await api.post(item(id, '/restore'))).node as FileNode,
  destroy: async (id: string) => { await api.del(item(id)); },
  trashed: async () => (await api.get('files/trash')).items as FileNode[],
  emptyTrash: async () => (await api.del('files/trash')).removed as number,
  starred: async () => (await api.get('files/starred')).items as FileNode[],
  recent: async (limit = 40) => (await api.get(`files/recent?limit=${limit}`)).items as FileNode[],
  search: async (q: string, limit = 50, within?: string) => (await api.get(`files/search?q=${enc(q)}&limit=${limit}${within ? `&in=${enc(within)}` : ''}`)).items as FileNode[],
  usage: () => api.get('files/usage'),
  versions: async (id: string) => (await api.get(item(id, '/versions'))) as { current: FileNode; versions: FileVersion[] },
  versionUrl: (id: string, rev: number) => `/api/${item(id, `/versions/${rev}`)}`,
  versionText: async (id: string, rev: number) => { const r = await fetch(files.versionUrl(id, rev)); if (!r.ok) throw new ApiError(r.status, 'not_found', 'That earlier copy was not found.'); return r.text(); },
  restoreVersion: async (id: string, rev: number) => (await api.post(item(id, `/versions/${rev}/restore`))).node as FileNode,
  /** Upload with progress. */
  upload: (parent: string, file: File, o: { onConflict?: 'rename' | 'replace' | 'fail'; onProgress?: (part: number) => void; name?: string; signal?: AbortSignal } = {}) => new Promise<FileNode>((done, bad) => {
    const x = new XMLHttpRequest(); x.open('POST', `/api/files/create?in=${enc(parent)}&name=${enc(o.name || file.name)}&conflict=${o.onConflict || 'rename'}`); x.setRequestHeader('X-Rolltop-Client', clientId); x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => e.lengthComputable && o.onProgress?.(e.loaded / e.total);
    x.onload = () => { let r: any = {}; try { r = JSON.parse(x.responseText); } catch {} if (x.status < 300) done(r.node); else bad(new ApiError(x.status, r.error || 'http', r.message || 'The upload failed.')); };
    x.onerror = () => bad(new ApiError(0, 'offline', 'The desk cannot be reached.')); x.onabort = () => bad(new ApiError(0, 'stopped', 'The upload was stopped.')); if (o.signal?.aborted) { bad(new ApiError(0, 'stopped', 'The upload was stopped.')); return; } o.signal?.addEventListener('abort', () => x.abort(), { once: true }); x.send(file);
  }),
};
async function rawBlob(id: string): Promise<Blob> { const r = await fetch(files.url(id), { credentials: 'same-origin' }); if (!r.ok) { const e = await r.json().catch(() => ({})); throw new ApiError(r.status, e.error || 'http', e.message || 'That file could not be read.'); } return r.blob(); }

/** A live folder listing. `ref` is a folder id or a path. */
export function useFolder(ref: string | null = 'root') {
  const [s, set] = useState<{ folder: FileNode | null; items: FileNode[]; loading: boolean; error: any }>({ folder: null, items: [], loading: true, error: null });
  const cur = useRef(ref); cur.current = ref; const folder = useRef<string | null>(null); const n = useRef(0); const t = useRef<any>(0);
  const reload = useCallback(async () => { if (cur.current === null) return; const my = ++n.current; try { const r = await files.list(cur.current); if (my === n.current) { folder.current = r.folder.id; set({ ...r, loading: false, error: null }); } } catch (error) { if (my === n.current) set((p) => ({ ...p, items: [], loading: false, error })); } }, []);
  useEffect(() => { set((p) => ({ ...p, loading: true })); reload(); }, [ref]);
  useEffect(() => { const a = live.on('files', (m) => { if (!folder.current || m.node.parentId === folder.current || m.oldParentId === folder.current || m.node.id === folder.current || m.verb === 'destroyed' || m.verb === 'restored' || m.node.kind === 'folder') { clearTimeout(t.current); t.current = setTimeout(reload, 60); } }); const b = live.on('resync', reload); return () => { a(); b(); clearTimeout(t.current); }; }, []);
  return { ...s, reload };
}
/** All files with these endings, wherever they are. Live. */
export function useFilesByEnding(endings: string[]) {
  const [s, set] = useState<{ items: FileNode[]; loading: boolean; error: any }>({ items: [], loading: true, error: null }); const key = endings.join(','); const t = useRef<any>(0);
  const reload = useCallback(async () => { try { const items = await files.byEnding(key.split(',')); set({ items, loading: false, error: null }); } catch (error) { set((p) => ({ ...p, loading: false, error })); } }, [key]);
  useEffect(() => { reload(); const a = live.on('files', (m) => { if (m.node.kind === 'folder' || key.split(',').some((e) => m.node.name.toLowerCase().endsWith(e)) || m.oldPath) { clearTimeout(t.current); t.current = setTimeout(reload, 80); } }); const b = live.on('resync', reload); return () => { a(); b(); clearTimeout(t.current); }; }, [reload]);
  return { ...s, reload };
}
export function useFile(id: string | null | undefined) {
  const [s, set] = useState<{ node: FileNode | null; loading: boolean; error: any }>({ node: null, loading: !!id, error: null });
  useEffect(() => { if (!id) { set({ node: null, loading: false, error: null }); return; } let on = true; const go = () => files.get(id).then((node) => on && set({ node, loading: false, error: null }), (error) => on && set({ node: null, loading: false, error })); set((p) => ({ ...p, loading: true })); go(); const a = live.on('files', (m) => { if (m.node.id === id) { if (m.verb === 'destroyed') set({ node: null, loading: false, error: new ApiError(404, 'not_found', 'This file was removed.') }); else set({ node: m.node, loading: false, error: null }); } else if (m.node.kind === 'folder' && m.oldPath) go(); }); const b = live.on('resync', go); return () => { on = false; a(); b(); }; }, [id]);
  return s;
}

// ---- documents
export type DocStatus = 'loading' | 'saved' | 'unsaved' | 'saving' | 'conflict' | 'error';
export interface UseDocument<T> {
  value: T | undefined; set(next: T | ((prev: T) => T)): void; status: DocStatus; error: any; node: FileNode | null; savedAt: number | null;
  /** Grows by one when the content was replaced from outside (another window, an earlier copy). Editors that hold their own state reset on it. */
  external: number;
  saveNow(): Promise<void>; rename(name: string): Promise<void>; reload(): Promise<void>; resolve(which: 'mine' | 'theirs'): Promise<void>;
}
interface DocOptions<T> { parse?: (text: string) => T; serialize?: (value: T) => string; win?: Win; delay?: number }
class DocSession<T> {
  value: T | undefined; status: DocStatus = 'loading'; error: any = null; node: FileNode | null = null; savedAt: number | null = null; external = 0;
  rev = 0; lastText = ''; dirty = false; busy: Promise<void> | null = null; timer: any = 0; firstChange = 0; seenRev = 0; retry = 0; users = 0; subs = new Set<() => void>(); snap: UseDocument<T>; offs: (() => void)[] = [];
  parse: (t: string) => T; serialize: (v: T) => string; delay: number;
  constructor(public id: string, o: DocOptions<T>) {
    this.parse = o.parse || ((t) => t as any); this.serialize = o.serialize || ((v) => (typeof v === 'string' ? v : JSON.stringify(v))); this.delay = o.delay ?? 800; this.snap = this.make();
    this.offs = [live.on('files', (m) => this.onFile(m)), live.on('resync', () => this.check()), onFlush(() => this.flush(true))];
    this.load();
  }
  make(): UseDocument<T> { return { value: this.value, status: this.status, error: this.error, node: this.node, savedAt: this.savedAt, external: this.external, set: this.set, saveNow: () => this.flush(), rename: this.rename, reload: () => this.load(true), resolve: this.resolve }; }
  tell() { this.snap = this.make(); this.subs.forEach((f) => f()); }
  subscribe = (f: () => void) => { this.subs.add(f); return () => { this.subs.delete(f); }; };
  load = async (outside = false) => {
    try { const node = await files.get(this.id); const text = await files.readText(this.id); if (this.dirty && outside) return; this.value = this.parse(text); this.lastText = text; this.node = node; this.rev = this.seenRev = node.rev; this.savedAt = node.modifiedAt; this.status = 'saved'; this.error = null; this.dirty = false; if (outside) this.external++; }
    catch (e) { if (this.value === undefined) this.status = 'error'; this.error = e; }
    this.tell();
  };
  check = async () => { try { const n = await files.get(this.id); if (n.rev > this.rev && !this.dirty && !this.busy) await this.load(true); else if (this.dirty) this.flush(); } catch {} };
  onFile(m: any) {
    if (m.node.id !== this.id) return;
    if (m.verb === 'destroyed' || m.verb === 'trashed') { this.node = m.node; this.error = new ApiError(404, 'gone', m.verb === 'trashed' ? 'This file was moved to the Trash.' : 'This file was removed.'); if (m.verb === 'destroyed') this.status = 'error'; this.tell(); return; }
    this.node = m.node; this.seenRev = Math.max(this.seenRev, m.node.rev); if (m.verb === 'restored') this.error = null;
    if (m.node.rev > this.rev && !this.busy && !this.dirty) this.load(true); else this.tell();
  }
  set = (next: any) => {
    if (this.value === undefined && this.status !== 'saved') return;
    const v = typeof next === 'function' ? next(this.value) : next; if (v === this.value) return;
    this.value = v; if (!this.dirty) this.firstChange = Date.now(); this.dirty = true; if (this.status !== 'conflict') { this.status = this.busy ? 'saving' : 'unsaved'; this.plan(); } this.tell();
  };
  plan(ms = this.delay) { clearTimeout(this.timer); this.timer = setTimeout(() => this.flush(), Date.now() - this.firstChange > 6000 ? 50 : ms); }
  flush = async (leaving = false): Promise<void> => {
    clearTimeout(this.timer);
    if (this.busy) { await this.busy; if (!this.dirty || this.status === 'conflict') return; }
    if (!this.dirty || this.status === 'conflict' || this.value === undefined) return;
    this.busy = this.write(leaving).finally(() => { this.busy = null; }); await this.busy;
    const st = this.status as DocStatus; if (this.dirty && st !== 'conflict' && st !== 'error') this.plan();
    else if (!this.dirty && this.seenRev > this.rev) await this.load(true);
  };
  async write(leaving: boolean) {
    const v = this.value as T; const text = this.serialize(v);
    if (text === this.lastText) { this.dirty = false; this.status = 'saved'; this.tell(); return; }
    this.status = 'saving'; this.tell();
    try {
      const node = await files.write(this.id, text, { rev: this.rev, keepalive: leaving && text.length < 60000 });
      this.lastText = text; this.node = node; this.rev = node.rev; this.seenRev = Math.max(this.seenRev, node.rev); this.savedAt = Date.now(); this.retry = 0; this.error = null; this.dirty = this.value !== v; if (this.dirty) this.firstChange = Date.now(); this.status = this.dirty ? 'unsaved' : 'saved';
    } catch (e: any) {
      if (e.code === 'conflict') { this.status = 'conflict'; this.error = e; }
      else { this.status = 'error'; this.error = e; if (e.status === 0 || e.status >= 500) { this.retry++; clearTimeout(this.timer); this.timer = setTimeout(() => { this.status = 'unsaved'; this.flush(); }, Math.min(15000, 1000 * 2 ** this.retry)); } }
    }
    this.tell();
  }
  resolve = async (which: 'mine' | 'theirs') => {
    const n = await files.get(this.id);
    if (which === 'theirs') { this.dirty = false; this.status = 'saved'; await this.load(true); return; }
    this.rev = n.rev; this.status = 'unsaved'; this.dirty = true; this.lastText = '\u0000'; await this.flush();
  };
  rename = async (name: string) => { this.node = await files.update(this.id, { name }); this.tell(); };
  release() { if (--this.users > 0) return; const end = () => { if (this.users > 0) return; clearTimeout(this.timer); this.offs.forEach((f) => f()); for (const [k, s] of sessions) if (s === this) sessions.delete(k); }; if (this.dirty) this.flush().finally(end); else setTimeout(end, 0); }
}
const sessions = new Map<string, DocSession<any>>();
const EMPTY: UseDocument<any> = { value: undefined, status: 'loading', error: null, node: null, savedAt: null, external: 0, set() {}, async saveNow() {}, async rename() {}, async reload() {}, async resolve() {} };
/** Opens a file as a document: loads, autosaves and never drops an edit. All windows of one app share it. */
export function useDocument<T = string>(fileId: string | null | undefined, o: DocOptions<T> = {}): UseDocument<T> {
  const key = fileId ? `${o.win?.appId || ''}:${fileId}` : ''; const [, force] = useState(0); const ref = useRef<DocSession<T> | null>(null);
  if (key && (!ref.current || sessions.get(key) !== ref.current)) { let s = sessions.get(key); if (!s) sessions.set(key, (s = new DocSession<T>(fileId!, o))); ref.current = s; }
  if (!key) ref.current = null; const s = ref.current;
  useEffect(() => { if (!s) return; s.users++; force((x) => x + 1); const off = o.win?.onBeforeClose(async () => { await s.flush(); return true; }); return () => { off?.(); s.release(); }; }, [s]);
  return useSyncExternalStore(s ? s.subscribe : () => () => {}, () => (s ? s.snap : EMPTY));
}
