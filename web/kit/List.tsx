import {
  useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject,
} from 'react';
import { Icon } from './icons';
import { useCloseSide } from './Layout';
import { clamp, cx, useScale } from './util';

const OVER = 8;

/** Which rows of a long list are in view. The scrolling element is `ref`. `head` is what sticks at the top. */
export function useVirtual(ref: RefObject<HTMLElement | null>, count: number, rowHeight: number, head = 0) {
  const [range, setRange] = useState({ from: 0, to: 40 });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const from = Math.max(0, Math.floor((el.scrollTop - head) / rowHeight) - OVER);
    const to = Math.ceil((el.scrollTop + el.clientHeight) / rowHeight) + OVER;
    setRange((r) => (r.from === from && r.to === to ? r : { from, to }));
  }, [ref, rowHeight, head]);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.addEventListener('scroll', measure, { passive: true });
    return () => { ro.disconnect(); el.removeEventListener('scroll', measure); };
  }, [ref, measure, count]);
  const reveal = useCallback((i: number) => {
    const el = ref.current;
    if (!el || i < 0) return;
    const top = i * rowHeight, view = el.clientHeight - head;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + rowHeight > el.scrollTop + view) el.scrollTop = top + rowHeight - view;
  }, [ref, rowHeight, head]);
  return { from: Math.min(range.from, Math.max(0, count - 1)), to: Math.min(range.to, count), total: count * rowHeight, reveal };
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const idOf = (item: any): string => String(item?.id ?? item);

export interface ListProps<T> {
  items: readonly T[];
  /** Fixed height of a row in px at the normal text size; it grows with the text size setting. Default 36, or 44 for fingers. */
  rowHeight?: number;
  render: (item: T, state: { index: number; selected: boolean }) => ReactNode;
  /** Id of the chosen item. */
  selected?: string | null;
  /** Also called while moving with the arrow keys. */
  onSelect?: (item: T, index: number) => void;
  /** Enter or a double click. */
  onOpen?: (item: T, index: number) => void;
  /** Right click or the menu key. Use with openMenu. */
  onContextMenu?: (event: MouseEvent, item: T, index: number) => void;
  /** Delete or Backspace. */
  onDelete?: (item: T, index: number) => void;
  getId?: (item: T) => string;
  /** Text for jumping to a row by typing. */
  getText?: (item: T) => string;
  label?: string;
  /** Shown when there are no items. */
  empty?: ReactNode;
  className?: string;
  style?: CSSProperties;
}

/** A long list with rows of one height. It fills its parent, so give the parent a height. */
export function List<T>({ items, rowHeight: given = coarse ? 44 : 36, render, selected, onSelect, onOpen, onContextMenu, onDelete, getId = idOf, getText, label, empty, className, style }: ListProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const rowHeight = Math.round(given * useScale());
  const uid = useId();
  const chosen = selected == null ? -1 : items.findIndex((i) => getId(i) === selected);
  const [own, setOwn] = useState(-1);
  const at = clamp(onSelect && chosen >= 0 ? chosen : own, -1, items.length - 1);
  const v = useVirtual(ref, items.length, rowHeight);
  const closeSide = useCloseSide();
  const typed = useRef({ text: '', at: 0 });
  // Bring a selection that was made elsewhere into view, but do not fight the person's own scrolling.
  useLayoutEffect(() => { v.reveal(chosen); }, [selected]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (i: number) => {
    if (i < 0 || i >= items.length) return;
    setOwn(i);
    v.reveal(i);
    onSelect?.(items[i], i);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || !items.length) return;
    const page = Math.max(1, Math.floor((ref.current?.clientHeight ?? 0) / rowHeight) - 1);
    const to = { ArrowDown: at + 1, ArrowUp: at < 0 ? items.length - 1 : at - 1, Home: 0, End: items.length - 1, PageDown: at + page, PageUp: at - page }[e.key];
    if (to !== undefined && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); go(clamp(to, 0, items.length - 1)); return; }
    if (e.key === 'Enter' && at >= 0) { e.preventDefault(); (onOpen ?? onSelect)?.(items[at], at); closeSide(); return; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && at >= 0 && onDelete) { e.preventDefault(); onDelete(items[at], at); return; }
    if (getText && e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const from = text.length === 1 ? at + 1 : Math.max(at, 0);
      for (let k = 0; k < items.length; k++) { const i = (from + k) % items.length; if (getText(items[i]).toLowerCase().startsWith(text)) { e.preventDefault(); e.stopPropagation(); go(i); break; } }
    }
  };
  if (!items.length && empty) return <div className={cx('rk-list', 'is-empty', className)} style={style}>{empty}</div>;
  const rows: ReactNode[] = [];
  for (let i = v.from; i < v.to; i++) {
    const item = items[i], id = getId(item), on = id === selected;
    rows.push(
      <div
        key={id} id={`${uid}-${id}`} role="option" aria-selected={on} aria-setsize={items.length} aria-posinset={i + 1} data-id={id}
        className={cx('rk-listrow', on && 'is-selected', i === at && 'is-at')} style={{ height: rowHeight, top: i * rowHeight }}
        onClick={(e) => { if (e.defaultPrevented) return; setOwn(i); onSelect?.(item, i); closeSide(); }}
        onDoubleClick={() => onOpen?.(item, i)}
        onContextMenu={onContextMenu ? (e) => { setOwn(i); onContextMenu(e, item, i); } : undefined}
      >
        {render(item, { index: i, selected: on })}
      </div>,
    );
  }
  return (
    <div
      ref={ref} className={cx('rk-list', className)} style={style} role="listbox" aria-label={label} tabIndex={0}
      aria-activedescendant={at >= v.from && at < v.to && items[at] !== undefined ? `${uid}-${getId(items[at])}` : undefined}
      onKeyDown={onKeyDown} onFocus={(e) => { if (e.target === e.currentTarget && own < 0 && chosen < 0 && items.length && e.currentTarget.matches(':focus-visible')) setOwn(0); }}
      onContextMenu={onContextMenu ? (e) => { if (e.target === e.currentTarget && at >= 0) onContextMenu(e, items[at], at); } : undefined}
    >
      <div className="rk-list-all" style={{ height: v.total }}>{rows}</div>
    </div>
  );
}

/* ---- table ---- */

export interface Column<T> {
  key: string;
  label: string;
  /** px, or any grid track such as '2fr' or 'minmax(160px, 1fr)'. The default shares what is left. */
  width?: number | string;
  align?: 'start' | 'centre' | 'end';
  render?: (row: T, index: number) => ReactNode;
  /** Set to false for columns that cannot be sorted. */
  sortable?: boolean;
  /** Leave the column out when the table is narrower than this. */
  hideBelow?: number;
  /** Text for jumping to a row by typing; the first column that has it is used. */
  text?: (row: T) => string;
}
export interface Sort { key: string; dir: 'asc' | 'desc' }
export interface TableProps<T> {
  columns: Column<T>[];
  rows: readonly T[];
  sort?: Sort | null;
  /** The table does not sort by itself: order `rows` in here, or use sortRows. */
  onSort?: (sort: Sort) => void;
  /** Enter or a double click. */
  onRowOpen?: (row: T, index: number) => void;
  /** Ids of the chosen rows. */
  selected?: readonly string[] | ReadonlySet<string>;
  onSelect?: (ids: string[]) => void;
  onRowContextMenu?: (event: MouseEvent, row: T, index: number) => void;
  onDelete?: (ids: string[]) => void;
  getId?: (row: T) => string;
  rowHeight?: number;
  label?: string;
  empty?: ReactNode;
  /** Extra class for a row. */
  rowClass?: (row: T) => string | undefined;
  /** More attributes for a row, for example drag handlers. */
  rowProps?: (row: T, index: number) => Record<string, unknown>;
  className?: string;
  style?: CSSProperties;
}

/** Sorts a copy of `rows` by a key, text the way people sort it. */
export function sortRows<T>(rows: readonly T[], sort: Sort | null | undefined, get: (row: T, key: string) => unknown = (r, k) => (r as any)[k]): T[] {
  if (!sort) return [...rows];
  const by = sort.dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = get(a, sort.key), y = get(b, sort.key);
    if (x == null || x === '') return y == null || y === '' ? 0 : 1;
    if (y == null || y === '') return -1;
    return by * (typeof x === 'string' || typeof y === 'string' ? String(x).localeCompare(String(y), undefined, { numeric: true, sensitivity: 'base' }) : Number(x) - Number(y));
  });
}

export function Table<T>({ columns, rows, sort, onSort, onRowOpen, selected, onSelect, onRowContextMenu, onDelete, getId = idOf, rowHeight: given = coarse ? 44 : 34, label, empty, rowClass, rowProps, className, style }: TableProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const uid = useId();
  const scale = useScale();
  const rowHeight = Math.round(given * scale), HEAD = Math.round((coarse ? 44 : 34) * scale);
  const v = useVirtual(ref, rows.length, rowHeight, HEAD);
  const [width, setWidth] = useState(0);
  const [at, setAt] = useState(-1);
  const from = useRef(-1);
  const typed = useRef({ text: '', at: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const chosen = useMemo(() => new Set<string>(selected ?? []), [selected]);
  const only = chosen.size === 1 ? [...chosen][0] : null;
  useEffect(() => {
    if (only === null) return;
    const i = rows.findIndex((r) => getId(r) === only);
    if (i >= 0 && i !== at) { setAt(i); from.current = i; v.reveal(i); }
  }, [only]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = columns.filter((c) => !c.hideBelow || !width || width >= c.hideBelow);
  const template = cols.map((c) => (typeof c.width === 'number' ? `${c.width}px` : c.width ?? 'minmax(120px, 1fr)')).join(' ');
  const cur = clamp(at, -1, rows.length - 1);

  const span = (a: number, b: number) => rows.slice(Math.min(a, b), Math.max(a, b) + 1).map(getId);
  const pick = (i: number, how: { shift?: boolean; mod?: boolean }) => {
    const id = getId(rows[i]);
    setAt(i);
    if (!onSelect) return;
    if (how.shift && from.current >= 0) { const range = span(clamp(from.current, 0, rows.length - 1), i); onSelect(how.mod ? [...new Set([...chosen, ...range])] : range); return; }
    from.current = i;
    if (how.mod) onSelect(chosen.has(id) ? [...chosen].filter((x) => x !== id) : [...chosen, id]);
    else onSelect([id]);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget || !rows.length) return;
    const mod = e.ctrlKey || e.metaKey;
    const page = Math.max(1, Math.floor(((ref.current?.clientHeight ?? 0) - HEAD) / rowHeight) - 1);
    const to = { ArrowDown: cur + 1, ArrowUp: cur < 0 ? rows.length - 1 : cur - 1, Home: 0, End: rows.length - 1, PageDown: cur + page, PageUp: cur - page }[e.key];
    if (to !== undefined && !e.altKey) {
      e.preventDefault();
      const i = clamp(to, 0, rows.length - 1);
      v.reveal(i);
      if (mod && !e.shiftKey) setAt(i); else { if (e.shiftKey && from.current < 0) from.current = Math.max(cur, 0); pick(i, { shift: e.shiftKey }); }
    } else if (mod && e.key.toLowerCase() === 'a' && onSelect) { e.preventDefault(); e.stopPropagation(); onSelect(rows.map(getId)); }
    else if (e.key === ' ' && cur >= 0) { e.preventDefault(); pick(cur, { mod: true }); }
    else if (e.key === 'Enter' && cur >= 0) { e.preventDefault(); onRowOpen?.(rows[cur], cur); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && onDelete && chosen.size) { e.preventDefault(); onDelete([...chosen]); }
    else if (e.key === 'Escape' && chosen.size > 1 && onSelect) { e.preventDefault(); e.stopPropagation(); onSelect([]); }
    else if (e.key.length === 1 && !mod && !e.altKey) {
      const get = columns.find((c) => c.text)?.text ?? ((r: T) => String((r as any)[columns[0]?.key] ?? ''));
      const now = performance.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const start = text.length === 1 ? cur + 1 : Math.max(cur, 0);
      for (let k = 0; k < rows.length; k++) { const i = (start + k) % rows.length; if (get(rows[i]).toLowerCase().startsWith(text)) { e.preventDefault(); e.stopPropagation(); v.reveal(i); pick(i, {}); break; } }
    }
  };

  const body: ReactNode[] = [];
  for (let i = v.from; i < v.to; i++) {
    const row = rows[i], id = getId(row), on = chosen.has(id);
    body.push(
      <div
        key={id} {...rowProps?.(row, i)} id={`${uid}-${id}`} role="row" aria-rowindex={i + 2} aria-selected={onSelect ? on : undefined} data-id={id}
        className={cx('rk-tr', on && 'is-selected', i === cur && 'is-at', rowClass?.(row))} style={{ gridTemplateColumns: template, height: rowHeight, top: HEAD + i * rowHeight }}
        onMouseDown={(e) => { if (e.shiftKey) e.preventDefault(); }}
        onClick={(e) => { if (e.defaultPrevented) return; pick(i, { shift: e.shiftKey, mod: e.ctrlKey || e.metaKey }); if (e.shiftKey) ref.current?.focus({ preventScroll: true }); }}
        onDoubleClick={() => onRowOpen?.(row, i)}
        onContextMenu={onRowContextMenu ? (e) => { if (!on) pick(i, {}); else setAt(i); onRowContextMenu(e, row, i); } : undefined}
      >
        {cols.map((c) => <div key={c.key} role="gridcell" className={cx('rk-td', c.align && `is-${c.align}`)}>{c.render ? c.render(row, i) : String((row as any)[c.key] ?? '')}</div>)}
      </div>,
    );
  }
  return (
    <div
      ref={ref} className={cx('rk-table', className)} style={style} role="grid" aria-label={label} aria-rowcount={rows.length + 1} aria-multiselectable={onSelect ? true : undefined} tabIndex={0} onKeyDown={onKeyDown}
      aria-activedescendant={cur >= v.from && cur < v.to && rows[cur] !== undefined ? `${uid}-${getId(rows[cur])}` : undefined}
      onFocus={(e) => { if (e.target === e.currentTarget && at < 0 && rows.length && e.currentTarget.matches(':focus-visible')) setAt(0); }}
      onContextMenu={onRowContextMenu ? (e) => { if (e.target === e.currentTarget && cur >= 0) onRowContextMenu(e, rows[cur], cur); } : undefined}
      onClick={(e) => { if (onSelect && chosen.size && (e.target as HTMLElement).dataset.empty) onSelect([]); }}
    >
      <div className="rk-table-all" style={{ height: HEAD + v.total }} data-empty>
        <div className="rk-thead" role="row" aria-rowindex={1} style={{ gridTemplateColumns: template, height: HEAD }}>
          {cols.map((c) => {
            const on = sort?.key === c.key, can = !!onSort && c.sortable !== false;
            return (
              <div key={c.key} role="columnheader" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : undefined} className={cx('rk-th', c.align && `is-${c.align}`, on && 'is-sorted')}>
                {can ? (
                  <button type="button" tabIndex={-1} onClick={() => { onSort({ key: c.key, dir: on && sort.dir === 'asc' ? 'desc' : 'asc' }); ref.current?.focus({ preventScroll: true }); }}>
                    <span>{c.label}</span>{on ? <Icon name={sort.dir === 'asc' ? 'chevron-up' : 'chevron-down'} size={14} /> : null}
                  </button>
                ) : <span>{c.label}</span>}
              </div>
            );
          })}
        </div>
        {body}
      </div>
      {!rows.length && empty ? <div className="rk-table-empty">{empty}</div> : null}
    </div>
  );
}
