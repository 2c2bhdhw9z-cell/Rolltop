import { useId, useImperativeHandle, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import { Avatar, cx, Icon } from '@rt/kit';
import { useCollection, useUsers, type User } from '@rt/sdk';
export interface ToHandle { focus(): void; /** Takes the name that is still being typed. False when nobody is called that. */ settle(): boolean }
type Offer = { key: string; name: string; detail: string; ids: string[]; user?: User };
const plain = (s: string) => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();

/** A line for the people a letter goes to. Names are completed from everybody on this desk, and from the groups in People. */
export function To({ label, value, onChange, taken, handle, after, autoFocus }: { label: string; value: string[]; onChange: (ids: string[]) => void; taken: string[]; handle?: Ref<ToHandle>; after?: ReactNode; autoFocus?: boolean }) {
  const users = useUsers(); const { items } = useCollection<any>('people.contacts'); const [text, setText] = useState(''); const [open, setOpen] = useState(false); const [at, setAt] = useState(0); const [bad, setBad] = useState(false); const input = useRef<HTMLInputElement>(null); const id = useId();
  const groups = useMemo(() => { const g = new Map<string, string[]>(); for (const c of items) if (c.userId && users.some((u) => u.id === c.userId)) for (const n of c.groups ?? []) g.set(n, [...(g.get(n) ?? []), c.userId]); return g; }, [items, users]);
  const offers = useMemo<Offer[]>(() => { const q = plain(text.trim().replace(/^@/, '')); const fits = (...s: string[]) => !q || s.some((x) => plain(x).split(/\s+/).some((w) => w.startsWith(q)) || plain(x).startsWith(q)); return [...users.filter((u) => !taken.includes(u.id) && fits(u.displayName, u.username)).map((u) => ({ key: u.id, name: u.displayName, detail: u.username, ids: [u.id], user: u })), ...(q ? [...groups].filter(([n, ids]) => fits(n) && ids.some((i) => !taken.includes(i))).map(([n, ids]) => ({ key: `g:${n}`, name: n, detail: `Group, ${ids.length} ${ids.length === 1 ? 'person' : 'people'}`, ids })) : [])].slice(0, 7); }, [text, users, taken, groups]);
  const take = (o: Offer) => { onChange([...value, ...o.ids.filter((i) => !taken.includes(i))]); setText(''); setBad(false); setAt(0); setOpen(false); input.current?.focus(); };
  const settle = () => { const q = plain(text.trim().replace(/^@/, '')); if (!q) { setText(''); return true; } const same = offers.filter((o) => plain(o.name) === q || plain(o.detail) === q); const hit = same.length === 1 ? same[0] : offers.length === 1 ? offers[0] : null; if (!hit) { setBad(true); return false; } onChange([...value, ...hit.ids.filter((i) => !taken.includes(i))]); setText(''); setBad(false); return true; };
  useImperativeHandle(handle, () => ({ focus: () => input.current?.focus(), settle }));
  const show = open && offers.length > 0;
  return <div className={cx('post-to', bad && 'is-bad')}>
    <label className="post-to-label" htmlFor={id}>{label}</label>
    <div className="post-to-line" onMouseDown={(e) => { if (e.target === e.currentTarget) { e.preventDefault(); input.current?.focus(); setOpen(true); } }}>
      {value.map((v) => { const u = users.find((x) => x.id === v); return <span key={v} className="post-person"><Avatar user={u} size={20} /><span>{u?.displayName ?? 'Somebody who left'}</span><button type="button" aria-label={`Take out ${u?.displayName ?? 'this person'}`} onClick={() => { onChange(value.filter((x) => x !== v)); input.current?.focus(); }}><Icon name="close" size={12} /></button></span>; })}
      <input ref={input} id={id} value={text} autoFocus={autoFocus} autoComplete="off" spellCheck={false} role="combobox" aria-expanded={show} aria-controls={`${id}-l`} aria-activedescendant={show ? `${id}-${at}` : undefined} aria-invalid={bad || undefined} placeholder={value.length ? '' : 'Name of a person on this desk'} size={Math.max(value.length ? 4 : 26, text.length + 2)}
        onChange={(e) => { const t = e.target.value; setBad(false); setAt(0); if (/[,;]$/.test(t)) { const q = plain(t.slice(0, -1).trim()); const o = offers.find((x) => plain(x.name) === q || plain(x.detail) === q) ?? offers[0]; if (o && q) { take(o); return; } } setText(t); setOpen(!!t.trim()); }}
        onClick={() => setOpen(true)} onBlur={() => { setOpen(false); if (text.trim()) settle(); }}
        onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (show && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : offers.length - 1)) % offers.length); } else if (e.key === 'ArrowDown' && !show) { e.preventDefault(); setOpen(true); } else if ((e.key === 'Enter' || (e.key === 'Tab' && text.trim() && !e.shiftKey)) && show) { e.preventDefault(); take(offers[Math.min(at, offers.length - 1)]); } else if (e.key === 'Enter') { e.preventDefault(); if (text.trim()) setBad(true); } else if (e.key === 'Escape' && show) { e.preventDefault(); e.stopPropagation(); setOpen(false); } else if (e.key === 'Backspace' && !text && value.length) onChange(value.slice(0, -1)); }} />
      {show ? <ul className="post-offers" id={`${id}-l`} role="listbox" aria-label="People">{offers.map((o, i) => <li key={o.key} id={`${id}-${i}`} role="option" aria-selected={i === at} className={cx(i === at && 'is-at')} onMouseDown={(e) => { e.preventDefault(); take(o); }} onMouseEnter={() => setAt(i)}>{o.user ? <Avatar user={o.user} size={24} showOnline /> : <span className="post-offer-group"><Icon name="users" size={16} /></span>}<b>{o.name}</b><small>{o.detail}</small></li>)}</ul> : null}
      {bad ? <p className="post-to-bad" role="alert">Nobody on this desk is called “{text.trim()}”.</p> : null}
    </div>
    {after}
  </div>;
}
