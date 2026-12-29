import {
  cloneElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactElement, type ReactNode,
} from 'react';
import { createPortal, flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { Icon, type IconName } from './icons';
import { inLayer, useLayer, usePlace, type Align, type Box, type Side } from './layers';
import { contain, cx, formatKeys } from './util';

export interface MenuAction {
  label: string;
  icon?: IconName | (string & {});
  run?: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Set it (true or false) to show the item as something that can be ticked. */
  checked?: boolean;
  /** Shown on the right, for example 'mod+d'. The menu does not listen for it. */
  keys?: string;
  items?: MenuItems;
  /** Something small in front of the label instead of an icon, for example a colour. */
  lead?: ReactNode;
  /** A second line in small print. */
  hint?: string;
}
export interface MenuHeading { heading: string }
/** `false`, `null` and `undefined` are skipped, so `isOwner && {...}` works. */
export type MenuItem = MenuAction | MenuHeading | '-' | false | null | undefined | '';
export type MenuItems = MenuItem[];

const isAction = (i: MenuItem): i is MenuAction => !!i && i !== '-' && 'label' in i;

/** Drops empty entries and dividers with nothing before or after them. */
function tidy(items: MenuItems): Exclude<MenuItem, false | null | undefined | ''>[] {
  const out: Exclude<MenuItem, false | null | undefined | ''>[] = [];
  for (const it of items) {
    if (!it) continue;
    if (it === '-' && (!out.length || out[out.length - 1] === '-')) continue;
    out.push(it);
  }
  if (out[out.length - 1] === '-') out.pop();
  return out;
}

export interface MenuListProps {
  items: MenuItems;
  anchor: () => Box | null | undefined;
  side?: Side;
  align?: Align;
  gap?: number;
  /** Which item to start on: the first (keyboard), the ticked one, or none (mouse). */
  start?: 'first' | 'last' | 'checked' | 'none';
  label?: string;
  /** Close the whole menu. `run` is what was chosen. */
  onDone: (run?: () => void) => void;
  /** Close only this level (Escape or left arrow in a submenu). */
  onBack?: () => void;
  layerId: string;
  role?: 'menu' | 'listbox';
  minWidth?: number;
}

export function MenuList({ items, anchor, side = 'bottom', align = 'start', gap = 2, start = 'none', label, onDone, onBack, layerId, role = 'menu', minWidth }: MenuListProps) {
  const ref = useRef<HTMLDivElement>(null);
  const list = useMemo(() => tidy(items), [items]);
  const [active, setActive] = useState(-1);
  const [sub, setSub] = useState<{ index: number; keyboard: boolean } | null>(null);
  const typed = useRef({ text: '', at: 0 });
  const subTimer = useRef(0);
  const usable = (i: number) => { const it = list[i]; return isAction(it) && !it.disabled; };
  const anyCheck = list.some((i) => isAction(i) && i.checked !== undefined);
  const anyIcon = list.some((i) => isAction(i) && (i.icon || i.lead));

  usePlace(ref, anchor, side, align, gap);
  const itemEl = (i: number) => ref.current?.querySelector<HTMLElement>(`:scope > [data-i="${i}"]`);
  const go = (i: number, focus = true) => {
    setActive(i);
    const el = itemEl(i);
    if (focus && el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'nearest' }); }
  };
  const step = (from: number, by: 1 | -1) => {
    for (let k = 1; k <= list.length; k++) {
      const i = (from + by * k + list.length * k) % list.length;
      if (usable(i)) return i;
    }
    return -1;
  };

  useLayoutEffect(() => {
    const checked = list.findIndex((i) => isAction(i) && i.checked && !i.disabled);
    const i = start === 'first' ? step(-1, 1) : start === 'last' ? step(list.length, -1) : start === 'checked' ? (checked >= 0 ? checked : step(-1, 1)) : -1;
    if (i >= 0) go(i); else ref.current?.focus({ preventScroll: true });
    if (checked >= 0 && start !== 'first') itemEl(checked)?.scrollIntoView({ block: 'center' });
    return () => clearTimeout(subTimer.current);
    // Only when the menu opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const choose = (i: number, keyboard: boolean) => {
    const it = list[i];
    if (!isAction(it) || it.disabled) return;
    if (it.items) { setActive(i); setSub({ index: i, keyboard }); return; }
    onDone(it.run);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    contain(e);
    if (e.nativeEvent.isComposing) return;
    const stop = () => { e.preventDefault(); e.nativeEvent.stopPropagation(); };
    const { key } = e;
    if (key === 'ArrowDown') { stop(); setSub(null); go(step(active < 0 ? -1 : active, 1)); }
    else if (key === 'ArrowUp') { stop(); setSub(null); go(step(active < 0 ? list.length : active, -1)); }
    else if (key === 'Home' || key === 'PageUp') { stop(); go(step(-1, 1)); }
    else if (key === 'End' || key === 'PageDown') { stop(); go(step(list.length, -1)); }
    else if (key === 'ArrowRight') { stop(); const it = list[active]; if (isAction(it) && it.items) choose(active, true); }
    else if (key === 'ArrowLeft') { stop(); onBack?.(); }
    else if (key === 'Escape') { stop(); if (onBack) onBack(); else onDone(); }
    else if (key === 'Tab') { stop(); onDone(); }
    else if (key === 'Enter' || (key === ' ' && !typed.current.text)) { stop(); choose(active, true); }
    else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      stop();
      const now = performance.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + key.toLowerCase();
      typed.current = { text, at: now };
      setTimeout(() => { if (performance.now() - typed.current.at >= 690) typed.current.text = ''; }, 700);
      const from = text.length === 1 ? active + 1 : Math.max(active, 0);
      for (let k = 0; k < list.length; k++) {
        const i = (from + k) % list.length, it = list[i];
        if (isAction(it) && !it.disabled && it.label.toLowerCase().startsWith(text)) { go(i); break; }
      }
    }
  };

  return createPortal(
    <div
      ref={ref} className="rk-menu" role={role} aria-label={label} tabIndex={-1} data-rk-layer={layerId} style={minWidth ? { minWidth } : undefined}
      onKeyDown={onKeyDown} onClick={contain} onPointerDown={contain} onMouseDown={contain} onDoubleClick={contain}
      onContextMenu={(e) => { contain(e); e.preventDefault(); e.nativeEvent.stopPropagation(); }}
      onPointerLeave={() => { if (!sub) setActive(-1); clearTimeout(subTimer.current); }}
    >
      {list.map((it, i) => {
        if (it === '-') return <div key={i} className="rk-menu-line" role="separator" />;
        if (!isAction(it)) return <div key={i} className="rk-menu-heading" role="presentation">{it.heading}</div>;
        const openSub = sub?.index === i;
        const tick = it.checked !== undefined;
        return (
          <button
            key={i} type="button" data-i={i} tabIndex={-1}
            role={role === 'listbox' ? 'option' : tick ? 'menuitemcheckbox' : 'menuitem'}
            aria-checked={role === 'menu' && tick ? !!it.checked : undefined} aria-selected={role === 'listbox' ? !!it.checked : undefined}
            aria-disabled={it.disabled || undefined} aria-haspopup={it.items ? 'menu' : undefined} aria-expanded={it.items ? openSub : undefined}
            className={cx('rk-menu-item', it.danger && 'is-danger', active === i && 'is-active')}
            onPointerMove={(e) => {
              if (e.pointerType === 'touch' || (active === i && (!sub || openSub))) return;
              if (it.disabled) { setActive(-1); return; }
              go(i);
              clearTimeout(subTimer.current);
              subTimer.current = window.setTimeout(() => setSub(it.items ? { index: i, keyboard: false } : null), 140);
            }}
            onClick={(e) => { clearTimeout(subTimer.current); choose(i, e.detail === 0); }}
          >
            {anyCheck && <span className="rk-menu-check">{it.checked ? <Icon name="check" size={16} /> : null}</span>}
            {anyIcon && <span className="rk-menu-icon">{it.lead ?? (it.icon ? <Icon name={it.icon} size={18} /> : null)}</span>}
            <span className="rk-menu-label">{it.label}{it.hint ? <small>{it.hint}</small> : null}</span>
            {it.keys && <span className="rk-menu-keys">{formatKeys(it.keys)}</span>}
            {it.items && <Icon className="rk-menu-more" name="chevron-right" size={16} />}
          </button>
        );
      })}
      {!list.length && <div className="rk-menu-heading">Nothing here</div>}
      {sub && isAction(list[sub.index]) && (
        <MenuList
          key={sub.index} items={(list[sub.index] as MenuAction).items ?? []} anchor={() => itemEl(sub.index)?.getBoundingClientRect()}
          side="right" gap={-2} start={sub.keyboard ? 'first' : 'none'} label={(list[sub.index] as MenuAction).label}
          onDone={onDone} onBack={() => { const i = sub.index; setSub(null); go(i); }} layerId={layerId}
        />
      )}
    </div>,
    document.body,
  );
}

export interface MenuProps {
  /** A Button or IconButton, or any element that takes onClick. */
  trigger: ReactElement<any>;
  items: MenuItems | (() => MenuItems);
  align?: Align;
  side?: Side;
  label?: string;
  onOpenChange?: (open: boolean) => void;
}

export function Menu({ trigger, items, align = 'start', side = 'bottom', label, onOpenChange }: MenuProps) {
  const [open, setOpen] = useState<null | 'first' | 'last' | 'none'>(null);
  const anchor = useRef<HTMLElement | null>(null);
  const id = useId();
  const set = (v: null | 'first' | 'last' | 'none') => { setOpen(v); onOpenChange?.(!!v); };
  const close = (back = true) => { set(null); if (back) anchor.current?.focus({ preventScroll: true }); };
  useLayer(!!open, { holds: (n) => inLayer(id, n), contains: (n) => inLayer(id, n) || !!anchor.current?.contains(n), close: (why) => close(why === 'escape') });
  const props = trigger.props as { onClick?: (e: ReactMouseEvent<HTMLElement>) => void; onKeyDown?: (e: KeyboardEvent<HTMLElement>) => void };
  return (
    <>
      {cloneElement(trigger, {
        'aria-haspopup': 'menu', 'aria-expanded': !!open,
        onClick: (e: ReactMouseEvent<HTMLElement>) => {
          props.onClick?.(e);
          if (e.defaultPrevented) return;
          anchor.current = e.currentTarget;
          set(open ? null : e.detail === 0 ? 'first' : 'none');
        },
        onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
          props.onKeyDown?.(e);
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !open && !e.defaultPrevented) {
            e.preventDefault();
            anchor.current = e.currentTarget;
            set(e.key === 'ArrowDown' ? 'first' : 'last');
          }
        },
      })}
      {open && (
        <MenuList
          items={typeof items === 'function' ? items() : items} anchor={() => anchor.current?.getBoundingClientRect()}
          align={align} side={side} start={open} label={label} layerId={id}
          onDone={(run) => { flushSync(() => close()); run?.(); }}
        />
      )}
    </>
  );
}

/* ---- context menus ---- */

interface MenuEvent {
  preventDefault?: () => void;
  stopPropagation?: () => void;
  clientX?: number;
  clientY?: number;
  currentTarget?: unknown;
  target?: unknown;
}

let root: Root | null = null;
let serial = 0;

function Floating({ id, items, box, keyboard, onClose }: { id: string; items: MenuItems; box: Box; keyboard: boolean; onClose: (back: boolean, run?: () => void) => void }) {
  useLayer(true, { holds: (n) => inLayer(id, n), contains: (n) => inLayer(id, n), close: (why) => onClose(why === 'escape') });
  useEffect(() => {
    const away = () => onClose(false);
    window.addEventListener('resize', away);
    return () => window.removeEventListener('resize', away);
  }, [onClose]);
  const anchor = useCallback(() => box, [box]);
  return <MenuList items={items} anchor={anchor} start={keyboard ? 'first' : 'none'} gap={0} layerId={id} onDone={(run) => onClose(true, run)} />;
}

/** Opens a menu at the pointer. Use it as `onContextMenu={(e) => openMenu(e, items)}`; the menu key works too. */
export function openMenu(event: MenuEvent, items: MenuItems) {
  event.preventDefault?.();
  event.stopPropagation?.();
  const before = document.activeElement as HTMLElement | null;
  const el = (event.currentTarget instanceof Element ? event.currentTarget : event.target instanceof Element ? event.target : null) as Element | null;
  let x = event.clientX ?? 0, y = event.clientY ?? 0;
  const native = (event as { nativeEvent?: { button?: number; pointerType?: string } }).nativeEvent ?? (event as { button?: number; pointerType?: string });
  const keyboard = (x === 0 && y === 0) || (native.button === 0 && native.pointerType === '');
  if (x === 0 && y === 0 && el) {
    const r = el.getBoundingClientRect();
    x = r.left + Math.min(24, r.width / 2);
    y = r.top + Math.min(r.height, 28);
  }
  if (!root) {
    const host = document.createElement('div');
    host.className = 'rk-menu-host';
    document.body.append(host);
    root = createRoot(host);
  }
  const r = root;
  const id = `context-${++serial}`;
  const close = (back: boolean, run?: () => void) => {
    flushSync(() => r.render(null));
    if (back && before?.isConnected && before !== document.body) before.focus({ preventScroll: true });
    run?.();
  };
  if (!tidy(items).length) return;
  r.render(<Floating key={id} id={id} items={items} box={{ left: x, right: x, top: y, bottom: y }} keyboard={keyboard} onClose={close} />);
}
