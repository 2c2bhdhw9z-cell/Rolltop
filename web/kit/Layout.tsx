import {
  createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState,
  type ButtonHTMLAttributes, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode,
} from 'react';
import { Button, IconButton } from './Button';
import { Icon, type IconName } from './icons';
import { useLayer } from './layers';
import { tipProps } from './Tooltip';
import { cx, focusables } from './util';

type Div = HTMLAttributes<HTMLDivElement>;

/** The strip of controls at the top. Wraps to a second line in narrow windows. */
export function Toolbar({ label, className, children, ...rest }: Div & { label?: string }) {
  return <div role="toolbar" aria-label={label} {...rest} className={cx('rk-toolbar', className)}>{children}</div>;
}
/** Controls that belong together. */
export function ToolbarGroup({ label, className, children, ...rest }: Div & { label?: string }) {
  return <div role="group" aria-label={label} {...rest} className={cx('rk-toolgroup', className)}>{children}</div>;
}
export const Spacer = () => <span className="rk-spacer" aria-hidden="true" />;
export function StatusBar({ className, children, ...rest }: Div) {
  return <div {...rest} className={cx('rk-statusbar', className)}>{children}</div>;
}

/* ---- split: a side and a main part ---- */

interface SplitState { narrow: boolean; open: boolean; setOpen: (open: boolean) => void; toggle: () => void; label: string }
const SplitContext = createContext<SplitState | null>(null);
const InSide = createContext(false);
/** Inside a Split: is it narrow, is the side open, and how to open or close it. */
export const useSplit = (): SplitState => useContext(SplitContext) ?? { narrow: false, open: true, setOpen: () => {}, toggle: () => {}, label: 'List' };

/** Opens the side of a narrow Split. Draws nothing in a wide one. For apps that use `bar={false}` and have a Toolbar of their own. */
export function SplitButton({ label, icon = 'sidebar' }: { label?: string; icon?: IconName }) {
  const s = useSplit();
  return s.narrow ? <IconButton icon={icon} label={label ?? s.label} active={s.open} onClick={s.toggle} /> : null;
}
/** Closes the slide-over after something in it was chosen. */
export function useCloseSide() {
  const s = useContext(SplitContext), inside = useContext(InSide);
  return useCallback(() => { if (s?.narrow && inside) s.setOpen(false); }, [s, inside]);
}

export interface SplitProps {
  side: ReactNode;
  main: ReactNode;
  sideWidth?: number;
  /** Under this width of the Split itself the side becomes a slide-over. */
  collapseBelow?: number;
  /** Name of the side, on the button that opens it. */
  sideLabel?: string;
  /** Which edge the side is on. */
  edge?: 'left' | 'right';
  /** Draw the thin bar with the button above the main part in narrow windows. Default true. */
  bar?: boolean;
  /** Start with the slide-over open, for apps where one has to choose something first. */
  startOpen?: boolean;
  /** Take both to steer the slide-over yourself. */
  sideOpen?: boolean;
  onSideOpen?: (open: boolean) => void;
  /** Let the person drag the edge. */
  resizable?: boolean;
  className?: string;
  style?: CSSProperties;
}

export function Split({ side, main, sideWidth = 220, collapseBelow = 560, sideLabel = 'List', edge = 'left', bar = true, startOpen = false, sideOpen, onSideOpen, resizable, className, style }: SplitProps) {
  const ref = useRef<HTMLDivElement>(null);
  const sideRef = useRef<HTMLElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [own, setOwn] = useState(startOpen);
  const [width, setWidth] = useState<number | null>(null);
  const open = sideOpen ?? own;
  const before = useRef<HTMLElement | null>(null);
  const giveBack = useRef(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => { if (el.clientWidth) setNarrow(el.clientWidth < collapseBelow); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [collapseBelow]);

  const setOpen = useCallback((v: boolean) => {
    if (v) before.current = document.activeElement as HTMLElement | null;
    else giveBack.current = !!sideRef.current?.contains(document.activeElement);
    setOwn(v);
    onSideOpen?.(v);
  }, [onSideOpen]);
  const over = narrow && open;
  const state = useMemo<SplitState>(() => ({ narrow, open, setOpen, toggle: () => setOpen(!open), label: sideLabel }), [narrow, open, setOpen, sideLabel]);

  useLayer(over, {
    holds: () => false,
    contains: (n) => !!sideRef.current?.contains(n) || !!(n as Element).closest?.('.rk-split-open'),
    close: () => setOpen(false),
    sticky: true, // the veil closes it, not a click in another window
    hearsEscapeFrom: (n) => !!ref.current?.contains(n) && !(sideRef.current?.contains(n) && (n as HTMLInputElement).value && n instanceof HTMLInputElement),
  });
  // Move into the slide-over when it was opened by a button, not when it starts open.
  const wasOver = useRef(over);
  useLayoutEffect(() => {
    if (over && !wasOver.current && before.current && ref.current?.contains(before.current)) (sideRef.current && focusables(sideRef.current)[0])?.focus({ preventScroll: true });
    // Only now: while the slide-over is open the main part cannot take the focus.
    if (!over && wasOver.current && giveBack.current) {
      giveBack.current = false;
      (before.current?.isConnected ? before.current : ref.current?.querySelector<HTMLElement>('.rk-split-open'))?.focus({ preventScroll: true });
    }
    wasOver.current = over;
  }, [over]);

  const w = clampWidth(width ?? sideWidth);
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); return; }
    if (!e.currentTarget.hasPointerCapture(e.pointerId) || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    setWidth(Math.min(edge === 'left' ? e.clientX - r.left : r.right - e.clientX, r.width * 0.6));
  };
  const sidePart = (
    <aside
      ref={sideRef} key="side" className="rk-split-side" style={narrow ? { width: `min(${Math.max(w, 260)}px, calc(100% - 44px))` } : { width: w }}
      aria-label={sideLabel} inert={narrow && !open}
    >
      <InSide.Provider value={true}>{side}</InSide.Provider>
    </aside>
  );
  return (
    <SplitContext.Provider value={state}>
      <div ref={ref} className={cx('rk-split', narrow && 'is-narrow', over && 'is-over', edge === 'right' && 'is-right', className)} style={style}>
        {sidePart}
        {resizable && !narrow ? (
          <div
            key="grip" className="rk-split-grip" role="separator" aria-orientation="vertical" aria-label={`Width of ${sideLabel}`} aria-valuenow={w} tabIndex={0} onPointerDown={drag} onPointerMove={drag} onDoubleClick={() => setWidth(null)}
            onKeyDown={(e) => { const by = e.key === 'ArrowLeft' ? -16 : e.key === 'ArrowRight' ? 16 : 0; if (by) { e.preventDefault(); setWidth(w + (edge === 'left' ? by : -by)); } }}
          />
        ) : null}
        <div key="veil" className="rk-split-veil" onClick={() => setOpen(false)} hidden={!over} />
        <div key="main" className="rk-split-main" inert={over}>
          {narrow && bar ? <div key="bar" className="rk-split-bar"><Button size="s" variant="quiet" icon="sidebar" className="rk-split-open" aria-expanded={open} onClick={() => setOpen(!open)}>{sideLabel}</Button></div> : null}
          <div key="body" className="rk-split-body">{main}</div>
        </div>
      </div>
    </SplitContext.Provider>
  );
}
const clampWidth = (w: number) => Math.round(Math.max(140, w));

/* ---- sidebar ---- */

const Folded = createContext(false);

export interface SidebarProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  width?: number;
  /** Offer a button that folds it down to its icons. */
  collapsible?: boolean;
  /** Take both to remember the fold yourself, for example with useSetting. */
  collapsed?: boolean;
  onCollapse?: (collapsed: boolean) => void;
  title?: string;
  /** Buttons next to the title. */
  tools?: ReactNode;
  /** Stays at the bottom. */
  footer?: ReactNode;
}

/** A column of places to go. Inside a Split leave `width` out: the Split decides. */
export function Sidebar({ width, collapsible, collapsed, onCollapse, title, tools, footer, className, style, children, ...rest }: SidebarProps) {
  const [own, setOwn] = useState(false);
  const inSplit = useContext(InSide), split = useContext(SplitContext);
  const folded = !!collapsible && (collapsed ?? own) && !split?.narrow;
  const fold = () => { setOwn(!folded); onCollapse?.(!folded); };
  return (
    <Folded.Provider value={folded}>
      <nav aria-label={title} {...rest} className={cx('rk-sidebar', folded && 'is-folded', inSplit && 'is-in-split', className)} style={{ width: folded ? undefined : width, ...style }}>
        {title || collapsible || tools ? (
          <div className="rk-sidebar-head">
            {title && !folded ? <h2>{title}</h2> : null}
            {folded ? null : <><Spacer />{tools}</>}
            {collapsible && !split?.narrow ? <IconButton icon={folded ? 'chevrons-right' : 'chevrons-left'} label={folded ? 'Unfold' : 'Fold'} onClick={fold} /> : null}
          </div>
        ) : null}
        <div className="rk-sidebar-items">{children}</div>
        {footer && !folded ? <div className="rk-sidebar-foot">{footer}</div> : null}
      </nav>
    </Folded.Provider>
  );
}

/** A small heading between groups of SidebarItems. */
export function SidebarHeading({ children, tools }: { children: ReactNode; tools?: ReactNode }) {
  const folded = useContext(Folded);
  return folded ? <hr className="rk-sidebar-line" /> : <div className="rk-sidebar-heading"><h3>{children}</h3>{tools}</div>;
}

export interface SidebarItemProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  icon?: IconName | (string & {});
  /** Colour of the icon: a tone name or any CSS colour. */
  tone?: string;
  active?: boolean;
  count?: number | null;
  /** Steps to the right, for trees. */
  indent?: number;
  /** Something at the end, shown on hover and when active, for example a small IconButton. */
  tools?: ReactNode;
  children: ReactNode;
}

const TONES = ['moss', 'sky', 'plum', 'rust', 'brass', 'ink', 'rose', 'teal'];
export const toneColour = (tone: string) => (TONES.includes(tone) ? `var(--tone-${tone})` : tone);

export function SidebarItem({ icon, tone, active, count, indent = 0, tools, className, children, onClick, style, ...rest }: SidebarItemProps) {
  const folded = useContext(Folded);
  const closeSide = useCloseSide();
  const text = typeof children === 'string' ? children : undefined;
  return (
    <div className={cx('rk-sideitem', active && 'is-active', className)} style={style}>
      <button
        type="button" aria-current={active ? 'true' : undefined} aria-label={folded ? text : undefined} {...(folded ? tipProps(text, undefined, 'right') : {})} {...rest}
        style={indent && !folded ? { paddingLeft: 10 + indent * 16 } : undefined} onClick={(e) => { onClick?.(e); if (!e.defaultPrevented) closeSide(); }}
      >
        {icon ? <Icon name={icon} size={18} style={tone ? { color: toneColour(tone) } : undefined} /> : folded ? <span className="rk-sideitem-letter">{text?.slice(0, 1)}</span> : null}
        {folded ? null : <span className="rk-sideitem-label">{children}</span>}
        {count && !folded ? <span className="rk-sideitem-count">{count}</span> : null}
      </button>
      {tools && !folded ? <span className="rk-sideitem-tools">{tools}</span> : null}
    </div>
  );
}

/* ---- tabs ---- */

export interface TabItem { id: string; label: string; icon?: IconName | (string & {}); count?: number; /** Offer a cross to close it. */ onClose?: () => void }
export interface TabsProps { value: string; onChange: (id: string) => void; tabs: TabItem[]; label?: string; className?: string; style?: CSSProperties; /** After the tabs. */ after?: ReactNode }

/** Dividers as in a card index: the chosen one belongs to the page under it. */
export function Tabs({ value, onChange, tabs, label, className, style, after }: TabsProps) {
  const ref = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === value);
    const to = e.key === 'ArrowRight' ? (i + 1) % tabs.length : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length : e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : -1;
    if (to < 0 || !tabs.length || (e.target as HTMLElement).getAttribute('role') !== 'tab') return;
    e.preventDefault();
    e.stopPropagation();
    onChange(tabs[to].id);
    ref.current?.querySelectorAll<HTMLElement>('[role=tab]')[to]?.focus();
  };
  return (
    <div className={cx('rk-tabs', className)} style={style}>
      <div ref={ref} role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {tabs.map((t) => (
          <span key={t.id} className={cx('rk-tab', t.id === value && 'is-active')} role="presentation">
            <button
              type="button" role="tab" aria-selected={t.id === value} tabIndex={t.id === value || (!tabs.some((x) => x.id === value) && t === tabs[0]) ? 0 : -1} onClick={() => onChange(t.id)}
              onAuxClick={(e) => { if (e.button === 1 && t.onClose) { e.preventDefault(); t.onClose(); } }}
            >
              {t.icon ? <Icon name={t.icon} size={16} /> : null}<span>{t.label}</span>{t.count ? <span className="rk-tab-count">{t.count}</span> : null}
            </button>
            {t.onClose ? <button type="button" className="rk-tab-x" aria-label={`Close ${t.label}`} tabIndex={-1} onClick={t.onClose}><Icon name="close" size={14} /></button> : null}
          </span>
        ))}
      </div>
      {after}
    </div>
  );
}
