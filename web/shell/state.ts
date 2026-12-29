// What is on the desk: drawers (workspaces) and windows. Kept on the server, so it is the same desk everywhere.
import { useSyncExternalStore } from 'react';
import { apps } from 'rt:apps';
import type { Args, Manifest } from '@rt/sdk';
import { api, onFlush } from '../sdk/core';
import { getSetting, setSetting } from '../sdk/data';

export type Place = 'free' | 'full' | 'left' | 'right' | 'tl' | 'tr' | 'bl' | 'br';
export interface WinState { id: string; app: string; args: Args; state: Record<string, any>; x: number; y: number; w: number; h: number; place: Place; tucked: boolean; z: number; drawer: string; title: string }
export interface Drawer { id: string; name: string }
export interface DeskState { drawers: Drawer[]; current: string; wins: WinState[] }
export const appById = new Map(apps.map((a) => [a.id, a]));
export const allApps = () => apps.filter((a) => !a.hidden);
export const DEFAULT_PINS = ['files', 'notes', 'write', 'tasks', 'calendar', 'sheets', 'post', 'chat', 'photos', 'board', 'code', 'player'];

let s: DeskState = { drawers: [{ id: 'd1', name: 'Desk' }], current: 'd1', wins: [] };
const subs = new Set<() => void>(); let loaded = false; let timer: any = 0; let sent = '';
export const badges = new Map<string, Map<string, number>>(); let badgeSnap: Record<string, number> = {};
export const closers = new Map<string, Set<() => boolean | Promise<boolean>>>();
export const surface = { w: 1200, h: 700, narrow: false };
const id = () => Math.random().toString(36).slice(2, 9);
const tell = () => subs.forEach((f) => f());
const save = (keepalive = false) => { clearTimeout(timer); if (!loaded) return; const body = JSON.stringify({ state: s }); if (body === sent) return; sent = body; return api.put('desk', { state: s }, { keepalive: keepalive && body.length < 60000 }).catch(() => { sent = ''; }); };
onFlush(() => save(true));
export const get = () => s;
export function set(next: Partial<DeskState>) { s = { ...s, ...next }; tell(); clearTimeout(timer); timer = setTimeout(save, 700); }
export const useDesk = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => s);
export async function loadDesk() {
  try {
    const r = await api.get('desk'); const v = r.state as DeskState | null;
    if (v?.drawers?.length && Array.isArray(v.wins)) s = { drawers: v.drawers, current: v.drawers.some((d) => d.id === v.current) ? v.current : v.drawers[0].id, wins: v.wins.filter((w) => appById.has(w.app) && v.drawers.some((d) => d.id === w.drawer)).map((w) => ({ ...w, args: w.args || {}, state: w.state || {} })) };
  } catch (e) { console.warn('The saved desk could not be read', e); }
  loaded = true; tell();
}
const top = () => s.wins.reduce((m, w) => Math.max(m, w.z), 0);
export const focused = (d = s) => d.wins.filter((w) => w.drawer === d.current && !w.tucked).sort((a, b) => b.z - a.z)[0] || null;
export const patch = (wid: string, p: Partial<WinState>) => { let hit = false; const wins = s.wins.map((w) => (w.id === wid ? ((hit = true), { ...w, ...p }) : w)); if (hit) set({ wins }); };
export function focus(wid: string) { const w = s.wins.find((x) => x.id === wid); if (!w) return; const f = focused(); if (f?.id === wid && !w.tucked && w.drawer === s.current) return; set({ current: w.drawer, wins: s.wins.map((x) => (x.id === wid ? { ...x, tucked: false, z: top() + 1 } : x)) }); }
export const tuck = (wid: string, v = true) => (v ? patch(wid, { tucked: true }) : focus(wid));
export function open(appId: string, args: Args = {}) {
  const m = appById.get(appId); if (!m) return false; const own = s.wins.filter((w) => w.app === appId);
  const there = m.single ? own[0] : args.fileId ? own.find((w) => (w.state.fileId ?? w.args.fileId) === args.fileId) : undefined;
  if (there) { if (Object.keys(args).length) patch(there.id, { args: { ...args } }); focus(there.id); return true; }
  const margin = 12; const w = Math.min(m.size.w, Math.max(300, surface.w - margin * 2)); const h = Math.min(m.size.h, Math.max(260, surface.h - margin * 2));
  const n = s.wins.filter((x) => x.drawer === s.current && !x.tucked).length % 7;
  const x = Math.max(margin, Math.min(surface.w - w - margin, Math.round((surface.w - w) / 2) + (n - 2) * 28 * (n ? 1 : 0))); const y = Math.max(margin, Math.min(surface.h - h - margin, Math.round((surface.h - h) / 3) + (n ? (n - 1) * 26 : 0)));
  set({ wins: [...s.wins, { id: id(), app: appId, args, state: {}, x, y, w, h, place: 'free', tucked: false, z: top() + 1, drawer: s.current, title: m.name }] }); return true;
}
export async function close(wid: string) {
  for (const fn of closers.get(wid) || []) { try { if (!(await fn())) return false; } catch (e) { console.error(e); } }
  closers.delete(wid); for (const b of badges.values()) b.delete(wid); tellBadges(); set({ wins: s.wins.filter((w) => w.id !== wid) }); return true;
}
export async function closeAll(list: WinState[]) { for (const w of list) if (!(await close(w.id))) return false; return true; }
// ---- drawers
export const goDrawer = (did: string) => { if (s.drawers.some((d) => d.id === did)) set({ current: did }); };
export function addDrawer(name?: string) { const d = { id: `d${id()}`, name: name || nextName() }; set({ drawers: [...s.drawers, d], current: d.id }); return d; }
const nextName = () => { let i = s.drawers.length + 1; while (s.drawers.some((d) => d.name === `Drawer ${i}`)) i++; return `Drawer ${i}`; };
export const renameDrawer = (did: string, name: string) => name.trim() && set({ drawers: s.drawers.map((d) => (d.id === did ? { ...d, name: name.trim().slice(0, 40) } : d)) });
export async function removeDrawer(did: string) { if (s.drawers.length < 2) return; const into = s.drawers.find((d) => d.id !== did)!.id; set({ drawers: s.drawers.filter((d) => d.id !== did), current: s.current === did ? into : s.current, wins: s.wins.map((w) => (w.drawer === did ? { ...w, drawer: into } : w)) }); }
export const moveDrawer = (did: string, to: number) => { const d = s.drawers.find((x) => x.id === did); if (!d) return; const rest = s.drawers.filter((x) => x.id !== did); rest.splice(Math.max(0, to), 0, d); set({ drawers: rest }); };
export const sendToDrawer = (wid: string, did: string) => patch(wid, { drawer: did, z: top() + 1 });
// ---- numbers on the pigeonholes
const badgeSubs = new Set<() => void>(); const tellBadges = () => { badgeSnap = Object.fromEntries([...badges].map(([a, m]) => [a, Math.max(0, ...m.values())])); badgeSubs.forEach((f) => f()); };
export const setBadge = (app: string, key: string, n: number) => { let m = badges.get(app); if (!m) badges.set(app, (m = new Map())); if (m.get(key) === n) return; m.set(key, n); tellBadges(); };
export const useBadges = () => useSyncExternalStore((f) => { badgeSubs.add(f); return () => { badgeSubs.delete(f); }; }, () => badgeSnap);
// ---- places
export function rectFor(p: Place, w: Pick<WinState, 'x' | 'y' | 'w' | 'h'>) {
  const g = 8; const W = surface.w; const H = surface.h; const hw = Math.floor((W - g * 3) / 2); const hh = Math.floor((H - g * 3) / 2);
  if (surface.narrow || p === 'full') return { x: 0, y: 0, w: W, h: H };
  if (p === 'left') return { x: g, y: g, w: hw, h: H - g * 2 }; if (p === 'right') return { x: g * 2 + hw, y: g, w: W - hw - g * 3, h: H - g * 2 };
  if (p !== 'free') return { x: p[1] === 'l' ? g : g * 2 + hw, y: p[0] === 't' ? g : g * 2 + hh, w: hw, h: hh };
  const ww = Math.min(w.w, W); const hhh = Math.min(w.h, H); return { x: Math.max(-ww + 120, Math.min(W - 90, w.x)), y: Math.max(0, Math.min(H - 36, w.y)), w: ww, h: hhh };
}
export const pins = () => (getSetting<string[]>('desk.pins', DEFAULT_PINS)).filter((a) => appById.has(a));
export const setPins = (l: string[]) => setSetting('desk.pins', l);
/** The endings an app can open, longest match first, and the app the person chose for one (Settings, "Opening files"). */
export const endingOf = (name: string) => { const l = name.toLowerCase(); const i = l.lastIndexOf('.'); return i > 0 ? l.slice(i) : ''; };
export const appsFor = (n: { name: string; kind: string; mime: string | null }): Manifest[] => {
  if (n.kind === 'folder') return [appById.get('files')!].filter(Boolean);
  const l = n.name.toLowerCase(); const end = endingOf(l); const own = getSetting<Record<string, string>>('desk.defaults', {})[end]; const rank = (id: string) => (id === own ? 2 : PREFER[end] === id ? 1 : 0);
  return apps.map((a) => ({ a, at: (a.opens || []).findIndex((e) => l.endsWith(e)) })).filter((x) => x.at >= 0).sort((p, q) => rank(q.a.id) - rank(p.a.id) || p.at - q.at).map((x) => x.a);
};
/** The app that opens an ending as long as the person has not chosen another. */
export const usualApp = (end: string): Manifest | undefined => { const all = apps.map((a) => ({ a, at: (a.opens || []).findIndex((e) => end.endsWith(e)) })).filter((x) => x.at >= 0); return (all.find((x) => x.a.id === PREFER[end]) || all.sort((p, q) => p.at - q.at)[0])?.a; };
/** Who opens an ending first when several apps can. */
const PREFER: Record<string, string> = { '.md': 'notes', '.txt': 'write', '.csv': 'sheets', '.png': 'photos', '.jpg': 'photos', '.jpeg': 'photos', '.webp': 'photos', '.gif': 'photos', '.svg': 'photos', '.pdf': 'reader', '.html': 'code', '.json': 'code', '.js': 'code', '.css': 'code', '.wav': 'player', '.mp3': 'player' };
