import { useId, useRef, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type ReactNode, type Ref } from 'react';
import { Icon, type IconName } from './icons';
import { tipProps } from './Tooltip';
import type { Side } from './layers';
import { cx } from './util';

type Native = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>;

export interface ButtonProps extends Native {
  icon?: IconName | (string & {});
  /** An icon after the label, for example 'chevron-down' on a button that opens a menu. */
  iconAfter?: IconName | (string & {});
  variant?: 'plain' | 'primary' | 'danger' | 'quiet';
  size?: 's' | 'm';
  /** Shows that it is working and ignores clicks. The label stays readable. */
  busy?: boolean;
  /** Fill the width of the parent. */
  wide?: boolean;
  /** Pressed, for buttons that switch something on. */
  active?: boolean;
  tooltip?: string;
  children?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({ icon, iconAfter, variant = 'plain', size = 'm', busy, wide, active, tooltip, className, children, type = 'button', onClick, ...rest }: ButtonProps) {
  return (
    <button
      type={type} {...tipProps(tooltip)} {...rest}
      className={cx('rk-button', `is-${variant}`, size === 's' && 'is-s', wide && 'is-wide', active && 'is-active', busy && 'is-busy', className)}
      aria-busy={busy || undefined} aria-pressed={active}
      onClick={busy ? (e) => e.preventDefault() : onClick}
    >
      {busy ? <Slats /> : icon ? <Icon name={icon} size={size === 's' ? 16 : 18} /> : null}
      {children !== undefined && children !== null && children !== false ? <span className="rk-button-label">{children}</span> : null}
      {iconAfter ? <Icon name={iconAfter} size={16} className="rk-button-after" /> : null}
    </button>
  );
}

/** The kit's sign for "working": the slats of a lid, one after the other. */
export function Slats({ size = 16 }: { size?: number }) {
  return <span className="rk-slats" style={{ width: size, height: size }} aria-hidden="true"><i /><i /><i /><i /></span>;
}

export interface IconButtonProps extends Native {
  icon: IconName | (string & {});
  /** Spoken name and tooltip. */
  label: string;
  /** Pressed. Set it (true or false) for buttons that switch something. */
  active?: boolean;
  size?: 's' | 'm';
  /** Shown in the tooltip, for example 'mod+b'. */
  keys?: string;
  tipSide?: Side;
  variant?: 'quiet' | 'plain' | 'primary' | 'danger';
  busy?: boolean;
  /** A small number on the corner. */
  count?: number;
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({ icon, label, active, size = 'm', keys, tipSide, variant = 'quiet', busy, count, className, type = 'button', onClick, onPointerEnter, onPointerLeave, onFocus, onBlur, ...rest }: IconButtonProps) {
  const tip = tipProps(label, keys, tipSide);
  return (
    <button
      type={type} aria-label={count ? `${label} (${count})` : label} {...rest}
      onPointerEnter={(e) => { tip.onPointerEnter?.(e); onPointerEnter?.(e); }}
      onPointerLeave={(e) => { tip.onPointerLeave?.(); onPointerLeave?.(e); }}
      onFocus={(e) => { tip.onFocus?.(e); onFocus?.(e); }}
      onBlur={(e) => { tip.onBlur?.(); onBlur?.(e); }}
      className={cx('rk-button', 'rk-iconbutton', `is-${variant}`, size === 's' && 'is-s', active && 'is-active', className)}
      aria-pressed={active} aria-busy={busy || undefined} onClick={busy ? undefined : onClick}
    >
      {busy ? <Slats /> : <Icon name={icon} size={size === 's' ? 16 : 20} />}
      {count ? <span className="rk-iconbutton-count" aria-hidden="true">{count > 99 ? '99+' : count}</span> : null}
    </button>
  );
}

interface Common { className?: string; style?: CSSProperties; disabled?: boolean; id?: string }

export interface ToggleProps extends Common {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** A second line under the label. */
  hint?: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  /** 'end' puts the label left and the switch at the far right, as in a settings row. */
  side?: 'start' | 'end';
}

export function Toggle({ checked, onChange, label, hint, hideLabel, side = 'start', className, style, disabled, id }: ToggleProps) {
  const own = useId();
  return (
    <span className={cx('rk-toggle', side === 'end' && 'is-end', disabled && 'is-disabled', className)} style={style}>
      <button
        type="button" role="switch" id={id ?? own} aria-checked={checked} aria-label={label} aria-describedby={hint && !hideLabel ? `${own}h` : undefined}
        disabled={disabled} className="rk-switch" onClick={() => onChange(!checked)}
      ><i /></button>
      {!hideLabel && <label htmlFor={id ?? own}>{label}{hint ? <small id={`${own}h`}>{hint}</small> : null}</label>}
    </span>
  );
}

export interface CheckboxProps extends Common {
  checked: boolean | 'mixed';
  onChange: (checked: boolean) => void;
  label?: ReactNode;
  /** Spoken name when there is no visible label. */
  'aria-label'?: string;
}

export function Checkbox({ checked, onChange, label, className, style, disabled, id, 'aria-label': aria }: CheckboxProps) {
  const own = useId();
  return (
    <span className={cx('rk-check', disabled && 'is-disabled', className)} style={style}>
      <button
        type="button" role="checkbox" id={id ?? own} aria-checked={checked} aria-label={aria ?? (typeof label === 'string' ? label : undefined)} disabled={disabled}
        className="rk-checkbox" onClick={(e) => { e.stopPropagation(); onChange(checked !== true); }}
      >
        <span className="rk-checkbox-box">{checked === 'mixed' ? <Icon name="minus" size={14} /> : checked ? <Icon name="check" size={14} /> : null}</span>
      </button>
      {label !== undefined && <label htmlFor={id ?? own}>{label}</label>}
    </span>
  );
}

export interface SegmentedOption<T extends string | number> { value: T; label: string; icon?: IconName | (string & {}); disabled?: boolean }
export interface SegmentedProps<T extends string | number> extends Common {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  /** Spoken name of the group. */
  label?: string;
  /** Show only the icons, with the labels as tooltips. */
  iconOnly?: boolean;
}

export function Segmented<T extends string | number>({ value, onChange, options, label, iconOnly, className, style, disabled, id }: SegmentedProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const at = options.findIndex((o) => o.value === value);
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    e.stopPropagation();
    let i = at < 0 ? (by > 0 ? -1 : 0) : at;
    for (let k = 0; k < options.length; k++) { i = (i + by + options.length) % options.length; if (!options[i].disabled) break; }
    onChange(options[i].value);
    ref.current?.querySelectorAll<HTMLElement>('[role=radio]')[i]?.focus();
  };
  return (
    <div ref={ref} id={id} className={cx('rk-segmented', className)} style={style} role="radiogroup" aria-label={label} onKeyDown={onKeyDown}>
      {options.map((o, i) => (
        <button
          key={String(o.value)} type="button" role="radio" aria-checked={o.value === value} aria-label={o.label} disabled={disabled || o.disabled}
          tabIndex={i === (at < 0 ? 0 : at) ? 0 : -1} className={cx('rk-segment', o.value === value && 'is-active')} onClick={() => { if (o.value !== value) onChange(o.value); }}
          {...(iconOnly ? tipProps(o.label) : {})}
        >
          {o.icon ? <Icon name={o.icon} size={18} /> : null}
          {iconOnly && o.icon ? null : <span>{o.label}</span>}
        </button>
      ))}
    </div>
  );
}

export interface SliderProps extends Common {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  /** Called once when the handle is let go, for work that is too heavy to do while dragging. */
  onCommit?: (value: number) => void;
  label: string;
  hideLabel?: boolean;
  format?: (value: number) => string;
}

export function Slider({ value, min, max, step = 1, onChange, onCommit, label, hideLabel, format, className, style, disabled, id }: SliderProps) {
  const own = useId();
  const part = max > min ? ((value - min) / (max - min)) * 100 : 0;
  const commit = (e: { currentTarget: HTMLInputElement }) => onCommit?.(e.currentTarget.valueAsNumber);
  return (
    <div className={cx('rk-slider', className)} style={style}>
      {!hideLabel && <label className="rk-label" htmlFor={id ?? own}><span>{label}</span><output>{format ? format(value) : value}</output></label>}
      <input
        id={id ?? own} type="range" min={min} max={max} step={step} value={value} disabled={disabled} aria-label={label} aria-valuetext={format?.(value)}
        style={{ '--part': `${part}%` } as CSSProperties} onChange={(e) => onChange(e.target.valueAsNumber)} onPointerUp={commit} onKeyUp={commit}
      />
    </div>
  );
}
