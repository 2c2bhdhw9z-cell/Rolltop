import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, MouseEvent as ME } from 'react';
import { Button, Checkbox, Dialog, EmptyState, ErrorState, IconButton, Loading, Menu, MonthGrid, Popover, SearchField, Segmented, Select, Spacer, Split, SplitButton, TextArea, Toolbar, openMenu, useCloseSide } from '@rt/kit';
import { files, os, useCollection, useKeys, useNow, useSetting } from '@rt/sdk';
import type { AppProps, Rec } from '@rt/sdk';
import { Editor, ZoneList } from './Editor';
import { AgendaView, MonthView, WeekView, YearView, nameDay, weekNo, zoneName } from './views';
import type { NewAt, Target } from './views';
import { CalDialog, FreeDialog, ImportDialog, exportIcs, fromComputer, printCalendar, readIcs, removeCal } from './more';
import type { Incoming } from './more';
import { R, REMIND, REMIND_DAY, change, changed, draftOf, eventById, here, itemOf, newDraft, readWords, redo, removeItem, sayDay, saveDraft, sayWhen, spanOf, todayKey, undo, useCalendars, useItems } from './model';
import type { Cal, CalEvent, Draft, Ev, Item } from './model';
import './style.css';

type View = 'day' | 'week' | 'month' | 'year' | 'agenda';
const VIEWS: { value: View; label: string }[] = [{ value: 'day', label: 'Day' }, { value: 'week', label: 'Week' }, { value: 'month', label: 'Month' }, { value: 'year', label: 'Year' }, { value: 'agenda', label: 'Agenda' }];
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
const localeStart = (): 0 | 1 => { try { const l: any = new Intl.Locale(navigator.language); const w = l.getWeekInfo?.() ?? l.weekInfo; return w?.firstDay === 7 ? 0 : 1; } catch { return 1; } };
const monthShift = (k: string, by: number) => { const i = Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1 + by; const y = Math.floor(i / 12); const m = (i % 12) + 1; return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(Number(k.slice(8)), R.daysInMonth(y, m))).padStart(2, '0')}`; };

export default function Calendar({ win, args }: AppProps) {
  const { items: evs, ready, error } = useCollection<CalEvent>('calendar.events'); const { cals } = useCalendars(); const { items: tasks } = useCollection<any>('tasks.items');
  const [savedView, setSavedView] = useSetting<View>('calendar.view', 'month'); const view: View = VIEWS.some((v) => v.value === win.state.view) ? win.state.view : savedView; const now = useNow(60000); const today = todayKey();
  const [weekStart, setWeekStart] = useSetting<0 | 1>('calendar.weekStart', useMemo(localeStart, [])); const [weekends, setWeekends] = useSetting('calendar.weekends', true); const [weekNumbers, setWeekNumbers] = useSetting('calendar.weekNumbers', false); const [showTasks, setShowTasks] = useSetting('calendar.tasks', true); const [zone2, setZone2] = useSetting('calendar.zone2', ''); const [length, setLength] = useSetting('calendar.length', 60); const [remind, setRemind] = useSetting<number[]>('calendar.remind', [10]); const [remindDay, setRemindDay] = useSetting<number[]>('calendar.remindAllDay', []); const [zone, setZone] = useSetting('calendar.zone', ''); const [lastCal, setLastCal] = useSetting('calendar.last', ''); const [hours] = useSetting<[string, string]>('calendar.hours', ['08:00', '18:00']);
  useEffect(() => { if (zone !== here()) setZone(here()); }, [zone]);
  const cursor: string = R.isDay(win.state.day) ? win.state.day : today; const goTo = useCallback((d: string) => win.setState({ day: d === todayKey() ? null : d }), [win]); const setView = (v: View) => { win.setState({ view: v }); setSavedView(v); };
  const narrow = win.width < 620; const room = win.width - (win.width < 820 ? 0 : 248); const small = room < 925;
  const [draft, setDraftState] = useState<Draft | null>(() => (win.state.draft?.was ? win.state.draft : null)); const [open, setOpen] = useState(!!draft); const cur = useRef<Draft | null>(draft); const [q, setQ] = useState(''); const [find, setFind] = useState(false); const [ahead, setAhead] = useState(60);
  const [calDlg, setCalDlg] = useState<Partial<Rec<Cal>> | null>(null); const [incoming, setIncoming] = useState<Incoming | null>(null); const [free, setFree] = useState(false); const [zoneDlg, setZoneDlg] = useState(false);
  const setDraft = useCallback((d: Draft | null) => { cur.current = d; setDraftState(d); win.setState({ draft: d }); }, [win]);
  const calendar = cals.some((c) => c.id === lastCal) ? lastCal : cals[0].id;

  // ---- the form: closing it keeps what was typed
  const closing = useRef<Promise<boolean>>(Promise.resolve(true)); const saving = useRef<Draft | null>(null); const closedAt = useRef(0);
  const finish = useCallback((how: 'save' | 'leave'): Promise<boolean> => {
    const d = cur.current; if (!d) return Promise.resolve(true); if (saving.current === d) return closing.current; saving.current = d; closedAt.current = performance.now(); setOpen(false);
    const p = (async () => {
      const words = d.title.trim() || d.note.trim() || d.place.trim(); if (!d.id && how === 'leave' && !words) { setDraft(null); return true; }
      const isNew = !d.id || !eventById(d.id); const r = await saveDraft(d, 'change', isNew ? `Added ${d.title.trim() || 'the event'}, ${sayWhen(spanOf(d), d.allDay)}` : undefined);
      if (r === 'back') { setOpen(true); return false; } if (isNew || r === 'saved') setLastCal(d.calendar); if (cur.current === d) setDraft(null); return true;
    })().finally(() => { saving.current = null; }); closing.current = p; return p;
  }, [setDraft, setLastCal]);
  const show = useCallback(async (d: Draft) => { if (cur.current && !(await finish('leave'))) return; await closing.current; setDraft(d); setOpen(true); }, [finish, setDraft]);
  const start = useCallback((p: NewAt & { title?: string }) => { show(newDraft({ calendar, ...p })); }, [calendar, show]);
  const openItem = useCallback(async (i: Item) => { if (i.kind === 'draft') { setOpen(true); return; } if (i.kind === 'task') { os.open('tasks', { id: i.id }); return; } const e = eventById(i.id); const o = e && R.occurrence(e, i.on, here()); if (e && o) show(draftOf(e, o)); }, [show]);
  useEffect(() => win.onBeforeClose(async () => finish('leave')), [finish]);
  const openId = useCallback((id: string, day?: string, on?: string) => {
    const e = eventById(id); if (!e) { os.toast('This event is no longer there.'); return; } const z = here();
    const o = (on && R.occurrence(e, on, z)) || (day && R.isDay(day) && R.expand(e, R.midnight(day, z), R.midnight(R.shiftDay(day, 1), z), z)[0]) || R.nextAfter(e, Date.now(), z) || R.lastBefore(e, Date.now(), z) || R.occurrence(e, R.startDayOf(e, z), z); if (!o) return; goTo(day && R.isDay(day) ? day : o.day); show(draftOf(e, o));
  }, [goTo, show]);

  // ---- what others ask for
  const handled = useRef<any>(null);
  useEffect(() => {
    if (!ready || handled.current === args) return; const first = handled.current === null; handled.current = args; const sig = JSON.stringify(args ?? {}); if (first && win.state.seen === sig) return; win.setState({ seen: sig });
    if (args?.fileId) files.get(args.fileId).then(async (n) => { const r = readIcs(await files.readText(n.id), n.name); if (r) setIncoming(r); }).catch(os.fail);
    else if (args?.id) openId(String(args.id), args.day, args.on);
    else if (args?.new) { const n = typeof args.new === 'object' ? args.new : {}; const s = typeof n.start === 'number' ? n.start : undefined; const day = R.isDay(n.day) ? n.day : R.isDay(args.day) ? args.day : undefined; if (day || s) goTo(day ?? R.wallOf(s!, here()).day); show({ ...newDraft({ calendar, title: typeof n.title === 'string' ? n.title : '', start: s, end: typeof n.end === 'number' ? n.end : undefined, day, allDay: !!n.allDay, place: typeof n.place === 'string' ? n.place : '', note: typeof n.note === 'string' ? n.note : '', repeat: n.repeat?.every ? n.repeat : null }) }); }
    else if (R.isDay(args?.day)) { goTo(args.day); if (view === 'year' || view === 'agenda') setView('day'); }
  }, [args, ready]);

  // ---- which days
  const days = useMemo(() => {
    const n = R.dayNum(cursor); const from = n - ((R.weekdayOf(n) - weekStart + 7) % 7); const list = (a: number, c: number) => Array.from({ length: c }, (_, i) => R.dayKeyOf(a + i));
    if (view === 'day') return [cursor]; if (view === 'week') { if (narrow) return list(n, 3); const l = list(from, 7); return weekends ? l : l.filter((d) => ![0, 6].includes(R.weekdayOf(R.dayNum(d)))); }
    if (view === 'month') { const first = R.dayNum(`${cursor.slice(0, 7)}-01`); const lead = (R.weekdayOf(first) - weekStart + 7) % 7; return list(first - lead, Math.ceil((lead + R.daysInMonth(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)))) / 7) * 7); }
    if (view === 'year') return [`${cursor.slice(0, 4)}-01-01`, `${cursor.slice(0, 4)}-12-31`]; return [cursor, R.shiftDay(cursor, ahead)];
  }, [cursor, view, weekStart, weekends, narrow, ahead]);
  const z = here(); const from = R.midnight(days[0], z); const to = R.midnight(R.shiftDay(days[days.length - 1], 1), z); const base = useItems(from, to, evs, cals, tasks, showTasks && view !== 'year');
  const items = useMemo(() => {
    if (!draft) return base; const cal = cals.find((c) => c.id === draft.calendar) ?? cals[0]; const s = spanOf(draft); const a = R.wallOf(s.start, z).day; const own = draft.id ? base.filter((i) => !(i.id === draft.id && i.on === draft.on)) : base; if (s.start >= to || (s.end <= from && s.end > s.start)) return own;
    return [...own, { key: draft.id ? `${draft.id}@${draft.on}` : 'draft', kind: 'draft' as const, id: draft.id ?? '', on: draft.on ?? '', title: draft.title, start: s.start, end: s.end, allDay: draft.allDay, day: draft.allDay ? draft.day : a, endDay: draft.allDay ? draft.endDay : R.wallOf(Math.max(s.start, s.end - 1), z).day, tone: draft.colour ?? cal.colour, place: draft.place, repeats: !!draft.repeat }].sort((x, y) => Number(y.allDay) - Number(x.allDay) || x.start - y.start);
  }, [base, draft, cals, from, to]);
  const go = (by: number) => goTo(view === 'day' ? R.shiftDay(cursor, by) : view === 'week' ? R.shiftDay(cursor, by * (narrow ? 3 : 7)) : view === 'month' ? monthShift(cursor, by) : view === 'year' ? monthShift(cursor, by * 12) : R.shiftDay(cursor, by * 7));
  const title = view === 'year' ? cursor.slice(0, 4) : view === 'month' ? nameDay(cursor, { month: narrow ? 'short' : 'long', year: 'numeric' }) : view === 'day' ? nameDay(cursor, narrow ? { weekday: 'short', day: 'numeric', month: 'short' } : { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : view === 'agenda' ? `From ${sayDay(cursor)}` : rangeName(days[0], days[days.length - 1], narrow);
  useEffect(() => { win.setTitle(view === 'agenda' ? 'Calendar' : `Calendar: ${title}`); }, [title, view]);
  const isNow = days[0] <= today && days[days.length - 1] >= today && (view !== 'month' || cursor.slice(0, 7) === today.slice(0, 7));

  // ---- doing things
  const move = useCallback(async (i: Item, t: Target) => {
    const e = eventById(i.id); const o = e && R.occurrence(e, i.on, here()); if (!e || !o) return; if (cur.current && !(await finish('leave'))) return; const d = draftOf(e, o); let n: Draft;
    if ('day' in t) n = { ...d, allDay: true, day: t.day, endDay: t.endDay, remind: d.allDay ? d.remind : remindDay }; else { const a = R.wallOf(t.start, d.zone); const b = R.wallOf(t.end, d.zone); const time = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.floor(m % 60)).padStart(2, '0')}`; n = { ...d, allDay: false, day: a.day, time: time(a.min), endDay: b.day, endTime: time(b.min), remind: d.allDay ? remind : d.remind }; }
    if (!changed(n)) return; setDraftState(n); await saveDraft(n, 'move', `Moved to ${sayWhen(spanOf(n), n.allDay)}`); setDraftState(cur.current);
  }, [finish, remind, remindDay]);
  const drop = useCallback(async (id: string, on: string) => { if (await removeItem(id, on)) { if (cur.current?.id === id) { setOpen(false); setDraft(null); } } }, [setDraft]);
  const copyOf = (i: { id: string; on: string }) => { const e = eventById(i.id); const o = e && R.occurrence(e, i.on, here()); if (!e || !o) return; const { uid, series, seriesDay, except, repeat, createdAt, updatedAt, ...x } = e; show({ ...draftOf(x as Ev, o), id: undefined, on: undefined, title: e.title, was: '' }); };
  const sendIt = async (e: Ev) => { try { const { writeIcs } = await import('./ics'); const f = await files.ensure('/Documents'); const n = await files.create(f.id, `${e.title.replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'Event'}.ics`, writeIcs([{ ...e, series: undefined }], e.title), { onConflict: 'rename' }); os.open('post', { compose: { subject: e.title, body: `${sayWhen(e, e.allDay)}${e.place ? `\n${e.place}` : ''}\n`, attach: [n.id] } }); } catch (x) { os.fail(x); } };
  const more = (id: string, on: string) => { const e = eventById(id); return [
    { label: 'Make a copy', icon: 'copy', run: async () => { if (await finish('leave')) copyOf({ id, on }); } }, { label: 'Copy as text', icon: 'paste-plain', run: () => { const o = e && R.occurrence(e, on, here()); if (e && o) os.copy(`${e.title}\n${sayWhen(o, o.allDay)}${e.place ? `\n${e.place}` : ''}`).then(() => os.toast('Copied')); } },
    { label: 'Make a task of it', icon: 'tasks', run: () => e && os.open('tasks', { text: `${e.title} ${on}` }) }, os.apps().some((a) => a.id === 'post') && { label: 'Send with Post', icon: 'mail', run: () => e && sendIt(e) }, { label: 'Export as .ics', icon: 'download', run: () => e && exportIcs([e, ...evs.filter((x) => x.series === id)], e.title) }]; };
  const vp = {
    items, today, now, onOpen: openItem, onNew: start, onMove: move, busy: () => !!cur.current || performance.now() - closedAt.current < 350,
    onDay: (d: string) => { if (d.startsWith('open:')) { win.setState({ day: d.slice(5) === today ? null : d.slice(5), view: 'day' }); } else goTo(d); },
    onMenu: (e: ME, i: Item) => { if (i.kind === 'draft') return; openMenu(e, i.kind === 'task' ? [{ label: 'Open in Tasks', icon: 'tasks', run: () => openItem(i) }] : [{ label: 'Open', icon: 'pencil', run: () => openItem(i) }, ...more(i.id, i.on), '-', { label: 'Delete', icon: 'trash', danger: true, keys: 'delete', run: () => drop(i.id, i.on) }]); },
    onEmptyMenu: (e: ME, p: NewAt) => openMenu(e, [{ label: 'New event', icon: 'plus', run: () => start(p) }, !p.allDay && { label: 'New all-day event', icon: 'calendar', run: () => start({ allDay: true, day: p.day ?? R.wallOf(p.start!, z).day }) }, '-', { label: 'Go to today', icon: 'today', run: () => goTo(today) }]),
  };
  const focused = () => { const k = (document.activeElement as HTMLElement | null)?.dataset?.key; return k ? base.find((i) => i.key === k) : undefined; };
  const del = () => { const i = focused(); if (i?.kind === 'event') drop(i.id, i.on); else return false; };
  const findBox = useRef<HTMLDivElement>(null);
  useKeys(win, { 'mod+z': undo, 'mod+shift+z': redo, 'mod+y': redo, n: () => start(view === 'day' || view === 'week' || view === 'month' ? { day: isNow && cursor === today ? undefined : cursor } : {}), t: () => goTo(today), d: () => setView('day'), w: () => setView('week'), m: () => setView('month'), y: () => setView('year'), a: () => setView('agenda'), arrowleft: () => go(-1), arrowright: () => go(1), delete: del, backspace: del, 'mod+f': () => { setFind(true); setTimeout(() => findBox.current?.querySelector('input')?.focus()); }, '/': () => { setFind(true); setTimeout(() => findBox.current?.querySelector('input')?.focus()); }, 'mod+p': () => print(), escape: () => { if (find || q) { setFind(false); setQ(''); } else return false; } });
  const print = () => printCalendar(view === 'week' && narrow ? 'agenda' : view === 'year' ? 'agenda' : view, title, view === 'agenda' || view === 'year' ? Array.from({ length: R.daysBetween(days[0], days[days.length - 1]) + 1 }, (_, i) => R.shiftDay(days[0], i)) : days, base, cursor.slice(0, 7));
  const pickImport = async () => { const from = await os.choose<string>({ title: 'Import events', body: 'From an .ics file, as other calendars export them.', options: [{ value: 'files', label: 'From Files', icon: 'files' }, { value: 'computer', label: 'From this computer', icon: 'upload' }] }); if (from === 'computer') fromComputer(setIncoming); else if (from) { const n = await os.pickFile({ endings: ['.ics'], title: 'Choose a calendar file' }); if (n) { const r = readIcs(await files.readText(n.id), n.name); if (r) setIncoming(r); } } };
  const options = [
    { label: 'Find free time', icon: 'hourglass', run: () => setFree(true) }, { label: 'Import events', icon: 'upload', run: pickImport }, { label: 'Export', icon: 'download', items: [{ label: 'All calendars', run: () => exportIcs(evs, 'Calendar') }, '-', ...cals.map((c) => ({ label: c.name, run: () => exportIcs(evs.filter((e) => (cals.some((x) => x.id === e.calendar) ? e.calendar : cals[0].id) === c.id), c.name) }))] }, { label: 'Print', icon: 'print', keys: 'mod+p', run: print }, '-',
    { label: 'Undo', icon: 'undo', keys: 'mod+z', run: undo }, { label: 'Do again', icon: 'redo', keys: 'mod+shift+z', run: redo }, '-', { label: 'Week starts on', items: [{ label: 'Monday', checked: weekStart === 1, run: () => setWeekStart(1) }, { label: 'Sunday', checked: weekStart === 0, run: () => setWeekStart(0) }] }, { label: 'Weekends in the week view', checked: weekends, run: () => setWeekends(!weekends) }, { label: 'Week numbers', checked: weekNumbers, run: () => setWeekNumbers(!weekNumbers) }, { label: zone2 ? `Second time zone: ${zoneName(zone2)}` : 'Second time zone', icon: 'globe', run: () => setZoneDlg(true) },
    { label: 'New events last', items: [15, 30, 45, 60, 90, 120].map((m) => ({ label: m < 60 ? `${m} min` : m === 60 ? '1 hour' : m === 90 ? '1½ hours' : '2 hours', checked: length === m, run: () => setLength(m) })) }, { label: 'Remind me of new events', items: [{ label: 'Not at all', checked: !remind.length, run: () => setRemind([]) }, ...REMIND.map(([m, l]) => ({ label: l, checked: remind.includes(m), run: () => setRemind([m]) })), { heading: 'All-day events' }, { label: 'Not at all', checked: !remindDay.length, run: () => setRemindDay([]) }, ...REMIND_DAY.map(([m, l]) => ({ label: l, checked: remindDay.includes(m), run: () => setRemindDay([m]) }))] },
  ] as any[];

  // ---- where the form points to
  const root = useRef<HTMLDivElement>(null); const [box, setBox] = useState<CSSProperties | null>(null);
  useLayoutEffect(() => { if (!draft || !open || !root.current) { setBox(null); return; } const r = root.current.getBoundingClientRect(); const el = root.current.querySelector('[data-draft]') ?? root.current.querySelector('.cal-newbtn') ?? root.current; const b = el.getBoundingClientRect(); const s = root.current.querySelector('.cal-scroll')?.getBoundingClientRect(); const top = s && el.closest('.cal-scroll') ? Math.min(Math.max(b.top, s.top), s.bottom - 20) : b.top; setBox({ left: b.left - r.left, top: top - r.top, width: b.width, height: Math.min(b.height, 120) }); }, [open, !!draft, draft?.id, view, narrow, ready]);

  if (error && !ready) return <ErrorState error={error} />; if (!ready) return <Loading label="Opening the calendar" />;
  const searching = q.trim().length > 0;
  return (
    <div ref={root} className="app-calendar cal-root" onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); }} onDrop={async (e) => { const f = [...e.dataTransfer.files].find((x) => /\.ics$/i.test(x.name) || x.type === 'text/calendar'); if (!f) return; e.preventDefault(); e.stopPropagation(); const r = readIcs(await f.text(), f.name); if (r) setIncoming(r); }}>
      <Split bar={false} collapseBelow={820} sideWidth={248} sideLabel="Calendars" side={<Side cals={cals} calendar={calendar} evs={evs} cursor={cursor} weekStart={weekStart} goTo={goTo} showTasks={showTasks} hasTasks={tasks.length > 0} setShowTasks={setShowTasks} onEdit={setCalDlg} onAdded={(d) => goTo(d)} setLastCal={setLastCal} />} main={
        <div className="cal-main">
          <Toolbar label="Calendar" className="cal-bar">
            <SplitButton label="Calendars and quick add" /><Button onClick={() => goTo(today)} disabled={isNow && cursor === today}>Today</Button><span className="cal-nav"><IconButton icon="chevron-left" label="Earlier" onClick={() => go(-1)} /><IconButton icon="chevron-right" label="Later" onClick={() => go(1)} /></span>
            <h1>{title}{view === 'week' && room > 1010 ? <small>Week {weekNo(days[Math.min(3, days.length - 1)])}</small> : null}</h1><Spacer />
            {find || searching ? <div ref={findBox} className="cal-find"><SearchField value={q} onChange={setQ} placeholder="Find an event" onBlur={() => { if (!q) setFind(false); }} /></div> : <IconButton icon="search" label="Find an event" keys="mod+f" onClick={() => { setFind(true); setTimeout(() => findBox.current?.querySelector('input')?.focus()); }} />}
            {small ? <Select label="View" hideLabel value={view} onChange={setView} options={VIEWS.map((v) => (v.value === 'week' && narrow ? { ...v, label: '3 days' } : v))} /> : <Segmented label="View" value={view} onChange={setView} options={VIEWS} />}
            <Menu align="end" trigger={<IconButton icon="more" label="More" />} items={options} />
            {room < 720 ? <IconButton icon="plus" label="New event" variant="primary" className="cal-newbtn" onClick={() => start({ day: cursor === today ? undefined : cursor })} /> : <Button variant="primary" icon="plus" className="cal-newbtn" onClick={() => start({ day: cursor === today ? undefined : cursor })}>New event</Button>}
          </Toolbar>
          <div className="cal-body">
            {searching ? <Results q={q} evs={evs} cals={cals} onPick={(i) => { goTo(i.day); setQ(''); setFind(false); setTimeout(() => openItem(i), 60); }} />
              : view === 'month' ? <MonthView {...vp} days={days} month={cursor.slice(0, 7)} selected={cursor} compact={narrow} weekNumbers={weekNumbers} />
              : view === 'year' ? <YearView {...vp} year={Number(cursor.slice(0, 4))} weekStart={weekStart} onMonth={(d) => { win.setState({ day: d, view: 'month' }); }} />
              : view === 'agenda' ? <AgendaView {...vp} from={cursor} until={days[1]} onMore={() => setAhead((a) => a + 90)} />
              : <WeekView key={view} {...vp} days={days} zone2={zone2} workDay={[toMinutes(hours[0]), toMinutes(hours[1])]} />}
          </div>
        </div>} />
      {draft && open && box ? <Popover open onOpenChange={(v) => { if (!v) finish('leave'); }} side={view === 'agenda' || view === 'year' || (narrow && view !== 'day') ? 'bottom' : 'right'} align="start" width={368} label={draft.id ? 'Event' : 'New event'} className="app-calendar cal-pop" trigger={<span className="cal-anchor" style={box} />}>
        <Editor d={draft} set={setDraft} cals={cals} weekStart={weekStart} onSave={() => finish('save')} onDelete={() => { if (draft.id) { setOpen(false); closedAt.current = performance.now(); drop(draft.id, draft.on!).then(() => { if (cur.current) setOpen(true); }); } else { const d = draft; setOpen(false); closedAt.current = performance.now(); setDraft(null); if (d.title || d.note || d.place) os.toast('Discarded', { action: { label: 'Undo', run: () => show(d) } }); } }} onMore={draft.id ? more(draft.id, draft.on!) as any : []} />
      </Popover> : null}
      {calDlg ? <CalDialog cal={calDlg} order={cals.length} count={evs.filter((e) => e.calendar === calDlg.id).length} onClose={() => setCalDlg(null)} /> : null}
      {incoming ? <ImportDialog inc={incoming} cals={cals} onClose={() => setIncoming(null)} onDone={goTo} /> : null}
      {free ? <FreeDialog evs={evs.filter((e) => !cals.find((c) => c.id === e.calendar)?.hidden)} onClose={() => setFree(false)} onPick={(a, b) => { setFree(false); goTo(R.wallOf(a, z).day); if (view !== 'day' && view !== 'week') setView('week'); start({ start: a, end: b }); }} /> : null}
      <Dialog open={zoneDlg} onClose={() => setZoneDlg(false)} title="Second time zone" width={340} actions={<>{zone2 ? <Button onClick={() => { setZone2(''); setZoneDlg(false); }}>Take it away</Button> : null}<Button onClick={() => setZoneDlg(false)}>Close</Button></>}><div className="app-calendar"><p className="cal-hint">Its hours stand next to yours in the day and week views.</p><ZoneList onPick={(x) => { setZone2(x === here() ? '' : x); setZoneDlg(false); if (view !== 'day') setView('week'); }} /></div></Dialog>
    </div>
  );
}
const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
function rangeName(a: string, b: string, narrow: boolean) { const m = narrow ? 'short' : 'long'; const same = a.slice(0, 7) === b.slice(0, 7); const year = a.slice(0, 4) === b.slice(0, 4); return `${nameDay(a, same ? { day: 'numeric' } : year || narrow ? { day: 'numeric', month: m } : { day: 'numeric', month: 'short', year: 'numeric' })} to ${nameDay(b, narrow ? { day: 'numeric', month: m } : { day: 'numeric', month: same || year ? m : 'short', year: 'numeric' })}`; }

function Side({ cals, calendar, evs, cursor, weekStart, goTo, showTasks, hasTasks, setShowTasks, onEdit, onAdded, setLastCal }: { cals: Rec<Cal>[]; calendar: string; evs: Ev[]; cursor: string; weekStart: 0 | 1; goTo: (d: string) => void; showTasks: boolean; hasTasks: boolean; setShowTasks: (v: boolean) => void; onEdit: (c: Partial<Rec<Cal>>) => void; onAdded: (day: string) => void; setLastCal: (id: string) => void }) {
  const [text, setText] = useState(''); const read = useMemo(() => (text.trim() ? readWords(text, cals, calendar) : null), [text, cals, calendar]); const close = useCloseSide();
  const add = async () => { const r = readWords(text, cals, calendar); if (!r) return; const was = text; setText(''); if ((await saveDraft({ ...r.draft, title: r.title || 'Untitled' }, 'change', `Added ${r.title || 'the event'}, ${r.when}`)) === 'saved') { onAdded(r.draft.day); close(); } else setText(was); };
  const marks = useMemo(() => { const m = new Set<string>(); const c = R.dayNum(`${cursor.slice(0, 7)}-01`); const shown = new Set(cals.filter((x) => !x.hidden).map((x) => x.id)); for (const o of R.expandAll(evs.filter((e) => shown.has(e.calendar) || !cals.some((x) => x.id === e.calendar)), (c - 40) * R.DAY, (c + 80) * R.DAY, here())) m.add(o.day); return m; }, [evs, cals, cursor.slice(0, 7)]);
  const menu = (e: ME, c: Rec<Cal>) => openMenu(e, [{ label: 'Edit', icon: 'pencil', run: () => onEdit(c) }, { label: 'Show only this one', icon: 'eye', run: () => change({ putCals: cals.map((x) => ({ ...strip(x), hidden: x.id !== c.id })) }) }, cals.some((x) => x.hidden) && { label: 'Show all', icon: 'eye', run: () => change({ putCals: cals.map((x) => ({ ...strip(x), hidden: false })) }) }, { label: 'New events go here', icon: 'pin', checked: c.id === calendar, run: () => setLastCal(c.id) }, '-', { label: 'Delete', icon: 'trash', danger: true, disabled: cals.length < 2, run: () => removeCal(c, cals, evs) }]);
  return (
    <div className="cal-side">
      <div className="cal-quick"><TextArea label="Add in words" rows={2} grow maxRows={5} placeholder="Lunch with Ana on Friday 12:30" value={text} onChange={(t) => setText(t.replace(/\n/g, ' '))} onEnter={add} />
        {read ? <div className="cal-read" aria-live="polite"><p><b>{read.title || 'Untitled'}</b><span>{read.when}</span>{read.repeat ? <span>{read.repeat}</span> : null}{read.cal ? <span>In {read.cal}</span> : null}</p><Button size="s" variant="primary" onClick={add}>Add</Button></div> : null}</div>
      <MonthGrid value={cursor} onChange={(d) => { goTo(d); close(); }} weekStart={weekStart} marked={(d) => marks.has(d)} />
      <section><header><h3>Calendars</h3><IconButton icon="plus" size="s" label="New calendar" onClick={() => onEdit({ colour: undefined })} /></header>
        <ul>{cals.map((c) => <li key={c.id} style={{ '--c': `var(--tone-${c.colour})`, '--on-c': `var(--on-tone-${c.colour})` } as CSSProperties} onContextMenu={(e) => { e.preventDefault(); menu(e, c); }}><Checkbox checked={!c.hidden} label={c.name} aria-label={`Show ${c.name}`} onChange={(v) => change({ putCals: [{ ...strip(c), hidden: !v }] })} /><IconButton icon="more" size="s" label={`More for ${c.name}`} onClick={(e) => menu(e, c)} /></li>)}
          {hasTasks ? <li style={{ '--c': 'var(--tone-rust)', '--on-c': 'var(--on-tone-rust)' } as CSSProperties}><Checkbox checked={showTasks} label="Tasks with a date" onChange={setShowTasks} /></li> : null}</ul></section>
    </div>
  );
}
const strip = (c: Rec<Cal>) => { const { createdAt, updatedAt, ...x } = c; return x; };

function Results({ q, evs, cals, onPick }: { q: string; evs: Ev[]; cals: Rec<Cal>[]; onPick: (i: Item) => void }) {
  const { next, before } = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean); const t = Date.now(); const z = here(); const next: Item[] = []; const before: Item[] = [];
    for (const e of evs) { const cal = cals.find((c) => c.id === e.calendar) ?? cals[0]; const text = fold(`${e.title} ${e.place ?? ''} ${e.note ?? ''} ${cal.name}`); if (!words.every((w) => text.includes(w))) continue; const a = R.nextAfter(e, t, z); const o = a ?? R.lastBefore(e, t, z); if (o) (a ? next : before).push(itemOf(e, o, cal)); }
    return { next: next.sort((a, b) => a.start - b.start), before: before.sort((a, b) => b.start - a.start) };
  }, [q, evs, cals]);
  if (!next.length && !before.length) return <EmptyState icon="search" title="No event found" body={`Nothing in your calendars has “${q.trim()}” in its title, place or note.`} />;
  const list = (l: Item[]) => <ul className="cal-list">{l.slice(0, 200).map((i) => <li key={i.key}><button type="button" className="cal-hit" style={{ '--c': `var(--tone-${i.tone})` } as CSSProperties} onClick={() => onPick(i)}><i className="cal-swatch" /><span><b>{i.title}</b><small>{sayWhen(i, i.allDay)}{i.place ? `, ${i.place}` : ''}</small>{i.repeats ? <small>{R.sayRule(i.event!.repeat, R.startDayOf(i.event!, here()))}</small> : null}</span></button></li>)}</ul>;
  return <div className="cal-results">{next.length ? <><h3>Coming up</h3>{list(next)}</> : null}{before.length ? <><h3>Past</h3>{list(before)}</> : null}</div>;
}
