// One tooltip for the whole page. It appears after 500 ms of hovering or on keyboard focus and never takes clicks.
import { useMemo, type FocusEvent, type PointerEvent, type ReactNode } from 'react';
import { place, type Side } from './layers';
import { formatKeys, cx } from './util';

const DELAY = 500;
const TIP_ID = 'rk-tip';
let tip: HTMLDivElement | null = null;
let host: HTMLElement | null = null;
let timer = 0;
let watch = 0;
let lastHidden = 0;

function hide() {
  clearTimeout(timer);
  clearInterval(watch);
  if (!host) return;
  if (host.getAttribute('aria-describedby') === TIP_ID) host.removeAttribute('aria-describedby');
  if (tip?.dataset.open) lastHidden = performance.now();
  if (tip) delete tip.dataset.open;
  host = null;
  window.removeEventListener('pointerdown', hide, true);
  window.removeEventListener('keydown', hide, true);
  window.removeEventListener('scroll', hide, true);
  window.removeEventListener('blur', hide);
  document.removeEventListener('pointermove', onMove, true);
}
function onMove(e: globalThis.PointerEvent) {
  if (host && !host.contains(e.target as Node) && !host.matches(':focus-visible')) hide();
}
function show(el: HTMLElement, text: string, keys: string | undefined, side: Side) {
  if (!el.isConnected || !text) return;
  if (!tip) {
    tip = document.createElement('div');
    tip.id = TIP_ID;
    tip.className = 'rk-tip';
    tip.setAttribute('role', 'tooltip');
    document.body.append(tip);
  }
  tip.replaceChildren(text);
  if (keys) {
    const k = document.createElement('span');
    k.className = 'rk-tip-keys';
    k.textContent = formatKeys(keys);
    tip.append(k);
  }
  tip.dataset.open = 'true';
  place(tip, el.getBoundingClientRect(), side, 'centre', 6);
  if (el.getAttribute('aria-label') !== text && !el.hasAttribute('aria-describedby')) el.setAttribute('aria-describedby', TIP_ID);
  watch = window.setInterval(() => { if (!el.isConnected || !el.getClientRects().length) hide(); }, 300);
}
function plan(el: HTMLElement, text: string, keys: string | undefined, side: Side) {
  if (host === el) return;
  hide();
  host = el;
  window.addEventListener('pointerdown', hide, true);
  window.addEventListener('keydown', hide, true);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('blur', hide);
  document.addEventListener('pointermove', onMove, true);
  // Moving along a toolbar shows the next label at once.
  const wait = performance.now() - lastHidden < 300 ? 60 : DELAY;
  timer = window.setTimeout(() => show(el, text, keys, side), wait);
}

/** Handlers to spread on an element that should have a tooltip. */
export function tipProps(text: string | undefined, keys?: string, side: Side = 'bottom') {
  if (!text) return {};
  return {
    onPointerEnter: (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'touch') plan(e.currentTarget, text, keys, side); },
    onPointerLeave: hide,
    onFocus: (e: FocusEvent<HTMLElement>) => { if (e.currentTarget.matches(':focus-visible')) plan(e.currentTarget, text, keys, side); },
    onBlur: hide,
  };
}

export interface TooltipProps { text: string; keys?: string; side?: Side; children: ReactNode; className?: string }

/** Wraps one element. The wrapper takes no space. */
export function Tooltip({ text, keys, side = 'bottom', children, className }: TooltipProps) {
  const handlers = useMemo(() => {
    const target = (e: { currentTarget: HTMLElement }) => (e.currentTarget.firstElementChild as HTMLElement | null) ?? e.currentTarget;
    return {
      onPointerEnter: (e: PointerEvent<HTMLElement>) => { if (e.pointerType !== 'touch') plan(target(e), text, keys, side); },
      onPointerLeave: hide,
      onFocus: (e: FocusEvent<HTMLElement>) => { if ((e.target as HTMLElement).matches(':focus-visible')) plan(target(e), text, keys, side); },
      onBlur: hide,
    };
  }, [text, keys, side]);
  return <span className={cx('rk-tip-host', className)} {...handlers}>{children}</span>;
}
