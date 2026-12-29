import { useCallback, useEffect, useReducer, useRef } from 'react';
import { api, live } from './core';
import type { Args, DeskImpl, FileNode, Ref, Tie, Win } from './types';

let impl: DeskImpl | null = null;
export const provideDesk = (d: DeskImpl) => { impl = d; };
const d = () => { if (!impl) throw new Error('The desk is not ready yet.'); return impl; };
export const os = {
  open: (app: string, args?: Args) => d().open(app, args),
  openFile: (node: FileNode, withApp?: string) => { if (node.kind === 'folder') return d().open('files', { folderId: node.id }); const m = withApp ? { id: withApp } : d().appFor(node); if (m) d().open(m.id, { fileId: node.id }); else d().open('files', { folderId: node.parentId, selectId: node.id, preview: true }); },
  toast: ((t, o) => d().toast(t, o)) as DeskImpl['toast'], confirm: ((o) => d().confirm(o)) as DeskImpl['confirm'], prompt: ((o) => d().prompt(o)) as DeskImpl['prompt'], choose: ((o: any) => d().choose(o)) as DeskImpl['choose'],
  pickFile: ((o) => d().pickFile(o)) as DeskImpl['pickFile'], pickSave: ((o) => d().pickSave(o)) as DeskImpl['pickSave'],
  apps: () => d().apps(), appFor: ((n) => d().appFor(n)) as DeskImpl['appFor'], appsFor: ((n) => d().appsFor(n)) as DeskImpl['appsFor'],
  /** Shows an error a person can act on. */
  fail: (e: any, what = 'That did not work.') => { console.warn(e); d().toast(e?.message && e.status !== undefined ? e.message : what, { tone: 'bad' }); },
  notify: (n: { title: string; body?: string; app?: string; args?: Args }) => api.post('notices', n),
  remindAt: (r: { at: number; title: string; body?: string; app?: string; args?: Args; key: string }) => api.put(`reminders/${encodeURIComponent(r.key)}`, r),
  cancelReminder: (key: string) => api.del(`reminders/${encodeURIComponent(key)}`),
  log: (e: { app: string; verb: string; title: string; args?: Args; key?: string }) => { api.post('daybook', e).catch(() => {}); },
  copy: async (text: string, label?: string) => { try { await navigator.clipboard.writeText(text); } catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; const a = document.activeElement as HTMLElement | null; document.body.append(t); t.select(); document.execCommand('copy'); t.remove(); a?.focus(); } api.post('carbon', { text, label }).catch(() => {}); },
  ties: {
    list: async (r: Pick<Ref, 'type' | 'id'>) => (await api.get(`ties?type=${encodeURIComponent(r.type)}&id=${encodeURIComponent(r.id)}`)).ties as Tie[],
    add: async (a: Ref, b: Ref) => (await api.post('ties', { a, b })).tie as { id: string }, remove: (id: string) => api.del(`ties/${id}`),
  },
};

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = mac ? '⌘' : 'Ctrl';
const typing = (e: KeyboardEvent) => { const t = e.target as HTMLElement; return t?.isContentEditable || /^(TEXTAREA|SELECT)$/.test(t?.tagName) || (t?.tagName === 'INPUT' && !/^(checkbox|radio|range|button|color)$/.test((t as HTMLInputElement).type)); };
export const comboOf = (e: KeyboardEvent) => { const k = e.key === ' ' ? 'space' : e.key.toLowerCase(); const mod = mac ? e.metaKey : e.ctrlKey; return `${mod ? 'mod+' : ''}${e.altKey ? 'alt+' : ''}${e.shiftKey && (k.length > 1 || mod || e.altKey || /[a-z]/.test(k)) ? 'shift+' : ''}${/^key[a-z]$/i.test(e.code) && (mod || e.altKey) ? e.code.slice(3).toLowerCase() : k}`; };
/** Shortcuts of an app. Only for the focused window. Return false from a handler to let the key through. */
export function useKeys(win: Pick<Win, 'focused'>, map: Record<string, (e: KeyboardEvent) => any>) {
  const r = useRef(map); r.current = map; const f = useRef(win.focused); f.current = win.focused;
  useEffect(() => { const h = (e: KeyboardEvent) => { if (!f.current || e.defaultPrevented || document.querySelector('.rt-veil')) return; const c = comboOf(e); const fn = r.current[c]; if (!fn) return; if (typing(e) && !/^(mod|alt)\+|^f\d+$|^escape$/.test(c)) return; if (fn(e) !== false) e.preventDefault(); }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
}
type U<T> = { past: T[]; now: T; next: T[]; tag: string; at: number };
/** An undo stack. Changes with the same `merge` name within a second become one step. */
export function useUndo<T>(initial: T, limit = 200) {
  const [s, go] = useReducer((s: U<T>, a: any): U<T> => {
    if (a.t === 'set') { const v = typeof a.v === 'function' ? a.v(s.now) : a.v; if (v === s.now) return s; const t = Date.now(); if (a.merge && a.merge === s.tag && t - s.at < 1000) return { ...s, now: v, next: [], at: t }; return { past: [...s.past, s.now].slice(-limit), now: v, next: [], tag: a.merge || '', at: t }; }
    if (a.t === 'undo') return s.past.length ? { past: s.past.slice(0, -1), now: s.past[s.past.length - 1], next: [s.now, ...s.next], tag: '', at: 0 } : s;
    if (a.t === 'redo') return s.next.length ? { past: [...s.past, s.now], now: s.next[0], next: s.next.slice(1), tag: '', at: 0 } : s;
    return { past: [], now: a.v, next: [], tag: '', at: 0 };
  }, { past: [], now: initial, next: [], tag: '', at: 0 });
  return { value: s.now, canUndo: s.past.length > 0, canRedo: s.next.length > 0, set: useCallback((v: T | ((p: T) => T), o: { merge?: string } = {}) => go({ t: 'set', v, merge: o.merge }), []), undo: useCallback(() => go({ t: 'undo' }), []), redo: useCallback(() => go({ t: 'redo' }), []), reset: useCallback((v: T) => go({ t: 'reset', v }), []) };
}
export { live };
