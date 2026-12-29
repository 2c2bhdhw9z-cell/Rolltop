import {
  cloneElement, useEffect, useId, useLayoutEffect, useRef, useState,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement, type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { IconButton } from './Button';
import { inLayer, useLayer, usePlace, type Align, type Side } from './layers';
import { contain, cx, focusables, keepKeys, trapTab, useLatest } from './util';

export interface PopoverProps {
  /** A Button or IconButton, or any element that takes onClick. */
  trigger: ReactElement<any>;
  /** The content, or a function that gets `close`. */
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: Align;
  side?: Side;
  width?: number;
  label?: string;
  /** Leave out to let the popover look after itself. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Leave the focus where it is when it opens. */
  keepFocus?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Popover({ trigger, children, align = 'start', side = 'bottom', width, label, open: given, onOpenChange, keepFocus, className, style }: PopoverProps) {
  const [own, setOwn] = useState(false);
  const open = given ?? own;
  const anchor = useRef<HTMLElement | null>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const set = (v: boolean) => { setOwn(v); if (v !== open) onOpenChange?.(v); };
  const getAnchor = () => anchor.current ?? (mark.current?.nextElementSibling as HTMLElement | null) ?? null;
  const close = (back = true) => {
    const held = panel.current?.contains(document.activeElement);
    set(false);
    if (back || held) getAnchor()?.focus({ preventScroll: true });
  };
  useLayer(open, { holds: (n) => inLayer(id, n), contains: (n) => inLayer(id, n) || !!getAnchor()?.contains(n), close: (why) => close(why === 'escape') });
  const props = trigger.props as { onClick?: (e: MouseEvent<HTMLElement>) => void };
  return (
    <>
      <span ref={mark} hidden />
      {cloneElement(trigger, {
        'aria-haspopup': 'dialog', 'aria-expanded': open,
        onClick: (e: MouseEvent<HTMLElement>) => {
          props.onClick?.(e);
          if (e.defaultPrevented) return;
          anchor.current = e.currentTarget;
          if (open) close(); else set(true);
        },
      })}
      {open && (
        <PopoverPanel
          panel={panel} id={id} getAnchor={getAnchor} side={side} align={align} width={width} keepFocus={keepFocus}
          label={label ?? (trigger.props as { label?: string }).label} className={className} style={style} onEscape={() => close()}
        >
          {typeof children === 'function' ? children(() => close()) : children}
        </PopoverPanel>
      )}
    </>
  );
}

function PopoverPanel({ panel, id, getAnchor, side, align, width, keepFocus, label, className, style, onEscape, children }: {
  panel: React.RefObject<HTMLDivElement | null>; id: string; getAnchor: () => HTMLElement | null; side: Side; align: Align; width?: number;
  keepFocus?: boolean; label?: string; className?: string; style?: CSSProperties; onEscape: () => void; children: ReactNode;
}) {
  usePlace(panel, () => getAnchor()?.getBoundingClientRect(), side, align, 5);
  useLayoutEffect(() => {
    const el = panel.current;
    if (!el || keepFocus || el.contains(document.activeElement)) return;
    (el.querySelector<HTMLElement>('[data-autofocus],[autofocus]') ?? focusables(el)[0] ?? el).focus({ preventScroll: true });
  }, [panel, keepFocus]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onEscape(); return; }
    if (panel.current && !e.defaultPrevented) trapTab(e, panel.current);
    keepKeys(e);
  };
  return createPortal(
    <div
      ref={panel} className={cx('rk-popover', className)} role="dialog" aria-label={label} tabIndex={-1} data-rk-layer={id} style={{ width, ...style }}
      onKeyDown={onKeyDown} onClick={contain} onPointerDown={contain} onMouseDown={contain} onDoubleClick={contain} onContextMenu={contain}
    >
      {children}
    </div>,
    document.body,
  );
}

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  /** Buttons, the main one last. */
  actions?: ReactNode;
  width?: number;
  /** Called by Enter in a one-line field. */
  onSubmit?: () => void;
  className?: string;
  style?: CSSProperties;
}

/** Lies inside the window it belongs to, so that other windows stay usable. */
export function Dialog(props: DialogProps) {
  const mark = useRef<HTMLSpanElement>(null);
  const [host, setHost] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    if (props.open) setHost(mark.current?.closest<HTMLElement>('.rt-window-body') ?? document.body);
  }, [props.open]);
  return (
    <>
      <span ref={mark} hidden />
      {props.open && host ? createPortal(<DialogPanel {...props} host={host} />, host) : null}
    </>
  );
}

function DialogPanel({ onClose, title, children, actions, width = 420, onSubmit, className, style, host }: DialogProps & { host: HTMLElement }) {
  const panel = useRef<HTMLDivElement>(null);
  const veil = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useLatest(onClose);
  // Read while rendering: a field with autoFocus takes the focus before effects run.
  const [before] = useState(() => document.activeElement as HTMLElement | null);
  useLayer(true, {
    holds: (n) => !!panel.current?.contains(n),
    contains: (n) => !!veil.current?.contains(n),
    close: () => void close(),
    sticky: true,
    // Escape also counts when the focus was lost, or sits in the same window behind the dialog.
    hearsEscapeFrom: (n) => {
      const el = panel.current;
      if (!el?.getClientRects().length || el.contains(n)) return false;
      if (host === document.body) return true;
      return n === document.body ? !document.querySelector('.rk-veil.is-page') : host.contains(n);
    },
  });
  useEffect(() => {
    const el = panel.current;
    if (el && !el.contains(document.activeElement)) {
      const body = el.querySelector<HTMLElement>('.rk-dialog-body'), foot = el.querySelector<HTMLElement>('.rk-dialog-actions');
      const pick = el.querySelector<HTMLElement>('[data-autofocus],[autofocus]') ?? (body && focusables(body)[0]) ?? (foot && focusables(foot).at(-1)) ?? el;
      pick.focus({ preventScroll: true });
      if (pick instanceof HTMLInputElement && pick.type === 'text') pick.select();
    }
    return () => {
      const at = document.activeElement;
      if (before?.isConnected && (!at || at === document.body || el?.contains(at))) before.focus({ preventScroll: true });
    };
  }, [before]);
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !e.defaultPrevented && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onClose(); return; }
    if (e.key === 'Enter' && onSubmit && !e.defaultPrevented && !e.nativeEvent.isComposing && e.target instanceof HTMLInputElement) { e.preventDefault(); onSubmit(); }
    if (panel.current && !e.defaultPrevented) trapTab(e, panel.current);
    keepKeys(e);
  };
  return (
    <div
      ref={veil} className={cx('rk-veil', host === document.body && 'is-page')} onKeyDown={onKeyDown} onClick={contain} onDoubleClick={contain} onContextMenu={contain}
      onMouseDown={(e) => { contain(e); if (e.target === veil.current) e.preventDefault(); }}
    >
      <div ref={panel} className={cx('rk-dialog', className)} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} style={{ width, ...style }}>
        <div className="rk-dialog-head"><h2 id={titleId}>{title}</h2><IconButton icon="close" label="Close" onClick={onClose} /></div>
        <div className="rk-dialog-body">{children}</div>
        {actions ? <div className="rk-dialog-actions">{actions}</div> : null}
      </div>
    </div>
  );
}
