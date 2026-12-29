// Small helpers shared by the kit.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';

export type ClassValue = string | false | null | undefined;
export const cx = (...parts: ClassValue[]) => parts.filter(Boolean).join(' ');

export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
const KEY_NAMES: Record<string, string> = {
  mod: isMac ? '⌘' : 'Ctrl', ctrl: isMac ? '⌃' : 'Ctrl', cmd: '⌘', meta: '⌘', alt: isMac ? '⌥' : 'Alt', shift: isMac ? '⇧' : 'Shift',
  escape: 'Esc', esc: 'Esc', enter: 'Enter', delete: 'Del', backspace: 'Backspace', space: 'Space', tab: 'Tab',
  arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→', up: '↑', down: '↓', left: '←', right: '→', plus: '+', pageup: 'PgUp', pagedown: 'PgDn',
};
/** 'mod+shift+z' becomes 'Ctrl+Shift+Z' or '⌘⇧Z'. Text that is already readable is left alone. */
export function formatKeys(keys: string): string {
  const parts = keys.split('+').map((k) => k.trim()).filter(Boolean);
  if (keys.endsWith('+') && keys.length > 1) parts.push('+');
  const names = parts.map((p) => KEY_NAMES[p.toLowerCase()] ?? (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1)));
  return names.join(isMac ? '' : '+');
}

/* ---- colour ---- */

export type Rgb = [number, number, number];
export function parseHex(hex: string): Rgb | null {
  let h = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(h)) h = [...h].map((x) => x + x).join('');
  if (!/^[0-9a-f]{6}$/i.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export const toHex = (rgb: Rgb) => '#' + rgb.map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase();
const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a: string, b: string): number {
  const x = parseHex(a), y = parseHex(b);
  if (!x || !y) return 1;
  const [hi, lo] = [luminance(x), luminance(y)].sort((m, n) => n - m);
  return (hi + 0.05) / (lo + 0.05);
}
/** The text colour that reads best on a fill. Always at least 4.5:1. */
export function readableOn(fill: string): string {
  const light = '#FFFFFF', dark = '#101626';
  return contrast(fill, light) >= 4.5 ? light : contrast(fill, dark) >= contrast(fill, light) ? dark : light;
}
export function hexToHsv(hex: string): [h: number, s: number, v: number] {
  const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map((v) => v / 255) as Rgb;
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, max === 0 ? 0 : d / max, max];
}
export function hsvToHex(h: number, s: number, v: number): string {
  const f = (n: number) => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; };
  return toHex([f(5), f(3), f(1)]);
}

/* ---- hooks ---- */

/** Always the newest function, with an identity that never changes. */
export function useLatest<A extends unknown[], R>(fn: ((...args: A) => R) | undefined): (...args: A) => R | undefined {
  const ref = useRef(fn);
  useLayoutEffect(() => { ref.current = fn; });
  return useCallback((...args: A) => ref.current?.(...args), []);
}

export function useSize(ref: RefObject<HTMLElement | null>): { width: number; height: number } {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize((s) => (s.width === el.clientWidth && s.height === el.clientHeight ? s : { width: el.clientWidth, height: el.clientHeight }));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return size;
}

const readScale = () => Number(getComputedStyle(document.documentElement).getPropertyValue('--scale')) || 1;
/** The text size chosen in Settings: 1 is normal. */
export function useScale(): number {
  return useSyncExternalStore(
    (tell) => { const mo = new MutationObserver(tell); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] }); return () => mo.disconnect(); },
    readScale,
  );
}

/** True once `on` has been true for `ms`. Keeps spinners from flashing. */
export function useDelayed(on: boolean, ms: number) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!on) { setLate(false); return; }
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [on, ms]);
  return late;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"]),[contenteditable="true"],[contenteditable=""]';
export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest('[inert]'));
}
/** Keeps Tab inside `root`. Call from a keydown handler. */
export function trapTab(e: { key: string; shiftKey: boolean; preventDefault(): void }, root: HTMLElement) {
  if (e.key !== 'Tab') return;
  const all = focusables(root);
  if (!all.length) { e.preventDefault(); root.focus(); return; }
  const at = document.activeElement as HTMLElement | null;
  const first = all[0], last = all[all.length - 1];
  if (e.shiftKey && (at === first || at === root || !root.contains(at))) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && (at === last || !root.contains(at))) { e.preventDefault(); first.focus(); }
}

/** Stops an event from reaching React parents of a portal, while the page still sees it. */
export function contain(e: { isPropagationStopped(): boolean }) {
  e.isPropagationStopped = () => true;
}

/** Keys pressed inside a dialog or popover are not meant for the app behind it. The desk's own (find, lock, drawers) still work. */
export function keepKeys(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; nativeEvent: Event; isPropagationStopped(): boolean }) {
  contain(e);
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if ((mod && k === 'k') || (mod && e.shiftKey && k === 'l') || (e.altKey && /^[1-9]$/.test(k)) || (mod && e.altKey)) return;
  e.nativeEvent.stopPropagation();
}
