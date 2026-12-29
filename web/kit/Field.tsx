import {
  useEffect, useId, useMemo, useRef, useState,
  type CSSProperties, type InputHTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref, type TextareaHTMLAttributes,
} from 'react';
import { flushSync } from 'react-dom';
import { Button, IconButton } from './Button';
import { Icon, type IconName } from './icons';
import { inLayer, useLayer } from './layers';
import { MenuList } from './Menu';
import { Popover } from './Popover';
import { clamp, cx, hexToHsv, hsvToHex, parseHex, readableOn, toHex } from './util';

/* ---- the frame around a field ---- */

export interface FieldShellProps {
  label?: string;
  /** Keep the label for screen readers only. Labels in a Toolbar are always hidden. */
  hideLabel?: boolean;
  /** Small print under the field. */
  hint?: ReactNode;
  /** What is wrong and how to put it right. Replaces the hint. */
  error?: string | null | false;
  className?: string;
  style?: CSSProperties;
}

/** Label, hint and error around any control of your own. The child gets the id through a function. */
export function Field({ label, hideLabel, hint, error, className, style, children, id }: FieldShellProps & { id?: string; children: ReactNode | ((id: string) => ReactNode) }) {
  const own = useId();
  const fid = id ?? own;
  return (
    <div className={cx('rk-field', error && 'is-wrong', className)} style={style}>
      {label && !hideLabel ? <label className="rk-label" htmlFor={fid}>{label}</label> : null}
      {typeof children === 'function' ? children(fid) : children}
      {error ? <p className="rk-hint is-error" id={`${fid}-hint`} role="alert">{error}</p> : hint ? <p className="rk-hint" id={`${fid}-hint`}>{hint}</p> : null}
    </div>
  );
}

const shell = <P extends FieldShellProps>({ label, hideLabel, hint, error, className, style }: P): FieldShellProps => ({ label, hideLabel, hint, error, className, style });
const aria = (p: FieldShellProps, id: string) => ({
  'aria-label': p.label, 'aria-invalid': p.error ? true : undefined, 'aria-describedby': p.error || p.hint ? `${id}-hint` : undefined,
});

/* ---- text ---- */

type NativeInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'size' | 'className' | 'style'>;

export interface TextFieldProps extends NativeInput, FieldShellProps {
  value: string;
  onChange: (text: string) => void;
  icon?: IconName | (string & {});
  onEnter?: (text: string) => void;
  /** Something at the end inside the box: a unit, a small IconButton. */
  after?: ReactNode;
  ref?: Ref<HTMLInputElement>;
}

export function TextField({ value, onChange, label, hideLabel, hint, error, className, style, icon, onEnter, after, id, type = 'text', onKeyDown, autoFocus, ...rest }: TextFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const p = { label, hideLabel, hint, error, className, style };
  return (
    <Field {...p} id={fid}>
      <span className={cx('rk-input', rest.disabled && 'is-disabled')}>
        {icon ? <Icon name={icon} size={18} /> : null}
        <input
          {...aria(p, fid)} autoComplete="off" {...rest} id={fid} type={type} value={value} autoFocus={autoFocus} data-autofocus={autoFocus || undefined}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown?.(e);
            if (e.key === 'Enter' && onEnter && !e.defaultPrevented && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(e.currentTarget.value); }
          }}
        />
        {after}
      </span>
    </Field>
  );
}

type NativeArea = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'className' | 'style'>;
export interface TextAreaProps extends NativeArea, FieldShellProps {
  value: string;
  onChange: (text: string) => void;
  /** Grow with the text, up to `maxRows`. */
  grow?: boolean;
  maxRows?: number;
  /** Called by Enter; Shift+Enter still makes a new line. Leave out for normal Enter. */
  onEnter?: (text: string) => void;
  ref?: Ref<HTMLTextAreaElement>;
}

export function TextArea({ value, onChange, label, hideLabel, hint, error, className, style, id, rows = 3, grow, maxRows = 12, onEnter, onKeyDown, autoFocus, ...rest }: TextAreaProps) {
  const own = useId();
  const fid = id ?? own;
  const p = { label, hideLabel, hint, error, className, style };
  return (
    <Field {...p} id={fid}>
      <textarea
        {...aria(p, fid)} {...rest} id={fid} rows={rows} value={value} autoFocus={autoFocus} data-autofocus={autoFocus || undefined}
        className={cx('rk-textarea', grow && 'is-growing')} style={grow ? { minHeight: `calc(${rows} * 1.45em + 18px)`, maxHeight: `calc(${maxRows} * 1.45em + 18px)` } : undefined}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          onKeyDown?.(e);
          if (e.key === 'Enter' && !e.shiftKey && onEnter && !e.defaultPrevented && !e.nativeEvent.isComposing) { e.preventDefault(); onEnter(e.currentTarget.value); }
        }}
      />
    </Field>
  );
}

export interface SearchFieldProps extends Omit<TextFieldProps, 'icon' | 'after'> { placeholder?: string }

/** Escape empties it when there is text, and otherwise belongs to whatever is around it. */
export function SearchField({ value, onChange, placeholder = 'Search', onKeyDown, label, className, ...rest }: SearchFieldProps) {
  const box = useRef<HTMLInputElement | null>(null);
  return (
    <TextField
      {...rest} ref={box} role="searchbox" enterKeyHint="search" value={value} onChange={onChange} placeholder={placeholder} label={label ?? placeholder} hideLabel={!label}
      icon="search" className={cx('rk-searchfield', className)}
      onKeyDown={(e) => {
        onKeyDown?.(e);
        if (e.key === 'Escape' && value && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); onChange(''); }
      }}
      after={value ? <IconButton icon="close" size="s" label="Empty the search" className="rk-input-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(''); box.current?.focus(); }} /> : null}
    />
  );
}

/* ---- numbers ---- */

export interface NumberFieldProps extends FieldShellProps {
  value: number | null;
  /** Called with a number that is within min and max, on blur, Enter, the arrow keys and the buttons. */
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  /** Decimals to show. The default follows `step`. */
  decimals?: number;
  unit?: string;
  /** Leave out the minus and plus buttons. */
  plain?: boolean;
  placeholder?: string;
  disabled?: boolean;
  onEnter?: () => void;
  autoFocus?: boolean;
  id?: string;
}

export function NumberField({ value, onChange, min = -Infinity, max = Infinity, step = 1, decimals, unit, plain, placeholder, disabled, onEnter, autoFocus, id, ...frame }: NumberFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const places = decimals ?? (String(step).split('.')[1]?.length ?? 0);
  const show = (v: number | null) => (v === null || Number.isNaN(v) ? '' : decimals !== undefined ? v.toFixed(places) : String(Number(v.toFixed(Math.max(places, 6)))));
  const [draft, setDraft] = useState<string | null>(null);
  const read = (text: string): number | null => {
    const n = Number(text.trim().replace(/\s/g, '').replace('−', '-').replace(',', '.'));
    return text.trim() === '' || !Number.isFinite(n) ? null : clamp(n, min, max);
  };
  const commit = () => {
    if (draft === null) return;
    const n = read(draft);
    setDraft(null);
    if (n !== null && n !== value) onChange(n);
  };
  const bump = (by: number) => {
    const from = (draft !== null ? read(draft) : value) ?? (Number.isFinite(min) ? min : 0);
    const next = clamp(Number((from + by * step).toFixed(Math.max(places, 6))), min, max);
    setDraft(null);
    if (next !== value) onChange(next);
  };
  const p = shell(frame);
  return (
    <Field {...p} id={fid}>
      <span className={cx('rk-input', 'rk-number', disabled && 'is-disabled')}>
        {!plain && <button type="button" tabIndex={-1} className="rk-step" aria-label="Less" disabled={disabled || (value !== null && value <= min)} onMouseDown={(e) => e.preventDefault()} onClick={() => bump(-1)}><Icon name="minus" size={16} /></button>}
        <input
          {...aria(p, fid)} id={fid} role="spinbutton" inputMode={places || step % 1 ? 'decimal' : 'numeric'} autoComplete="off" placeholder={placeholder} disabled={disabled}
          aria-valuenow={value ?? undefined} aria-valuemin={Number.isFinite(min) ? min : undefined} aria-valuemax={Number.isFinite(max) ? max : undefined}
          autoFocus={autoFocus} data-autofocus={autoFocus || undefined} value={draft ?? show(value)} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); bump((e.key === 'ArrowUp' ? 1 : -1) * (e.shiftKey ? 10 : 1)); }
            else if (e.key === 'Enter') { flushSync(commit); if (onEnter) { e.preventDefault(); onEnter(); } }
          }}
        />
        {unit ? <span className="rk-unit">{unit}</span> : null}
        {!plain && <button type="button" tabIndex={-1} className="rk-step" aria-label="More" disabled={disabled || (value !== null && value >= max)} onMouseDown={(e) => e.preventDefault()} onClick={() => bump(1)}><Icon name="plus" size={16} /></button>}
      </span>
    </Field>
  );
}

/* ---- choosing from a list ---- */

export interface SelectOption<T extends string | number = string> { value: T; label: string; icon?: IconName | (string & {}); disabled?: boolean; hint?: string }
export interface SelectProps<T extends string | number = string> extends FieldShellProps {
  value: T | null;
  onChange: (value: T) => void;
  options: SelectOption<T>[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
  /** No box around it, for toolbars and sentences. */
  quiet?: boolean;
}

export function Select<T extends string | number = string>({ value, onChange, options, placeholder = 'Choose', disabled, id, quiet, ...frame }: SelectProps<T>) {
  const own = useId();
  const fid = id ?? own;
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const p = shell(frame);
  const chosen = options.find((o) => o.value === value);
  const close = (back = true) => { setOpen(false); if (back) button.current?.focus({ preventScroll: true }); };
  useLayer(open, { holds: (n) => inLayer(fid, n), contains: (n) => inLayer(fid, n) || !!button.current?.contains(n), close: (why) => close(why === 'escape') });
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); return; }
    if (e.key.length === 1 && e.key !== ' ' && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = performance.now();
      const text = (now - typed.current.at < 700 ? typed.current.text : '') + e.key.toLowerCase();
      typed.current = { text, at: now };
      const hit = options.find((o) => !o.disabled && o.label.toLowerCase().startsWith(text));
      if (hit) { e.preventDefault(); if (hit.value !== value) onChange(hit.value); }
    }
  };
  return (
    <Field {...p} id={fid} className={cx('rk-select-field', p.className)}>
      <button
        ref={button} id={fid} type="button" role="combobox" aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? `${fid}-list` : undefined} disabled={disabled}
        aria-label={p.label ? `${p.label}: ${chosen?.label ?? placeholder}` : undefined} aria-invalid={p.error ? true : undefined}
        className={cx('rk-select', quiet && 'is-quiet', open && 'is-open')} onClick={() => (open ? close() : setOpen(true))} onKeyDown={onKeyDown}
      >
        {chosen?.icon ? <Icon name={chosen.icon} size={18} /> : null}
        <span className={cx('rk-select-value', !chosen && 'is-empty')}>{chosen?.label ?? placeholder}</span>
        <Icon name="chevrons-up-down" size={16} />
      </button>
      {open && (
        <MenuList
          role="listbox" layerId={fid} label={p.label} start="checked" anchor={() => button.current?.getBoundingClientRect()} minWidth={button.current?.offsetWidth}
          items={options.map((o) => ({ label: o.label, icon: o.icon, hint: o.hint, disabled: o.disabled, checked: o.value === value, run: () => { if (o.value !== value) onChange(o.value); } }))}
          onDone={(run) => { flushSync(() => close()); run?.(); }}
        />
      )}
    </Field>
  );
}

/* ---- days and times ---- */

const pad = (v: number, len = 2) => String(v).padStart(len, '0');
/** The local day as YYYY-MM-DD. */
export const dayString = (d: Date = new Date()) => `${pad(d.getFullYear(), 4)}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
/** A YYYY-MM-DD day as a local Date at noon, or null. */
export function parseDay(text: string | null | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], 12);
  return d.getMonth() === +m[2] - 1 ? d : null;
}

export interface MonthGridProps {
  /** The chosen day, YYYY-MM-DD. */
  value: string | null;
  onChange: (day: string) => void;
  min?: string;
  max?: string;
  /** 1 for Monday (default), 0 for Sunday. */
  weekStart?: 0 | 1;
  /** Days with a dot under them. */
  marked?: (day: string) => boolean;
}

/** One month to pick a day from. Arrow keys move by day and week, Page Up and Down by month. */
export function MonthGrid({ value, onChange, min, max, weekStart = 1, marked }: MonthGridProps) {
  const today = dayString();
  const [at, setAt] = useState(() => value && parseDay(value) ? value : today);
  const grid = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => { if (value && parseDay(value)) setAt(value); }, [value]);
  useEffect(() => {
    if (moved.current) { moved.current = false; grid.current?.querySelector<HTMLElement>(`[data-day="${at}"]`)?.focus(); }
  }, [at]);
  const cur = parseDay(at) ?? new Date();
  const first = new Date(cur.getFullYear(), cur.getMonth(), 1, 12);
  const lead = (first.getDay() - weekStart + 7) % 7;
  const weeks = useMemo(() => Array.from({ length: 6 }, (_, w) => Array.from({ length: 7 }, (_, d) => new Date(first.getFullYear(), first.getMonth(), 1 - lead + w * 7 + d, 12))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [first.getTime(), lead]);
  const shift = (days: number, months = 0) => {
    const last = new Date(cur.getFullYear(), cur.getMonth() + months + 1, 0).getDate();
    const d = months ? new Date(cur.getFullYear(), cur.getMonth() + months, Math.min(cur.getDate(), last), 12) : new Date(cur.getFullYear(), cur.getMonth(), cur.getDate() + days, 12);
    setAt(dayString(d));
  };
  const off = (day: string) => (min !== undefined && day < min) || (max !== undefined && day > max);
  const onKeyDown = (e: KeyboardEvent) => {
    const by: Record<string, [number, number?]> = { ArrowLeft: [-1], ArrowRight: [1], ArrowUp: [-7], ArrowDown: [7], PageUp: [0, -1], PageDown: [0, 1] };
    if (!by[e.key]) return;
    e.preventDefault();
    e.stopPropagation();
    moved.current = true;
    shift(...by[e.key]);
  };
  return (
    <div className="rk-month">
      <div className="rk-month-head">
        <IconButton icon="chevron-left" label="Previous month" onClick={() => shift(0, -1)} />
        <strong aria-live="polite">{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <IconButton icon="chevron-right" label="Next month" onClick={() => shift(0, 1)} />
      </div>
      <div ref={grid} role="grid" aria-label="Days" onKeyDown={onKeyDown}>
        <div className="rk-month-row" role="row">
          {weeks[0].map((d) => <span key={d.getDay()} role="columnheader" aria-label={d.toLocaleDateString(undefined, { weekday: 'long' })}>{d.toLocaleDateString(undefined, { weekday: 'short' }).slice(0, 2)}</span>)}
        </div>
        {weeks.map((week, w) => (
          <div key={w} className="rk-month-row" role="row">
            {week.map((d) => {
              const day = dayString(d);
              return (
                <button
                  key={day} type="button" role="gridcell" data-day={day} tabIndex={day === at ? 0 : -1} data-autofocus={day === at || undefined} disabled={off(day)}
                  aria-selected={day === value} aria-current={day === today ? 'date' : undefined} aria-label={d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
                  className={cx('rk-day', d.getMonth() !== first.getMonth() && 'is-other', day === value && 'is-chosen', day === today && 'is-today', marked?.(day) && 'is-marked')}
                  onClick={() => onChange(day)}
                >{d.getDate()}</button>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

export interface DateFieldProps extends FieldShellProps {
  /** YYYY-MM-DD, or '' for no day. */
  value: string;
  onChange: (day: string) => void;
  min?: string;
  max?: string;
  weekStart?: 0 | 1;
  /** Offer a button that takes the day away. */
  clearable?: boolean;
  disabled?: boolean;
  id?: string;
}

/** Type a day in the field's own order, or pick it from the month. */
export function DateField({ value, onChange, min, max, weekStart, clearable, disabled, id, ...frame }: DateFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const p = shell(frame);
  const [draft, setDraft] = useState<string | null>(null);
  const ok = (d: string) => !!parseDay(d) && d >= '1000' && (!min || d >= min) && (!max || d <= max);
  return (
    <Field {...p} id={fid}>
      <span className={cx('rk-input', 'rk-date', !value && 'is-blank', disabled && 'is-disabled')}>
        <input
          {...aria(p, fid)} id={fid} type="date" value={draft ?? value} min={min} max={max} disabled={disabled}
          onChange={(e) => { const d = e.target.value; setDraft(d); if (ok(d) && d !== value) onChange(d); }} onBlur={() => setDraft(null)}
        />
        {clearable && value ? <IconButton icon="close" size="s" label="Take the date away" className="rk-input-btn" disabled={disabled} onClick={() => { setDraft(null); onChange(''); }} /> : null}
        <Popover align="end" label="Pick a day" trigger={<IconButton icon="calendar" size="s" label="Pick a day" className="rk-input-btn" disabled={disabled} />}>
          {(close) => (
            <>
              <MonthGrid value={value || null} min={min} max={max} weekStart={weekStart} onChange={(d) => { setDraft(null); if (d !== value) onChange(d); close(); }} />
              <div className="rk-month-foot">
                <Button size="s" variant="quiet" disabled={!ok(dayString())} onClick={() => { setDraft(null); onChange(dayString()); close(); }}>Today</Button>
                {clearable && value ? <Button size="s" variant="quiet" onClick={() => { setDraft(null); onChange(''); close(); }}>No date</Button> : null}
              </div>
            </>
          )}
        </Popover>
      </span>
    </Field>
  );
}

export interface TimeFieldProps extends FieldShellProps {
  /** HH:MM on a 24 hour clock, or ''. */
  value: string;
  onChange: (time: string) => void;
  /** Minutes between the times offered in the list. */
  every?: number;
  disabled?: boolean;
  id?: string;
}

export function TimeField({ value, onChange, every = 30, disabled, id, ...frame }: TimeFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const p = shell(frame);
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const close = (back = true) => { setOpen(false); if (back) wrap.current?.querySelector('button')?.focus({ preventScroll: true }); };
  useLayer(open, { holds: (n) => inLayer(fid, n), contains: (n) => inLayer(fid, n) || !!wrap.current?.querySelector('button')?.contains(n), close: (why) => close(why === 'escape') });
  const times = useMemo(() => {
    const all = Array.from({ length: Math.ceil(1440 / every) }, (_, i) => `${pad(Math.floor((i * every) / 60))}:${pad((i * every) % 60)}`);
    if (/^\d\d:\d\d$/.test(value) && !all.includes(value)) { all.push(value); all.sort(); }
    return all;
  }, [every, value]);
  const nice = (t: string) => new Date(2024, 0, 1, +t.slice(0, 2), +t.slice(3)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  return (
    <Field {...p} id={fid}>
      <span ref={wrap} className={cx('rk-input', 'rk-time', !value && 'is-blank', disabled && 'is-disabled')}>
        <input
          {...aria(p, fid)} id={fid} type="time" value={draft ?? value} disabled={disabled}
          onChange={(e) => { const t = e.target.value.slice(0, 5); setDraft(t); if (t && t !== value) onChange(t); }} onBlur={() => setDraft(null)}
        />
        <IconButton icon="clock" size="s" label="Pick a time" className="rk-input-btn" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} />
        {open && (
          <MenuList
            role="listbox" layerId={fid} label="Times" start="checked" align="end" anchor={() => wrap.current?.getBoundingClientRect()}
            items={times.map((t) => ({ label: nice(t), checked: t === value, run: () => { setDraft(null); if (t !== value) onChange(t); } }))}
            onDone={(run) => { flushSync(() => close()); run?.(); }}
          />
        )}
      </span>
    </Field>
  );
}

/* ---- colour ---- */

/** Stationery inks, used when an app gives no swatches of its own. */
export const INKS = ['#1A2338', '#525C70', '#B3261E', '#A04526', '#B9811A', '#4C6A2C', '#1E7A4C', '#17696A', '#22668F', '#24418E', '#6E3B72', '#A8385C', '#E8B4B4', '#F3DFA2', '#CFE0C3', '#FCFCFA'];
const INK_NAMES: Record<string, string> = {
  '#1A2338': 'Ink', '#525C70': 'Slate', '#B3261E': 'Red', '#A04526': 'Rust', '#B9811A': 'Brass', '#4C6A2C': 'Moss', '#1E7A4C': 'Green', '#17696A': 'Teal',
  '#22668F': 'Sky', '#24418E': 'Blue', '#6E3B72': 'Plum', '#A8385C': 'Rose', '#E8B4B4': 'Blotting pink', '#F3DFA2': 'Straw', '#CFE0C3': 'Pale moss', '#FCFCFA': 'Paper',
};

export interface ColourFieldProps extends FieldShellProps {
  /** '#RRGGBB' */
  value: string;
  onChange: (hex: string) => void;
  swatches?: string[];
  /** Only the swatches, no free choice. */
  swatchesOnly?: boolean;
  /** Only the coloured square, without the code next to it. */
  compact?: boolean;
  disabled?: boolean;
  id?: string;
}

export function ColourField({ value, onChange, swatches = INKS, swatchesOnly, compact, disabled, id, ...frame }: ColourFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const p = shell(frame);
  return (
    <Field {...p} id={fid}>
      <Popover
        label={p.label ?? 'Colour'} className="rk-colour-pop"
        trigger={
          <button id={fid} type="button" disabled={disabled} className={cx('rk-colour', compact && 'is-compact')} aria-label={`${p.label ?? 'Colour'}: ${INK_NAMES[value.toUpperCase()] ?? value}`}>
            <span className="rk-swatch" style={{ background: value }} />{compact ? null : <span>{INK_NAMES[value.toUpperCase()] ?? value.toUpperCase()}</span>}
          </button>
        }
      >
        {(close) => <ColourPicker value={value} onChange={onChange} swatches={swatches} swatchesOnly={swatchesOnly} onDone={close} />}
      </Popover>
    </Field>
  );
}

export interface ColourPickerProps { value: string; onChange: (hex: string) => void; swatches?: string[]; swatchesOnly?: boolean; onDone?: () => void }

/** The inside of ColourField, for apps that show colours all the time. */
export function ColourPicker({ value, onChange, swatches = INKS, swatchesOnly, onDone }: ColourPickerProps) {
  const [hsv, setHsv] = useState(() => hexToHsv(value));
  const [text, setText] = useState<string | null>(null);
  const field = useRef<HTMLDivElement>(null);
  const sent = useRef(value.toUpperCase());
  useEffect(() => { if (value.toUpperCase() !== sent.current) { sent.current = value.toUpperCase(); setHsv(hexToHsv(value)); } }, [value]);
  const pick = (next: [number, number, number]) => { setHsv(next); const hex = hsvToHex(...next); sent.current = hex; onChange(hex); };
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId);
    else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect();
    pick([hsv[0], clamp((e.clientX - r.left) / r.width, 0, 1), 1 - clamp((e.clientY - r.top) / r.height, 0, 1)]);
  };
  const commitText = () => { if (text === null) return; const rgb = parseHex(text); setText(null); if (rgb) { const hex = toHex(rgb); setHsv(hexToHsv(hex)); sent.current = hex; onChange(hex); } };
  return (
    <div className="rk-colours">
      <div className="rk-swatches" role="group" aria-label="Colours">
        {swatches.map((s) => {
          const on = s.toUpperCase() === value.toUpperCase();
          return (
            <button key={s} type="button" className="rk-swatch" style={{ background: s, color: readableOn(s) }} aria-label={INK_NAMES[s.toUpperCase()] ?? s} aria-pressed={on} data-autofocus={on || undefined} onClick={() => { sent.current = s.toUpperCase(); setHsv(hexToHsv(s)); onChange(s); onDone?.(); }}>
              {on ? <Icon name="check" size={16} /> : null}
            </button>
          );
        })}
      </div>
      {!swatchesOnly && (
        <>
          <div
            ref={field} className="rk-sv" style={{ '--hue': hsvToHex(hsv[0], 1, 1) } as CSSProperties} role="slider" tabIndex={0} aria-label="Strength and brightness"
            aria-valuenow={Math.round(hsv[1] * 100)} aria-valuetext={`Strength ${Math.round(hsv[1] * 100)}, brightness ${Math.round(hsv[2] * 100)}`} onPointerDown={drag} onPointerMove={drag}
            onKeyDown={(e) => {
              const by = e.shiftKey ? 0.1 : 0.02;
              const d = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, by], ArrowDown: [0, -by] }[e.key];
              if (d) { e.preventDefault(); e.stopPropagation(); pick([hsv[0], clamp(hsv[1] + d[0], 0, 1), clamp(hsv[2] + d[1], 0, 1)]); }
            }}
          ><i style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%`, background: hsvToHex(...hsv) }} /></div>
          <input type="range" className="rk-hue" min={0} max={359} value={Math.round(hsv[0])} aria-label="Hue" onChange={(e) => pick([e.target.valueAsNumber, hsv[1], hsv[2]])} />
          <TextField label="Colour code" hideLabel value={text ?? value.toUpperCase()} onChange={setText} onBlur={commitText} onEnter={commitText} spellCheck={false} maxLength={7} />
        </>
      )}
    </div>
  );
}

/* ---- tags ---- */

export interface TagFieldProps extends FieldShellProps {
  value: string[];
  onChange: (tags: string[]) => void;
  /** Tags used elsewhere, offered while typing. */
  suggestions?: string[];
  placeholder?: string;
  disabled?: boolean;
  id?: string;
}

/** Enter or a comma adds what was typed, and so does leaving the field. Backspace in the empty field takes the last one. */
export function TagField({ value, onChange, suggestions = [], placeholder = 'Add a tag', disabled, id, ...frame }: TagFieldProps) {
  const own = useId();
  const fid = id ?? own;
  const p = shell(frame);
  const [text, setText] = useState('');
  const [at, setAt] = useState(-1);
  const box = useRef<HTMLInputElement>(null);
  const has = (t: string) => value.some((v) => v.toLowerCase() === t.toLowerCase());
  const offers = text.trim() ? suggestions.filter((s) => s.toLowerCase().includes(text.trim().toLowerCase()) && !has(s)).slice(0, 6) : [];
  const add = (raw: string) => {
    const fresh: string[] = [];
    for (const t of raw.split(',').map((x) => x.trim().replace(/^#/, ''))) if (t && !has(t) && !fresh.includes(t)) fresh.push(t);
    setText('');
    setAt(-1);
    if (fresh.length) onChange([...value, ...fresh]);
  };
  return (
    <Field {...p} id={fid}>
      <div className={cx('rk-input', 'rk-tags', disabled && 'is-disabled')} onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); box.current?.focus(); } }}>
        {value.map((t) => (
          <span key={t} className="rk-tag"><span>{t}</span><button type="button" className="rk-tag-x" aria-label={`Remove ${t}`} disabled={disabled} onClick={() => onChange(value.filter((v) => v !== t))}><Icon name="close" size={12} /></button></span>
        ))}
        <span className="rk-tags-type">
          <input
            ref={box} {...aria(p, fid)} id={fid} autoComplete="off" value={text} disabled={disabled} placeholder={value.length ? '' : placeholder} aria-label={p.label ?? placeholder}
            role={suggestions.length ? 'combobox' : undefined} aria-expanded={suggestions.length ? offers.length > 0 : undefined} aria-controls={offers.length ? `${fid}-offers` : undefined}
            aria-activedescendant={at >= 0 ? `${fid}-offer-${at}` : undefined}
            onChange={(e) => { const v = e.target.value; setAt(-1); if (v.includes(',')) add(v); else setText(v); }} onBlur={() => { if (text.trim()) add(text); }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter' && text.trim()) { e.preventDefault(); e.stopPropagation(); add(at >= 0 ? offers[at] : text); }
              else if (e.key === 'Backspace' && !text && value.length) { e.preventDefault(); onChange(value.slice(0, -1)); }
              else if (offers.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : offers.length) + (at < 0 && e.key === 'ArrowUp' ? 0 : 0)) % offers.length); }
              else if (e.key === 'Escape' && at >= 0) { e.preventDefault(); e.stopPropagation(); setAt(-1); }
            }}
          />
          {offers.length > 0 && (
            <span className="rk-offers" role="listbox" id={`${fid}-offers`}>
              {offers.map((o, i) => <button key={o} type="button" role="option" tabIndex={-1} id={`${fid}-offer-${i}`} aria-selected={i === at} className={cx('rk-menu-item', i === at && 'is-active')} onMouseDown={(e) => e.preventDefault()} onClick={() => { add(o); box.current?.focus(); }}>{o}</button>)}
            </span>
          )}
        </span>
      </div>
    </Field>
  );
}
