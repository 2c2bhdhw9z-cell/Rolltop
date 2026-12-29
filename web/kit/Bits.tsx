import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { Button, Slats } from './Button';
import { Icon, type IconName } from './icons';
import { toneColour } from './Layout';
import { cx, formatKeys, parseHex, readableOn, useDelayed } from './util';

type Action = ReactNode | { label: string; run: () => void; icon?: IconName | (string & {}) };
const drawAction = (a: Action) =>
  a && typeof a === 'object' && 'run' in a && 'label' in a ? <Button variant="primary" icon={a.icon} onClick={a.run}>{a.label}</Button> : (a as ReactNode);

export interface EmptyStateProps {
  icon?: IconName | (string & {});
  title: string;
  /** What to do first. */
  body?: ReactNode;
  /** A Button, or `{ label, run, icon? }`. */
  action?: Action;
  className?: string;
  style?: CSSProperties;
}
export function EmptyState({ icon, title, body, action, className, style }: EmptyStateProps) {
  return (
    <div className={cx('rk-empty', className)} style={style}>
      {icon ? <Icon name={icon} size={44} /> : null}
      <h2>{title}</h2>
      {body ? <div className="rk-empty-body">{body}</div> : null}
      {action ? <div className="rk-empty-action">{drawAction(action)}</div> : null}
    </div>
  );
}

/** Waits a moment before it shows, so that quick loads do not flash. */
export function Loading({ label = 'Loading', className, style, inline }: { label?: string; className?: string; style?: CSSProperties; inline?: boolean }) {
  const show = useDelayed(true, 250);
  return <div className={cx('rk-loading', inline && 'is-inline', className)} style={style} role="status" data-show={show || undefined}><Slats size={inline ? 16 : 28} /><span>{label}</span></div>;
}

const say = (error: unknown): string => {
  if (typeof error === 'string') return error;
  const e = error as { message?: string; status?: number } | null;
  if (e?.message) return e.message;
  return 'Something went wrong.';
};
export interface ErrorStateProps { error: unknown; retry?: () => void; title?: string; className?: string; style?: CSSProperties }
export function ErrorState({ error, retry, title = 'This did not load', className, style }: ErrorStateProps) {
  return (
    <div className={cx('rk-empty', 'is-error', className)} style={style} role="alert">
      <Icon name="warning" size={36} />
      <h2>{title}</h2>
      <div className="rk-empty-body">{say(error)}</div>
      {retry ? <div className="rk-empty-action"><Button icon="refresh" onClick={retry}>Try again</Button></div> : null}
    </div>
  );
}

export interface ProgressProps { /** From 0 to `max`. Leave out while the length is unknown. */ value?: number | null; max?: number; label?: string; className?: string; style?: CSSProperties; tone?: string }
export function Progress({ value, max = 1, label, className, style, tone }: ProgressProps) {
  const part = value == null ? null : Math.max(0, Math.min(1, value / max));
  return (
    <div
      className={cx('rk-progress', part === null && 'is-open', className)} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={part === null ? undefined : Math.round(part * 100)}
      style={{ ...(tone ? { '--fill': toneColour(tone) } : {}), ...style } as CSSProperties}
    ><i style={part === null ? undefined : { width: `${part * 100}%` }} /></div>
  );
}

/** A small count or word. `brass` asks for attention. */
export function Badge({ tone = 'plain', className, children, ...rest }: HTMLAttributes<HTMLSpanElement> & { tone?: 'plain' | 'brass' | 'accent' | 'good' | 'warn' | 'bad' }) {
  return <span {...rest} className={cx('rk-badge', `is-${tone}`, className)}>{children}</span>;
}

export interface TagProps { tone?: string; onRemove?: () => void; onClick?: () => void; active?: boolean; icon?: IconName | (string & {}); children: ReactNode; className?: string; style?: CSSProperties }
export function Tag({ tone, onRemove, onClick, active, icon, children, className, style }: TagProps) {
  const inside = <>{icon ? <Icon name={icon} size={14} /> : null}<span>{children}</span></>;
  return (
    <span className={cx('rk-tag', tone && 'has-tone', active && 'is-active', onClick && 'is-button', className)} style={{ ...(tone ? { '--tone': toneColour(tone) } : {}), ...style } as CSSProperties}>
      {onClick ? <button type="button" className="rk-tag-main" aria-pressed={active} onClick={onClick}>{inside}</button> : inside}
      {onRemove ? <button type="button" className="rk-tag-x" aria-label={`Remove ${typeof children === 'string' ? children : ''}`.trim()} onClick={(e) => { e.stopPropagation(); onRemove(); }}><Icon name="close" size={12} /></button> : null}
    </span>
  );
}

export interface AvatarUser { username?: string; displayName?: string; colour?: string | null; picture?: string | null; online?: boolean }
export function Avatar({ user, size = 28, className, style, showOnline }: { user: AvatarUser | null | undefined; size?: number; className?: string; style?: CSSProperties; showOnline?: boolean }) {
  const name = (user?.displayName || user?.username || '').trim();
  const words = name.split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [...words[0]][0] + [...words[words.length - 1]][0] : [...name].slice(0, size > 24 ? 2 : 1).join('');
  const colour = user?.colour || 'ink';
  const fill = toneColour(colour);
  const ink = parseHex(colour) ? readableOn(colour) : fill === colour ? 'var(--paper)' : `var(--on-tone-${colour})`;
  return (
    <span className={cx('rk-avatar', className)} role="img" aria-label={name || 'Unknown person'} style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.4)), background: fill, color: ink, ...style }}>
      {user?.picture ? <img src={user.picture} alt="" draggable={false} /> : letters.toUpperCase() || <Icon name="user" size={Math.round(size * 0.65)} />}
      {showOnline && user?.online ? <i className="rk-avatar-on" title="At their desk" /> : null}
    </span>
  );
}

/** `<Kbd keys="mod+k" />` or `<Kbd>Enter</Kbd>`. */
export function Kbd({ keys, children, className }: { keys?: string; children?: ReactNode; className?: string }) {
  return <kbd className={cx('rk-kbd', className)}>{keys ? formatKeys(keys) : children}</kbd>;
}
