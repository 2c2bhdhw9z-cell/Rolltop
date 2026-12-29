import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, cx, DateField, Icon, IconButton, Menu, NumberField, Popover, Segmented, Select, TagField, TextArea, TiesPanel, TimeField, type MenuItems } from '@rt/kit';
import { describeRepeat, firstRepeat, formatWhen, onFlush, type RepeatRule } from '@rt/sdk';
import { edit } from './act';
import { dateOf, shift, type Book, type Patch, type T } from './logic';
import { inWords, names, REMIND, today } from './names';
import { Tick, type RowHandlers } from './Row';
import { Quick } from './Quick';

/** Text that saves itself after a pause, on leaving and before the page goes. What is being typed is never replaced. */
export function useDraft(value: string, save: (text: string) => Promise<any> | void, wait = 700) {
  const [text, show] = useState(value); const s = useRef({ text: value, dirty: false, touched: false, timer: 0 }); const saver = useRef(save); saver.current = save;
  const flush = useCallback(() => { clearTimeout(s.current.timer); if (!s.current.dirty) return; s.current.dirty = false; return saver.current(s.current.text); }, []);
  useEffect(() => { if (!s.current.touched) { s.current.text = value; show(value); } }, [value]);
  useEffect(() => { const off = onFlush(flush); return () => { off(); flush(); }; }, [flush]);
  const last = useRef(value); last.current = value;
  return { value: text, onChange: (t: string) => { s.current.text = t; s.current.dirty = s.current.touched = true; show(t); clearTimeout(s.current.timer); s.current.timer = window.setTimeout(flush, wait); }, onBlur: () => { flush(); s.current.touched = false; if (!s.current.text.trim() && last.current) { s.current.text = last.current; show(last.current); } }, flush };
}

const nthOf = (k: string) => Math.ceil(dateOf(k).getDate() / 7); const WEEK = [1, 2, 3, 4, 5, 6, 0]; const LETTER = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export function repeatChoices(due: string): RepeatRule[] {
  const d = dateOf(due); const n = nthOf(due); const last = shift(due, 7).slice(0, 7) !== due.slice(0, 7);
  return [{ every: 1, unit: 'day' }, { every: 1, unit: 'week', days: [1, 2, 3, 4, 5] }, { every: 1, unit: 'week', days: [d.getDay()] }, { every: 2, unit: 'week', days: [d.getDay()] }, { every: 1, unit: 'month', monthDay: d.getDate() }, { every: 1, unit: 'month', nth: { n: last ? -1 : n, day: d.getDay() } }, { every: 1, unit: 'year', month: d.getMonth() + 1, monthDay: d.getDate() }];
}
function RepeatEditor({ t, set }: { t: T; set: (p: Patch) => void }) {
  const due = t.due ?? today(); const r: RepeatRule = t.repeat ?? { every: 1, unit: 'week', days: [dateOf(due).getDay()] };
  const put = (n: Partial<RepeatRule>) => { const next: any = { ...r, ...n }; if (n.unit && n.unit !== r.unit) { delete next.days; delete next.monthDay; delete next.month; delete next.nth; if (n.unit === 'week') next.days = [dateOf(due).getDay()]; if (n.unit === 'month' || n.unit === 'year') next.monthDay = dateOf(due).getDate(); if (n.unit === 'year') next.month = dateOf(due).getMonth() + 1; } if (!next.until) delete next.until; if (!next.fromDone) delete next.fromDone; set({ repeat: next, due: next.unit === 'week' ? firstRepeat(next, due) : due }); };
  return <div className="app-tasks-repeat">
    <div className="app-tasks-repeat-row"><span>Every</span><NumberField label="How many" hideLabel value={r.every} min={1} max={99} onChange={(every) => put({ every })} /><Select label="Unit" hideLabel value={r.unit} onChange={(unit) => put({ unit })} options={(['day', 'week', 'month', 'year'] as const).map((u) => ({ value: u, label: r.every > 1 ? `${u}s` : u }))} /></div>
    {r.unit === 'week' ? <div className="app-tasks-weekdays" role="group" aria-label="On these days">{WEEK.map((d) => { const on = !!r.days?.includes(d); return <button key={d} type="button" aria-pressed={on} onClick={() => { const days = on ? r.days!.filter((x) => x !== d) : [...(r.days ?? []), d]; if (days.length) put({ days }); }}>{LETTER[d]}</button>; })}</div> : null}
    <Select label="Count from" value={r.fromDone ? 'done' : 'due'} onChange={(v) => put({ fromDone: v === 'done' })} options={[{ value: 'due', label: 'the day it was due' }, { value: 'done', label: 'the day it was done' }]} />
    <DateField label="Until (can stay empty)" value={r.until ?? ''} min={due} clearable onChange={(until) => put({ until })} /><p className="rk-hint">{describeRepeat(r)}</p>
  </div>;
}

interface Props { t: T; book: Book; tags: string[]; h: RowHandlers; over: boolean; close: () => void; openTask: (id: string) => void; addStep: (parent: T, text: string, q: any) => void; projectItems: (ids: string[]) => MenuItems; remove: () => void; skip: (t: T) => void }
export function Detail({ t, book, tags, h, over, close, openTask, addStep, projectItems, remove, skip }: Props) {
  const set = (p: Patch, label = 'Changed', deep = false) => edit(book, [t.id], p, `${label}: ${t.title}`, { deep });
  const title = useDraft(t.title, (v) => { const n = v.replace(/\s*\n\s*/g, ' ').trim(); if (n) return edit(book, [t.id], { title: n }, 'Title changed', { merge: `title-${t.id}` }); }); const note = useDraft(t.note ?? '', (v) => edit(book, [t.id], { note: v.trim() ? v : null }, 'Note changed', { merge: `note-${t.id}` }));
  const box = useRef<HTMLTextAreaElement>(null); const p = book.projectOf(t); const parent = book.parentOf(t); const steps = book.childrenOf(t.id); const due = t.due ?? today(); const choices = repeatChoices(due); const now = t.repeat ? describeRepeat(t.repeat) : '';
  const times = book.items.filter((x) => x.repeatOf === t.id && x.done); const lastDone = times.reduce((m, x) => Math.max(m, x.doneAt ?? 0), 0);
  const remind = REMIND(!!t.time); if (t.remind !== undefined && !remind.some(([v]) => v === t.remind)) remind.push([t.remind, `${t.remind} minutes before`]);
  return (
    <aside className={cx('tasks-detail', over && 'is-over')} aria-label="Details" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); e.stopPropagation(); (document.activeElement as HTMLElement)?.blur?.(); close(); h.focus(t.id); } }}>
      <div className="tasks-detail-head">{over ? <Button size="s" variant="quiet" icon="chevron-left" onClick={close}>Back to the list</Button> : <span className="tasks-detail-made">{t.done && t.doneAt ? `Done ${formatWhen(t.doneAt)}` : `Written down ${formatWhen(t.createdAt)}`}</span>}<span className="rk-spacer" /><IconButton icon="more" label="More" onClick={(e) => h.menu(t, e)} />{over ? null : <IconButton icon="close" label="Close details" onClick={close} />}</div>
      <div className="tasks-detail-body">
        {parent ? <button type="button" className="tasks-parent" onClick={() => openTask(parent.id)}><Icon name="arrow-up" size={14} />Step of {parent.title}</button> : null}
        <div className="tasks-detail-title"><Tick t={t} onClick={() => h.toggle(t)} size={22} /><textarea ref={box} rows={1} className={cx(t.done && 'is-done')} aria-label="Title" maxLength={500} value={title.value} onChange={(e) => title.onChange(e.target.value)} onBlur={title.onBlur} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); title.flush(); } }} /></div>
        <dl className="tasks-fields">
          <dt>Date</dt><dd><DateField label="Date" hideLabel value={t.due ?? ''} clearable onChange={(d) => set(d ? { due: d } : { due: null, time: null, repeat: null, remind: null }, 'Date')} />
            {t.due ? <TimeField label="Time" hideLabel value={t.time ?? ''} onChange={(time) => set(time ? { time, ...(t.remind === undefined && !t.time ? { remind: 0 } : {}) } : { time: null }, 'Time')} /> : <span className="tasks-fast"><Button size="s" onClick={() => set({ due: today() }, 'Date')}>Today</Button><Button size="s" onClick={() => set({ due: shift(today(), 1) }, 'Date')}>Tomorrow</Button></span>}{t.time ? <Button size="s" variant="quiet" onClick={() => set({ time: null }, 'Time')}>No time</Button> : null}</dd>
          <dt>Repeat</dt><dd><Menu trigger={<Button size="s" icon="repeat" iconAfter="chevron-down" className="tasks-wide">{now || 'Does not repeat'}</Button>} items={[{ label: 'Does not repeat', checked: !t.repeat, run: () => set({ repeat: null }, 'Repeat') }, ...choices.map((r) => ({ label: describeRepeat(r), checked: now === describeRepeat(r), run: () => set({ repeat: r, due: firstRepeat(r, due) }, 'Repeat') }))]} />
            <Popover width={270} label="Repeat in another way" align="end" trigger={<IconButton icon="sliders" label="Repeat in another way" />}><RepeatEditor t={t} set={(q) => set(q, 'Repeat')} /></Popover>
            {t.repeat ? <p className="rk-hint">{times.length ? `Done ${times.length === 1 ? 'once' : `${times.length} times`}, last ${formatWhen(lastDone)}. ` : ''}<button type="button" className="rk-linkish" onClick={() => skip(t)}>Skip once</button></p> : null}</dd>
          <dt>Reminder</dt><dd>{t.due ? <Select label="Reminder" hideLabel value={t.remind ?? -1} onChange={(v) => set({ remind: v < 0 ? null : v }, 'Reminder')} options={remind.map(([value, label]) => ({ value, label }))} /> : <span className="rk-hint">Needs a date first.</span>}</dd>
          <dt>Priority</dt><dd><Segmented label="Priority" value={t.priority ?? 0} onChange={(n) => set({ priority: n || null }, 'Priority')} options={[{ value: 0, label: 'None' }, { value: 1, label: 'Low' }, { value: 2, label: 'Medium' }, { value: 3, label: 'High' }]} /></dd>
          <dt>Project</dt><dd><Menu trigger={<Button size="s" icon="folder" iconAfter="chevron-down" className="tasks-wide">{p?.name ?? 'No project'}</Button>} items={() => projectItems([t.id])} />{p?.sections?.length ? <Select label="Section" hideLabel value={book.sectionOf(t) ?? ''} onChange={(s) => set({ section: s || null }, 'Section', true)} options={[{ value: '', label: 'No section' }, ...p.sections.map((s) => ({ value: s.id, label: s.name }))]} /> : null}</dd>
          <dt>Tags</dt><dd><TagField label="Tags" hideLabel value={t.tags ?? []} onChange={(l) => set({ tags: l.map((x) => x.replace(/^#/, '').trim().replace(/\s+/g, '-')).filter(Boolean) }, 'Tags')} suggestions={tags} placeholder="Add a tag" /></dd>
        </dl>
        <section className="tasks-sub"><h3>Steps{steps.length ? ` (${steps.filter((x) => x.done).length} of ${steps.length} done)` : ''}</h3>
          {steps.map((k) => <div key={k.id} className={cx('tasks-step', k.done && 'is-done')}><Tick t={k} onClick={() => h.toggle(k)} size={17} /><button type="button" onClick={() => openTask(k.id)}>{k.title}{k.due ? <small>{names.day(k.due)}</small> : null}</button></div>)}
          <Quick small book={book} tags={tags} label="New step" placeholder="Add a step" add={(text, q) => addStep(t, text, q)} />
        </section>
        <TextArea label="Note" value={note.value} onChange={note.onChange} onBlur={note.onBlur} rows={4} grow maxRows={18} placeholder="Anything that helps to get it done" />
        <TiesPanel subject={{ type: 'task', id: t.id, title: t.title, app: 'tasks', args: { id: t.id } }} />
        <div className="tasks-detail-foot"><Button variant="quiet" size="s" icon="trash" onClick={remove}>Delete task</Button>{t.due && !t.done ? <span className="rk-hint">Due {inWords(t.due)}</span> : null}</div>
      </div>
    </aside>
  );
}
