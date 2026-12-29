// Three small memories of this page: what was copied, where the person typed last, and what went wrong.
// Used by Carbon copies and the Engine room. Nothing here is stored in the browser.
import { useSyncExternalStore } from 'react';
import { api } from '../sdk/core';
import * as D from './state';

// ---- what was copied with the keyboard or the menu of the browser becomes a carbon copy (os.copy does it by itself)
const frame = (n: EventTarget | null) => (n instanceof Element ? n : (n as Node | null)?.parentElement)?.closest<HTMLElement>('.rt-window') || null;
function onCopy(e: ClipboardEvent) {
  const w = frame(e.target); if (!w || w.dataset.app === 'carbon') return; const t = e.target as HTMLInputElement; let text = '';
  if (e.defaultPrevented) text = e.clipboardData?.getData('text/plain') || '';
  else if (/^(INPUT|TEXTAREA)$/.test(t.tagName || '')) { if (t.type === 'password') return; try { text = t.value.slice(t.selectionStart ?? 0, t.selectionEnd ?? 0); } catch { return; } } else text = String(getSelection() || '');
  if (text.trim() && text.length < 190000) api.post('carbon', { text, app: w.dataset.app }).catch(() => {});
}
// ---- where the person typed last
let field: { el: HTMLElement; win: string; app: string; range: Range | null } | null = null; const fieldSubs = new Set<() => void>();
const editable = (n: EventTarget | null): HTMLElement | null => { const el = n as HTMLElement; if (!el?.closest) return null; if (el.tagName === 'TEXTAREA') return el; if (el.tagName === 'INPUT') return /^(text|search|url|tel|email|number|)$/.test((el as HTMLInputElement).type) ? el : null; return el.isContentEditable ? (el.closest('[contenteditable]:not([contenteditable=false])') as HTMLElement) : null; };
function onFocus(e: FocusEvent) { const el = editable(e.target); const w = el && frame(el); if (!el || !w || w.dataset.app === 'carbon' || (el as HTMLInputElement).readOnly) return; field = { el, win: w.dataset.win!, app: w.dataset.app!, range: null }; fieldSubs.forEach((f) => f()); }
function onSelect() { const s = getSelection(); if (field?.el.isContentEditable && s?.rangeCount && field.el.contains(s.anchorNode)) field.range = s.getRangeAt(0).cloneRange(); }
const alive = () => (field?.el.isConnected && D.get().wins.some((w) => w.id === field!.win) ? field : null);
/** The window that would get a paste, or null. */
export const useLastField = () => { const d = D.useDesk(); useSyncExternalStore((f) => { fieldSubs.add(f); return () => { fieldSubs.delete(f); }; }, () => field); const f = alive(); const w = f && d.wins.find((x) => x.id === f.win); return w ? { app: w.app, title: w.title } : null; };
/** Puts text where the person typed last. False when there is no such place any more. */
export async function pasteInto(text: string): Promise<boolean> {
  const f = alive(); if (!f) return false; const { el, range } = f; D.focus(f.win); await new Promise((r) => setTimeout(r, 80)); el.focus(); if (!el.isConnected) return false;
  if (range && el.isContentEditable) { const s = getSelection(); if (s && !el.contains(s.anchorNode)) { s.removeAllRanges(); s.addRange(range); } }
  // Editors with their own paste (documents, code, sheets) take the event; a plain field does not, and gets the text typed in.
  const data = new DataTransfer(); data.setData('text/plain', text); const ev = new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true });
  if (el.dispatchEvent(ev)) document.execCommand('insertText', false, el.tagName === 'INPUT' ? text.replace(/\s*\n\s*/g, ' ') : text);
  return true;
}
// ---- what went wrong
export interface Trouble { id: number; at: number; text: string; where: string; count: number }
let troubles: Trouble[] = []; let n = 0; const subs = new Set<() => void>();
const say = (v: any): string => (v instanceof Error ? v.message : typeof v === 'string' ? v : v?.message || (() => { try { return JSON.stringify(v); } catch { return String(v); } })()) || 'Unknown';
function note(text: string, where: string) { text = text.slice(0, 600); const last = troubles[0]; troubles = last && last.text === text && last.where === where ? [{ ...last, at: Date.now(), count: last.count + 1 }, ...troubles.slice(1)] : [{ id: ++n, at: Date.now(), text, where, count: 1 }, ...troubles].slice(0, 100); setTimeout(() => subs.forEach((f) => f())); }
export const useTroubles = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => troubles);
export const clearTroubles = () => { troubles = []; subs.forEach((f) => f()); };
export const troubleList = () => troubles;

let on = false;
export function startTracking() {
  if (on) return; on = true; document.addEventListener('copy', onCopy); document.addEventListener('cut', onCopy); document.addEventListener('focusin', onFocus); document.addEventListener('selectionchange', onSelect);
  window.addEventListener('error', (e) => { if (e.message && !/ResizeObserver loop/.test(e.message)) note(e.message, e.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : 'Page'); }); window.addEventListener('unhandledrejection', (e) => note(say(e.reason), 'Page'));
  const err = console.error; console.error = (...a) => { err.apply(console, a); note(a.map(say).join(' '), 'Program'); };
  const warn = console.warn; console.warn = (...a) => { warn.apply(console, a); const e = a.find((x) => x instanceof Error) as any; if (e) note(say(e), e.status !== undefined ? 'Request' : 'Program'); };
}
