import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { api, live, clientId, onFlush } from './core';
import type { Rec } from './types';

// ---- records
class Collection {
  items: Rec<any>[] = []; ready = false; error: any = null; asked = false; subs = new Set<() => void>(); snap: any = { items: this.items, ready: false, error: null };
  waiting = new Set<Promise<any>>();
  constructor(public name: string) {}
  tell() { this.snap = { items: this.items, ready: this.ready, error: this.error }; this.subs.forEach((f) => f()); }
  load = async () => { this.asked = true; try { const r = await api.get(`records/${this.name}`); this.items = r.items; this.ready = true; this.error = null; } catch (e) { this.error = e; } this.tell(); };
  subscribe = (f: () => void) => { this.subs.add(f); if (!this.asked) this.load(); return () => { this.subs.delete(f); }; };
  merge(put: Rec<any>[], removed: string[]) {
    const m = new Map(this.items.map((i) => [i.id, i])); put.forEach((r) => m.set(r.id, r)); removed.forEach((id) => m.delete(id)); this.items = [...m.values()]; this.tell();
  }
  async track<T>(p: Promise<T>) { this.waiting.add(p); try { return await p; } finally { this.waiting.delete(p); } }
}
const collections = new Map<string, Collection>();
const col = (name: string) => { let c = collections.get(name); if (!c) collections.set(name, (c = new Collection(name))); return c; };
live.on('records', (m) => { if (m.from === clientId) return; const c = collections.get(m.collection); if (c?.asked) c.merge(m.put, m.removed); });
live.on('resync', () => collections.forEach((c) => c.asked && c.load()));
onFlush(() => Promise.allSettled([...collections.values()].flatMap((c) => [...c.waiting])));
export const newId = () => { const a = new Uint8Array(9); crypto.getRandomValues(a); return [...a].map((b) => (b % 36).toString(36)).join('') + Date.now().toString(36).slice(-4); };

export interface Store<T> {
  put(data: Partial<T> & { id?: string }): Promise<Rec<T>>; putMany(list: (Partial<T> & { id?: string })[]): Promise<Rec<T>[]>;
  patch(id: string, data: { [K in keyof T]?: T[K] | null } & Record<string, any>): Promise<Rec<T>>; remove(id: string | string[]): Promise<void>;
  all(): Promise<Rec<T>[]>; get(id: string): Rec<T> | undefined;
}
/** Small changes still arrive when the page is closed or reloaded right after them. */
const small = (d: any) => ({ keepalive: JSON.stringify(d).length < 8000 });
/** A per-user collection on the server. Changes show at once and roll back if the server refuses. */
export function store<T = Record<string, any>>(name: string): Store<T> {
  const c = col(name);
  const putMany = async (list: any[]) => {
    const t = Date.now(); const before = new Map(c.items.map((i) => [i.id, i]));
    const recs = list.map((d) => ({ createdAt: before.get(d.id)?.createdAt ?? t, ...d, id: d.id || newId(), updatedAt: t }));
    c.merge(recs, []);
    try { const r = await c.track(api.post(`records/${name}`, { items: recs }, small(recs))); return r.items; }
    catch (e) { c.merge(recs.map((r) => before.get(r.id)).filter(Boolean) as any, recs.filter((r) => !before.has(r.id)).map((r) => r.id)); throw e; }
  };
  return {
    putMany, put: async (d) => (await putMany([d]))[0],
    async patch(id, d) {
      const old = c.items.find((i) => i.id === id);
      if (old) { const next: any = { ...old, ...d, updatedAt: Date.now() }; for (const k of Object.keys(next)) if (next[k] === null) delete next[k]; c.merge([next], []); }
      try { return (await c.track(api.patch(`records/${name}/${encodeURIComponent(id)}`, d, small(d)))).item; } catch (e) { if (old) c.merge([old], []); throw e; }
    },
    async remove(ids) {
      const list = Array.isArray(ids) ? ids : [ids]; const old = c.items.filter((i) => list.includes(i.id)); c.merge([], list);
      try { await c.track(api.post(`records/${name}/remove`, { ids: list })); } catch (e) { c.merge(old, []); throw e; }
    },
    async all() { if (!c.ready) await c.load(); return c.items; }, get: (id) => c.items.find((i) => i.id === id),
  };
}
export function useCollection<T = Record<string, any>>(name: string): { items: Rec<T>[]; ready: boolean; error: any } { const c = col(name); return useSyncExternalStore(c.subscribe, () => c.snap); }

// ---- settings
let settings: Record<string, any> = {}; const setSubs = new Set<() => void>(); const queue: Record<string, any> = {}; let timer: any = 0; let inFlight: Promise<any> = Promise.resolve();
const tellSettings = () => setSubs.forEach((f) => f());
export const loadSettings = async () => { settings = { ...(await api.get('settings')).settings, ...queue }; tellSettings(); };
live.on('settings', (m) => { if (m.from === clientId) return; settings = { ...settings }; for (const [k, v] of Object.entries(m.set)) if (!(k in queue)) { if (v === null) delete settings[k]; else settings[k] = v; } tellSettings(); });
live.on('resync', () => { loadSettings().catch(() => {}); });
const push = (keepalive = false) => { clearTimeout(timer); const set = { ...queue }; const keys = Object.keys(set); if (!keys.length) return inFlight; keys.forEach((k) => delete queue[k]); const s = JSON.stringify(set); inFlight = api.patch('settings', set, { keepalive: keepalive || s.length < 50000 }).catch((e) => { for (const k of keys) if (!(k in queue)) queue[k] = set[k]; if (e.status === 0 || e.status >= 500) timer = setTimeout(push, 4000); }); return inFlight; };
export const getSetting = <T,>(key: string, fallback: T): T => (key in settings ? settings[key] : fallback);
export function setSetting(key: string, value: any) { settings = { ...settings }; if (value === undefined || value === null) { delete settings[key]; queue[key] = null; } else { settings[key] = value; queue[key] = value; } tellSettings(); clearTimeout(timer); timer = setTimeout(push, 250); }
onFlush(() => push(true));
/** A small per-user setting, live in all windows and tabs. */
export function useSetting<T>(key: string, fallback: T): [T, (v: T | ((p: T) => T)) => void] {
  const v = useSyncExternalStore((f) => { setSubs.add(f); return () => { setSubs.delete(f); }; }, () => settings[key]);
  const first = useMemo(() => fallback, []); // keep a stable fallback object
  const value = v === undefined ? first : v;
  const set = useCallback((n: any) => setSetting(key, typeof n === 'function' ? n(getSetting(key, first)) : n), [key]);
  return [value, set];
}
/** Loads something again when `deps` change, when `reload` is called and when the connection returns. */
export function useNow(everyMs = 1000) { return useSyncExternalStore(useCallback((f) => { const t = setInterval(f, Math.min(everyMs, 1000)); return () => clearInterval(t); }, [everyMs]), () => Math.floor(Date.now() / everyMs) * everyMs); }
export function useWarmCollection(name: string) { useEffect(() => { const c = col(name); if (!c.asked) c.load(); }, [name]); }
