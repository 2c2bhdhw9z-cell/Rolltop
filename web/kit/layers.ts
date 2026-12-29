// One stack for everything that floats: menus, popovers, dialogs. The top one reacts to Escape and to clicks outside.
import { useEffect, useLayoutEffect, type RefObject } from 'react';
import { clamp, useLatest } from './util';

export interface Layer {
  /** Is this node part of the layer or its trigger? A click there does not close it. */
  contains(node: Node): boolean;
  /** Is this node inside the floating element itself, which handles its own Escape? */
  holds(node: Node): boolean;
  close(reason: 'escape' | 'outside'): void;
  /** Dialogs stay open when something else is clicked. */
  sticky?: boolean;
  /** Should Escape pressed at this node (outside the layer) close it? */
  hearsEscapeFrom?(node: Node): boolean;
}

/** Floating elements carry data-rk-layer, because a portal puts them far from their trigger. */
export const inLayer = (id: string, node: Node) => node instanceof Element && !!node.closest(`[data-rk-layer="${id}"]`);

const stack: Layer[] = [];
let listening = false;

function onPointerDown(e: Event) {
  const node = e.target as Node;
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    if (!layer || layer.contains(node)) return;
    if (layer.sticky) continue;
    layer.close('outside');
  }
}
function onKeyDown(e: KeyboardEvent) {
  if (e.key !== 'Escape' || e.isComposing) return;
  const node = e.target as Node;
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    // Focus inside: the layer's own handler reacts, after any field in it had its turn.
    if (layer.holds(node)) return;
    if (layer.hearsEscapeFrom && !layer.hearsEscapeFrom(node)) continue;
    e.preventDefault();
    e.stopPropagation();
    layer.close('escape');
    return;
  }
}
// A click into an iframe never reaches this page, but it takes the focus.
function onBlur() {
  if (document.activeElement?.tagName !== 'IFRAME') return;
  const frame = document.activeElement;
  for (let i = stack.length - 1; i >= 0; i--) {
    const layer = stack[i];
    if (layer.contains(frame)) return;
    if (!layer.sticky) layer.close('outside');
  }
}

export function pushLayer(layer: Layer): () => void {
  if (!listening) {
    listening = true;
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('blur', onBlur);
  }
  stack.push(layer);
  return () => {
    const i = stack.indexOf(layer);
    if (i >= 0) stack.splice(i, 1);
  };
}

export function useLayer(open: boolean, layer: Layer) {
  const contains = useLatest(layer.contains), holds = useLatest(layer.holds), close = useLatest(layer.close), hears = useLatest(layer.hearsEscapeFrom);
  const picky = !!layer.hearsEscapeFrom, sticky = layer.sticky;
  useEffect(() => {
    if (!open) return;
    return pushLayer({
      contains: (n) => !!contains(n), holds: (n) => !!holds(n), close: (r) => void close(r), sticky,
      hearsEscapeFrom: picky ? (n) => !!hears(n) : undefined,
    });
  }, [open, contains, holds, close, hears, picky, sticky]);
}

export type Side = 'bottom' | 'top' | 'right' | 'left';
export type Align = 'start' | 'centre' | 'end';
export interface Box { left: number; top: number; right: number; bottom: number }

const EDGE = 8;

/** Puts `el` next to `anchor`, flipped or shifted so that it stays in view. */
export function place(el: HTMLElement, anchor: Box, side: Side = 'bottom', align: Align = 'start', gap = 4) {
  const vw = document.documentElement.clientWidth, vh = window.innerHeight;
  el.style.maxHeight = '';
  const w = el.offsetWidth, h = el.offsetHeight;
  const room = { bottom: vh - EDGE - anchor.bottom - gap, top: anchor.top - gap - EDGE, right: vw - EDGE - anchor.right - gap, left: anchor.left - gap - EDGE };
  let left: number, top: number, limit = vh - 2 * EDGE;
  if (side === 'bottom' || side === 'top') {
    const other = side === 'bottom' ? 'top' : 'bottom';
    const use = h <= room[side] || room[side] >= room[other] ? side : other;
    limit = Math.max(room[use], 120);
    const height = Math.min(h, limit);
    top = use === 'bottom' ? anchor.bottom + gap : anchor.top - gap - height;
    left = align === 'start' ? anchor.left : align === 'end' ? anchor.right - w : (anchor.left + anchor.right - w) / 2;
    el.dataset.side = use;
    top = clamp(top, EDGE, Math.max(EDGE, vh - EDGE - height));
  } else {
    const other = side === 'right' ? 'left' : 'right';
    const use = w <= room[side] || room[side] >= room[other] ? side : other;
    left = use === 'right' ? anchor.right + gap : anchor.left - gap - w;
    top = align === 'start' ? anchor.top : align === 'end' ? anchor.bottom - h : (anchor.top + anchor.bottom - h) / 2;
    el.dataset.side = use;
    top = clamp(top, EDGE, Math.max(EDGE, vh - EDGE - Math.min(h, limit)));
  }
  left = clamp(left, EDGE, Math.max(EDGE, vw - EDGE - w));
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  el.style.maxHeight = `${Math.floor(limit)}px`;
}

/** Keeps a floating element placed while it is open. */
export function usePlace(ref: RefObject<HTMLElement | null>, getAnchor: () => Box | null | undefined, side?: Side, align?: Align, gap?: number) {
  const anchor = useLatest(getAnchor);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const put = () => { const box = anchor(); if (box) place(el, box, side, align, gap); };
    const soon = (e?: Event) => {
      if (e?.type === 'scroll' && e.target instanceof Node && el.contains(e.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(put);
    };
    put();
    const ro = new ResizeObserver(() => soon());
    ro.observe(el);
    window.addEventListener('resize', soon);
    window.addEventListener('scroll', soon, true);
    return () => { cancelAnimationFrame(frame); ro.disconnect(); window.removeEventListener('resize', soon); window.removeEventListener('scroll', soon, true); };
  }, [ref, anchor, side, align, gap]);
}
