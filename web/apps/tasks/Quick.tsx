import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { cx, Icon, IconButton } from '@rt/kit';
import { describeRepeat, onFlush, parseQuick, type Quick as Parsed } from '@rt/sdk';
import { type Book, type Patch } from './logic';
import { clock, dayName, longDay, monthFirst } from './names';

export interface QuickHandle { focus(): void; fill(text: string): void }
interface Props { book: Book; tags: string[]; add: (text: string, q: Parsed, open: boolean) => void; where?: Patch; placeholder?: string; small?: boolean; autoFocus?: boolean; onLeave?: () => void; draft?: string; onDraft?: (text: string) => void; onLines?: (text: string) => boolean; label?: string; ref?: Ref<QuickHandle> }
const PRIO = ['', 'Low', 'Medium', 'High'];

/** One line that understands days, times, repeats, #tags, +projects and !!! while you type. */
export function Quick({ book, tags, add, where = {}, placeholder = 'Add a task', small, autoFocus, onLeave, draft = '', onDraft, onLines, label = 'New task', ref }: Props) {
  const [text, setText] = useState(draft); const [plain, setPlain] = useState<string[]>([]); const [focus, setFocus] = useState(false); const [caret, setCaret] = useState(0); const [pick, setPick] = useState(0); const [shut, setShut] = useState(''); const input = useRef<HTMLInputElement>(null); const mirror = useRef<HTMLDivElement>(null); const box = useRef<HTMLDivElement>(null);
  const projects = useMemo(() => book.plist.filter((p) => !p.archived).map((p) => p.name), [book.plist]); const minute = Math.floor(Date.now() / 60000);
  const q = useMemo(() => parseQuick(text, new Date(), { projects, plain, monthFirst }), [text, projects, plain, minute]);
  useImperativeHandle(ref, () => ({ focus: () => input.current?.focus(), fill: (t) => { setText(t); setPlain([]); requestAnimationFrame(() => { input.current?.focus(); input.current?.setSelectionRange(t.length, t.length); }); } }), []);
  // The draft is kept with the window, so that a reload in the middle of a line brings it back.
  const last = useRef({ text, saved: draft }); last.current.text = text; const keep = useRef(onDraft); keep.current = onDraft;
  useEffect(() => { const go = () => { if (last.current.text !== last.current.saved) { last.current.saved = last.current.text; keep.current?.(last.current.text); } }; const t = setTimeout(go, 500); const off = onFlush(go); return () => { clearTimeout(t); off(); }; }, [text]);

  const word = /(?:^|\s)([#+])([^\s#+"]*)$/.exec(text.slice(0, caret)); const offers = useMemo(() => { if (!word || shut === word[0]) return []; const w = word[2].toLowerCase(); return (word[1] === '#' ? tags : projects).filter((x) => x.toLowerCase().startsWith(w) && x.toLowerCase() !== w).slice(0, 6); }, [word?.[0], tags, projects, shut]);
  const choose = (name: string) => { if (!word) return; const from = caret - word[2].length; const put = word[1] === '+' && /[^\p{L}\p{N}_&-]/u.test(name) && !projects.includes(name) ? `"${name}"` : name; const next = `${text.slice(0, from)}${put} ${text.slice(caret).trimStart()}`; const c = from + put.length + 1; setText(next); setCaret(c); setPick(0); requestAnimationFrame(() => input.current?.setSelectionRange(c, c)); };
  const send = (open = false) => { if (!text.trim()) return; add(text.trim(), q, open); setText(''); setPlain([]); setCaret(0); last.current.saved = ''; last.current.text = ''; keep.current?.(''); };
  const chips = useMemo(() => {
    const said = (kind: string) => q.spans.filter((s) => s.kind === kind).map((s) => text.slice(s.from, s.to).trim()); const l: { icon: string; text: string; off: string[]; title?: string }[] = []; if (!q.title) return l;
    if (said('date').length) l.push({ icon: 'calendar', text: dayName(q.due!), title: longDay(q.due!), off: said('date') }); if (said('time').length) l.push({ icon: 'clock', text: `${said('date').length || q.repeat || (where.due && q.due === where.due) ? '' : `${dayName(q.due!)} `}${q.time ? clock(q.time) : 'Any time'}`, off: said('time') });
    if (q.repeat) l.push({ icon: 'repeat', text: `${describeRepeat(q.repeat)}${said('date').length ? '' : `, first ${dayName(q.due!).toLowerCase() === 'today' ? 'today' : dayName(q.due!)}`}`, off: said('repeat') }); if (q.priority) l.push({ icon: 'flag', text: `${PRIO[q.priority]} priority`, off: said('priority') });
    if (q.project) l.push({ icon: 'folder', text: projects.some((p) => p === q.project) ? q.project : `New project ${q.project}`, off: said('project') }); for (const t of said('tag')) l.push({ icon: 'tag', text: t.slice(1), off: [t] }); return l;
  }, [q, text, projects]);
  let p = 0; const marks: React.ReactNode[] = []; for (const s of q.title ? q.spans : []) { marks.push(text.slice(p, s.from), <mark key={s.from} data-kind={s.kind}>{text.slice(s.from, s.to)}</mark>); p = s.to; } marks.push(text.slice(p));

  return (
    <div ref={box} className={cx('tasks-quick', small && 'is-small', focus && 'is-focus')} data-nodrag onBlur={(e) => { if (!box.current?.contains(e.relatedTarget as Node)) { setFocus(false); if (!text.trim() && onLeave) setTimeout(() => { if (!box.current?.contains(document.activeElement)) onLeave(); }, 180); } }} onFocus={() => setFocus(true)}>
      <div className="tasks-quick-line">
        <Icon name="plus" size={small ? 16 : 20} />
        <div className="tasks-quick-type">
          <div ref={mirror} className="tasks-quick-mirror" aria-hidden="true">{marks}</div>
          <input
            ref={input} value={text} aria-label={label} placeholder={placeholder} autoFocus={autoFocus} autoComplete="off" enterKeyHint="done" maxLength={600}
            onChange={(e) => { setText(e.target.value); setCaret(e.target.selectionStart ?? 0); setPick(0); setShut(''); }} onSelect={(e) => { setCaret(e.currentTarget.selectionStart ?? 0); if (mirror.current) mirror.current.scrollLeft = e.currentTarget.scrollLeft; }} onScroll={(e) => { if (mirror.current) mirror.current.scrollLeft = e.currentTarget.scrollLeft; }}
            onPaste={(e) => { const t = e.clipboardData.getData('text'); if (/\n/.test(t.trim()) && onLines?.(t)) e.preventDefault(); }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (offers.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setPick((pick + (e.key === 'ArrowDown' ? 1 : offers.length - 1)) % offers.length); return; }
              if (offers.length && word && word[2] && (e.key === 'Enter' || e.key === 'Tab')) { e.preventDefault(); choose(offers[Math.min(pick, offers.length - 1)]); return; }
              if (e.key === 'Enter') { e.preventDefault(); send(e.ctrlKey || e.metaKey); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (offers.length && word) setShut(word[0]); else { e.currentTarget.blur(); if (!text.trim()) onLeave?.(); } }
            }}
          />
          {focus && offers.length > 0 && word ? <ul className="tasks-offers" role="listbox" aria-label={word[1] === '#' ? 'Tags' : 'Projects'}>{offers.map((o, i) => <li key={o} role="option" aria-selected={i === pick} className={cx(i === pick && 'is-at')} onMouseDown={(e) => { e.preventDefault(); choose(o); }}><Icon name={word[1] === '#' ? 'tag' : 'folder'} size={16} />{o}</li>)}</ul> : null}
        </div>
        {text.trim() ? <button type="button" className="tasks-quick-add" onMouseDown={(e) => e.preventDefault()} onClick={() => { send(); input.current?.focus(); }}>Add</button> : null}
      </div>
      {chips.length ? <div className="tasks-chips" aria-live="polite" aria-label="Understood">{chips.map((c) => <span key={c.icon + c.text} className="tasks-chip" title={c.title}><Icon name={c.icon} size={14} /><span>{c.text}</span><IconButton icon="close" size="s" label={`Leave “${c.off.join(' ')}” as words`} onMouseDown={(e) => e.preventDefault()} onClick={() => { setPlain([...plain, ...c.off]); input.current?.focus(); }} /></span>)}</div>
        : !text && !small && book.items.length < 3 ? <p className="tasks-quick-hint">Try <b>Pay rent tomorrow 9am !high #home every month</b>. A plus sign and a name puts it into a project.</p> : null}
    </div>
  );
}
