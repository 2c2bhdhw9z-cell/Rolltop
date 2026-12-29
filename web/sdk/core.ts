import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { User } from './types';

export const clientId = Math.random().toString(36).slice(2, 12);
export class ApiError extends Error { constructor(public status: number, public code: string, message: string, public extra: any = {}) { super(message); } }
let session = { active: false };
export const setSessionActive = (v: boolean) => { session.active = v; };
const leaving = { v: false };
/** The whole page is reloaded so that nothing of the last person stays in memory. */
export function leavePage() { if (leaving.v) return; leaving.v = true; location.replace('/'); }

export async function request<T = any>(method: string, path: string, body?: any, init: { raw?: boolean; keepalive?: boolean; signal?: AbortSignal; headers?: Record<string, string> } = {}): Promise<T> {
  const headers: Record<string, string> = { 'X-Rolltop-Client': clientId, ...init.headers };
  let payload: BodyInit | undefined;
  if (body !== undefined) { if (init.raw) payload = body; else { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; } }
  let res: Response;
  try { res = await fetch(path.startsWith('/') ? path : `/api/${path}`, { method, headers, body: payload, keepalive: init.keepalive, signal: init.signal, credentials: 'same-origin' }); }
  catch (e: any) { if (e?.name === 'AbortError') throw e; throw new ApiError(0, 'offline', 'The desk cannot be reached. Check the connection.'); }
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  if (!res.ok) {
    const e = isJson ? await res.json().catch(() => ({})) : {};
    if (session.active && (res.status === 423 || (res.status === 401 && e.error === 'signed_out'))) leavePage();
    throw new ApiError(res.status, e.error || 'http', e.message || `The desk answered with an error (${res.status}).`, e);
  }
  return isJson ? res.json() : (res as any);
}
export const api = {
  get: <T = any>(p: string, init?: any) => request<T>('GET', p, undefined, init),
  post: <T = any>(p: string, b: any = {}, init?: any) => request<T>('POST', p, b, init),
  put: <T = any>(p: string, b: any = {}, init?: any) => request<T>('PUT', p, b, init),
  patch: <T = any>(p: string, b: any = {}, init?: any) => request<T>('PATCH', p, b, init),
  del: <T = any>(p: string, init?: any) => request<T>('DELETE', p, undefined, init),
};

// ---- live messages
type Fn = (m: any) => void;
const subs = new Map<string, Set<Fn>>();
let ws: WebSocket | null = null; let tries = 0; let opened = 0; let stopped = false;
let online = true; const onlineSubs = new Set<() => void>();
const setOnline = (v: boolean) => { if (v !== online) { online = v; onlineSubs.forEach((f) => f()); } };
const emit = (type: string, m: any) => subs.get(type)?.forEach((f) => { try { f(m); } catch (e) { console.error(e); } });
export const live = {
  on(type: string, fn: Fn) { let s = subs.get(type); if (!s) subs.set(type, (s = new Set())); s.add(fn); return () => { s!.delete(fn); }; },
  emit,
  send(m: any) { if (ws?.readyState === 1) ws.send(JSON.stringify(m)); },
  start() {
    stopped = false;
    const go = () => {
      if (stopped) return;
      ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/live?client=${clientId}`);
      ws.onopen = () => { tries = 0; setOnline(true); if (opened++) emit('resync', {}); };
      ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.type === 'locked' || m.type === 'signed-out') { flushAll().finally(leavePage); return; } emit(m.type, m); };
      ws.onclose = async () => {
        if (stopped) return;
        setTimeout(() => { if (ws?.readyState !== 1) setOnline(false); }, 2500);
        if (tries++ > 1) { try { const r = await request('GET', '/api/me'); if (!r.user || r.locked) return leavePage(); } catch {} }
        setTimeout(go, Math.min(10000, 400 * 2 ** tries));
      };
    };
    go();
  },
  stop() { stopped = true; ws?.close(); },
};
export const useOnline = () => useSyncExternalStore((f) => { onlineSubs.add(f); return () => { onlineSubs.delete(f); }; }, () => online);
export function useLive(type: string, fn: Fn) { const r = useRef(fn); r.current = fn; useEffect(() => live.on(type, (m) => r.current(m)), [type]); }

// ---- things that must be saved before the page goes away
const flushers = new Set<() => Promise<any> | void>();
export const onFlush = (fn: () => Promise<any> | void) => { flushers.add(fn); return () => { flushers.delete(fn); }; };
export const flushAll = () => Promise.race([Promise.allSettled([...flushers].map(async (f) => f())), new Promise((r) => setTimeout(r, 4000))]);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
window.addEventListener('pagehide', () => { flushAll(); });

// Tabs of the same browser talk to each other: before the lid goes down every tab saves first.
const tabs = 'BroadcastChannel' in window ? new BroadcastChannel('rolltop-tabs') : null;
let lastTouch = Date.now(); let lastTold = 0;
export const touched = () => { lastTouch = Date.now(); if (lastTouch - lastTold > 5000) { lastTold = lastTouch; tabs?.postMessage({ t: 'touch' }); } };
export const idleFor = () => Date.now() - lastTouch;
if (tabs) tabs.onmessage = (e) => { if (e.data?.t === 'touch') lastTouch = Date.now(); else if (e.data?.t === 'save') flushAll().then(() => tabs.postMessage({ t: 'saved' })); };
/** Saves everything in this tab and gives the other tabs a moment to do the same. */
export async function flushEverywhere() { tabs?.postMessage({ t: 'save' }); await Promise.all([flushAll(), new Promise((r) => setTimeout(r, tabs ? 350 : 0))]); }

// ---- who is here
let me: User | null = null; const meSubs = new Set<() => void>();
export const setMe = (u: User | null) => { me = u; meSubs.forEach((f) => f()); };
export const getMe = () => me!;
export const useMe = () => useSyncExternalStore((f) => { meSubs.add(f); return () => { meSubs.delete(f); }; }, () => me!);
let users: User[] = []; let usersAsked = false; const userSubs = new Set<() => void>();
const loadUsers = () => api.get('users').then((r) => { users = r.users; const mine = users.find((u) => u.id === me?.id); if (mine) setMe({ ...me!, ...mine }); userSubs.forEach((f) => f()); }).catch(() => {});
live.on('users', () => { if (usersAsked) loadUsers(); }); live.on('resync', () => { if (usersAsked) loadUsers(); });
live.on('presence', (m) => { users = users.map((u) => (u.id === m.userId ? { ...u, online: m.online } : u)); userSubs.forEach((f) => f()); });
/** Everybody with an account on this desk, including yourself. */
export const useUsers = () => useSyncExternalStore((f) => { userSubs.add(f); if (!usersAsked) { usersAsked = true; loadUsers(); } return () => { userSubs.delete(f); }; }, () => users);
