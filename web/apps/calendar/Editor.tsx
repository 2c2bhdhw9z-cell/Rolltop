import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Button, DateField, Icon, IconButton, Menu, NumberField, Popover, SearchField, Select, TextArea, TextField, TiesPanel, TimeField, Toggle, cx } from '@rt/kit';
import type { MenuItems } from '@rt/kit';
import type { Rec } from '@rt/sdk';
import { R, REMIND, REMIND_DAY, TONES, changed, defaultRemind, here, sayLength, sayRemind, sayTime, spanOf, toMin, toTime } from './model';
import type { Cal, Draft, Rule } from './model';
import { zoneName } from './views';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const nthIn = (day: string) => Math.ceil(Number(day.slice(8)) / 7); const isLast = (day: string) => R.shiftDay(day, 7).slice(0, 7) !== day.slice(0, 7);
/** The usual rules for this day, in words. */
function usual(day: string): { value: string; rule: Rule | null; label: string }[] {
  const wd = R.weekdayOf(R.dayNum(day)); const d = Number(day.slice(8)); const list: [string, Rule | null][] = [['none', null], ['day', { every: 'day' }], ['weekday', { every: 'week', days: [1, 2, 3, 4, 5] }], ['week', { every: 'week', days: [wd] }], ['two', { every: 'week', step: 2, days: [wd] }], ['month', { every: 'month', dates: [d] }]];
  if (nthIn(day) < 5) list.push(['nth', { every: 'month', nth: [{ n: nthIn(day), day: wd }] }]); if (isLast(day)) list.push(['last', { every: 'month', nth: [{ n: -1, day: wd }] }]); list.push(['year', { every: 'year', dates: [d], months: [Number(day.slice(5, 7))] }]);
  return list.map(([value, rule]) => ({ value, rule, label: R.sayRule(rule, day) }));
}
const bare = (r: Rule | null) => { if (!r) return null; const { until, count, step, weekStart, ...x } = r; return { ...x, ...((step ?? 1) > 1 ? { step } : {}) }; };

export function Editor({ d, set, cals, weekStart, onSave, onDelete, onMore }: { d: Draft; set: (d: Draft) => void; cals: Rec<Cal>[]; weekStart: 0 | 1; onSave: () => void; onDelete: () => void; onMore: MenuItems }) {
  const [own, setOwn] = useState(false); const rules = useMemo(() => usual(d.day), [d.day]); const found = rules.find((x) => same(bare(x.rule), bare(d.repeat))); const pick = own ? 'own' : found?.value ?? 'as-is';
  const span = spanOf(d); const length = span.end - span.start; const cal = cals.find((c) => c.id === d.calendar) ?? cals[0]; const away = d.zone !== here();
  const setRule = (rule: Rule | null) => { const day = rule ? R.alignStart(rule, d.day) : d.day; set({ ...d, repeat: rule, newRule: true, day, endDay: R.shiftDay(day, Math.max(0, R.daysBetween(d.day, d.endDay))) }); };
  /** Moves the start and keeps the length. */
  const start = (day: string, time: string) => { const n = { ...d, day, time }; if (d.repeat && day !== d.day) n.repeat = R.moveRule(d.repeat, d.day, day); if (d.allDay) n.endDay = R.shiftDay(day, Math.max(0, R.daysBetween(d.day, d.endDay))); else { const m = R.dayNum(d.endDay) * 1440 + toMin(d.endTime) - R.dayNum(d.day) * 1440 - toMin(d.time) + R.dayNum(day) * 1440 + toMin(time); n.endDay = R.dayKeyOf(Math.floor(m / 1440)); n.endTime = toTime(((m % 1440) + 1440) % 1440); } set(n); };
  /** An end before the start means the next day, up to a day later. */
  const endTime = (time: string) => { const whole = R.daysBetween(d.day, d.endDay); const short = whole < 1 || length < 86400000; set({ ...d, endTime: time, endDay: short ? (toMin(time) < toMin(d.time) ? R.shiftDay(d.day, 1) : d.day) : d.endDay }); };
  const allDay = (v: boolean) => { const n = { ...d, allDay: v, remind: d.remind.length || same(d.remind, defaultRemind(!v)) ? defaultRemind(v) : [] }; if (!v && toMin(n.endTime) <= toMin(n.time) && n.endDay === n.day) n.endTime = toTime(Math.min(1439, toMin(n.time) + 60)); if (v && d.endTime === '00:00' && d.endDay > d.day) n.endDay = R.shiftDay(d.endDay, -1); set(n); };
  const offers = d.allDay ? REMIND_DAY : REMIND; const reminds = [...new Set([...offers.map((x) => x[0]), ...d.remind])];
  return (
    <div className="cal-form" onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); onSave(); } }}>
      <TextField label="Title" hideLabel placeholder="What is it?" value={d.title} onChange={(title) => set({ ...d, title })} onEnter={onSave} autoFocus className="cal-title" maxLength={500} />
      <div className="cal-times">
        <span>Starts</span><DateField label="Start day" hideLabel weekStart={weekStart} value={d.day} onChange={(v) => start(v, d.time)} />{d.allDay ? <i /> : <TimeField label="Start time" hideLabel value={d.time} every={15} onChange={(v) => start(d.day, v)} />}
        <span>Ends</span><DateField label="End day" hideLabel weekStart={weekStart} min={d.day} value={d.endDay} onChange={(endDay) => set({ ...d, endDay, ...(!d.allDay && endDay === d.day && toMin(d.endTime) < toMin(d.time) ? { endTime: toTime(Math.min(1439, toMin(d.time) + 60)) } : {}) })} />{d.allDay ? <i /> : <TimeField label="End time" hideLabel value={d.endTime} every={15} onChange={endTime} />}
      </div>
      <div className="cal-line"><Toggle checked={d.allDay} onChange={allDay} label="All day" />{!d.allDay ? <><small className="cal-length">{sayLength(length)}{d.endDay > d.day && length < 86400000 && d.endTime !== '00:00' ? ', into the next day' : ''}</small><ZonePick value={d.zone} onChange={(zone) => set({ ...d, zone })} /></> : null}</div>
      {away && !d.allDay ? <p className="cal-hint">Here that is {R.wallOf(span.start, here()).day === d.day ? '' : `${new Date(span.start).toLocaleDateString(undefined, { weekday: 'long' })}, `}{sayTime(span.start)} to {sayTime(span.end)}.</p> : null}
      <Select label="Repeats" value={pick} onChange={(v) => { if (v === 'own') { setOwn(true); if (!d.repeat) setRule({ every: 'week', days: [R.weekdayOf(R.dayNum(d.day))] }); } else if (v !== 'as-is') { setOwn(false); const r = rules.find((x) => x.value === v)!.rule; setRule(r && d.repeat ? { ...r, ...(d.repeat.until ? { until: d.repeat.until } : {}), ...(d.repeat.count ? { count: d.repeat.count } : {}) } : r); } }}
        options={[...rules.map((x) => ({ value: x.value, label: x.label })), ...(!found && !own ? [{ value: 'as-is', label: R.sayRule(d.repeat, d.day) }] : []), { value: 'own', label: 'Another rule' }]} />
      {d.repeat ? <RuleForm rule={d.repeat} day={d.day} full={own || !found} set={setRule} weekStart={weekStart} /> : null}
      <div className="cal-pair">
        <Select label="Calendar" value={cal.id} onChange={(calendar) => set({ ...d, calendar })} options={cals.map((c) => ({ value: c.id, label: c.name }))} />
        <Menu align="end" trigger={<Button className="cal-colour" tooltip="Colour of this event" aria-label="Colour of this event" iconAfter="chevron-down"><i className="cal-swatch" style={{ '--c': `var(--tone-${d.colour ?? cal.colour})` } as CSSProperties} /></Button>} items={[{ label: 'As the calendar', checked: !d.colour, run: () => set({ ...d, colour: undefined }) }, '-', ...TONES.map((t) => ({ label: t.label, checked: d.colour === t.value, lead: <i className="cal-swatch" style={{ '--c': `var(--tone-${t.value})` } as CSSProperties} />, run: () => set({ ...d, colour: t.value }) }))]} />
      </div>
      <div className="cal-remind"><span>Remind me</span><Menu trigger={<Button iconAfter="chevron-down">{d.remind.length ? [...d.remind].sort((a, b) => a - b).map((m) => sayRemind(m, d.allDay)).join(', ') : 'Not at all'}</Button>} items={[{ label: 'Not at all', checked: !d.remind.length, run: () => set({ ...d, remind: [] }) }, '-', ...reminds.map((m) => ({ label: sayRemind(m, d.allDay), checked: d.remind.includes(m), run: () => set({ ...d, remind: d.remind.includes(m) ? d.remind.filter((x) => x !== m) : [...d.remind, m] }) }))]} /></div>
      <TextField label="Place" hideLabel placeholder="Place" icon="map-pin" value={d.place} onChange={(place) => set({ ...d, place })} onEnter={onSave} />
      <TextArea label="Note" hideLabel placeholder="Note" grow rows={2} maxRows={8} value={d.note} onChange={(note) => set({ ...d, note })} />
      {d.link || /https?:\/\/\S+/.test(`${d.note} ${d.place}`) ? <a className="cal-link" href={d.link || /https?:\/\/[^\s<>"]+/.exec(`${d.note} ${d.place}`)![0]} target="_blank" rel="noreferrer noopener"><Icon name="external" size={16} />Open the link</a> : null}
      {d.id ? <TiesPanel subject={{ type: 'event', id: d.id, title: d.title || 'Event', app: 'calendar', args: { id: d.id, day: d.on } }} /> : null}
      <footer>{d.id ? <><IconButton icon="trash" label="Delete" onClick={onDelete} /><Menu trigger={<IconButton icon="more" label="More" />} items={onMore} /></> : <Button variant="quiet" onClick={onDelete}>Discard</Button>}<span /><Button variant="primary" onClick={onSave}>{d.id ? (changed(d) ? 'Save' : 'Done') : 'Add event'}</Button></footer>
    </div>
  );
}

function RuleForm({ rule: r, day, full, set, weekStart }: { rule: Rule; day: string; full: boolean; set: (r: Rule) => void; weekStart: 0 | 1 }) {
  const wd = R.weekdayOf(R.dayNum(day)); const d = Number(day.slice(8)); const unit = (every: Rule['every']): Rule => ({ every, ...(r.step ? { step: r.step } : {}), ...(r.until ? { until: r.until } : {}), ...(r.count ? { count: r.count } : {}), ...(every === 'week' ? { days: [wd] } : every === 'month' ? { dates: [d] } : every === 'year' ? { dates: [d], months: [Number(day.slice(5, 7))] } : {}) });
  const days = r.days?.length ? r.days : [wd]; const mode = r.pos?.length ? 'work' : r.nth?.length ? (r.nth[0].n < 0 ? 'last' : 'nth') : r.dates?.[0] === -1 ? 'end' : 'date'; const ends = r.count ? 'count' : r.until ? 'until' : 'never';
  const month = (m: string): Rule => { const { dates, nth, pos, days: _, ...x } = r; return m === 'date' ? { ...x, dates: [d] } : m === 'end' ? { ...x, dates: [-1] } : m === 'work' ? { ...x, days: [1, 2, 3, 4, 5], pos: [-1] } : { ...x, nth: [{ n: m === 'last' ? -1 : Math.min(4, nthIn(day)), day: wd }] }; };
  return (
    <div className="cal-rule">
      {full ? <>
        <div className="cal-every"><span>Every</span><NumberField label="How many" hideLabel min={1} max={99} value={r.step ?? 1} onChange={(n) => { const { step, ...x } = r; set(n > 1 ? { ...x, step: n } : x); }} /><Select label="Unit" hideLabel value={r.every} onChange={(v) => set(unit(v))} options={(['day', 'week', 'month', 'year'] as const).map((u) => ({ value: u, label: (r.step ?? 1) > 1 ? `${u}s` : u }))} /></div>
        {r.every === 'week' ? <div className="cal-wdays" role="group" aria-label="On these days">{Array.from({ length: 7 }, (_, i) => (i + weekStart) % 7).map((x) => <button type="button" key={x} aria-pressed={days.includes(x)} aria-label={R.WEEKDAYS[x]} onClick={() => { const n = days.includes(x) ? days.filter((y) => y !== x) : [...days, x]; if (n.length) set({ ...r, days: n.sort() }); }}>{R.WEEKDAYS[x].slice(0, 2)}</button>)}</div> : null}
        {r.every === 'month' ? <Select label="On" value={mode} onChange={(m) => set(month(m))} options={[{ value: 'date', label: `the ${R.ordinal(mode === 'date' && r.dates?.length === 1 ? r.dates[0] : d)}${d > 28 ? ', or the last day' : ''}` }, ...(mode === 'nth' || nthIn(day) < 5 ? [{ value: 'nth', label: `the ${['first', 'second', 'third', 'fourth'][Math.min(4, mode === 'nth' ? r.nth![0].n : nthIn(day)) - 1]} ${R.WEEKDAYS[mode === 'nth' ? r.nth![0].day : wd]}` }] : []), { value: 'last', label: `the last ${R.WEEKDAYS[mode === 'last' ? r.nth![0].day : wd]}` }, { value: 'end', label: 'the last day' }, { value: 'work', label: 'the last weekday, Monday to Friday' }]} /> : null}
      </> : null}
      <div className="cal-ends"><Select label="Ends" value={ends} onChange={(v) => { const { until, count, ...x } = r; set(v === 'never' ? x : v === 'count' ? { ...x, count: 10 } : { ...x, until: `${Number(day.slice(0, 4)) + (r.every === 'year' ? 10 : 0) + (day.slice(5) > '09-30' ? 1 : 0)}-12-31` }); }} options={[{ value: 'never', label: 'Never' }, { value: 'until', label: 'On a day' }, { value: 'count', label: 'After a number of times' }]} />
        {ends === 'until' ? <DateField label="Last day" min={day} weekStart={weekStart} value={r.until!} onChange={(until) => set({ ...r, until })} /> : ends === 'count' ? <NumberField label="Times" min={1} max={999} value={r.count!} onChange={(count) => set({ ...r, count })} /> : null}</div>
      {full || ends !== 'never' ? <p className="cal-hint">{R.sayRule(r, day)}</p> : null}
    </div>
  );
}

let zones: string[] | null = null;
export const allZones = () => (zones ??= (() => { try { return ['UTC', ...Intl.supportedValuesOf('timeZone')]; } catch { return ['UTC', here(), 'Europe/London', 'America/New_York', 'America/Los_Angeles', 'Asia/Tokyo']; } })());
export function ZoneList({ onPick }: { onPick: (z: string) => void }) {
  const [q, setQ] = useState(''); const now = Date.now(); const clean = (s: string) => s.toLowerCase().replace(/[_/]/g, ' ');
  const list = useMemo(() => { const w = clean(q).trim(); const l = allZones().filter((z) => clean(z).includes(w)); return w ? l.sort((a, b) => Number(clean(zoneName(b)).startsWith(w)) - Number(clean(zoneName(a)).startsWith(w))).slice(0, 40) : [...new Set([here(), 'UTC', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Kolkata', 'Asia/Tokyo', 'Australia/Sydney'])]; }, [q]);
  return <div className="cal-zones"><SearchField value={q} onChange={setQ} placeholder="City or region" onEnter={() => list[0] && onPick(list[0])} autoFocus /><ul>{list.map((z) => <li key={z}><button type="button" onClick={() => onPick(z)}><span>{zoneName(z)}</span><small>{z.includes('/') ? z.split('/')[0] : ''} {new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: z }).format(now)}</small></button></li>)}{list.length ? null : <li className="cal-none">No such place. Try the nearest big city.</li>}</ul></div>;
}
function ZonePick({ value, onChange }: { value: string; onChange: (z: string) => void }) {
  return <Popover align="end" width={270} label="Time zone" className="app-calendar" trigger={<button type="button" className={cx('cal-zone', value !== here() && 'is-away')} aria-label={`Time zone: ${zoneName(value)}`}><Icon name="globe" size={14} />{zoneName(value)} time</button>}>{(close) => <ZoneList onPick={(z) => { onChange(z); close(); }} />}</Popover>;
}
