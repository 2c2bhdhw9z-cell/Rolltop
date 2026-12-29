// Files in and out, printing, and looking for free time.
import { useMemo, useState } from 'react';
import type { CSSProperties } from 'react';
import { Button, Checkbox, Dialog, Select, TextField, TimeField, cx } from '@rt/kit';
import { files, newId, os, plural, setSetting, store, useSetting } from '@rt/sdk';
import type { Rec, Tone } from '@rt/sdk';
import { parseIcs, writeIcs } from './ics';
import type { Parsed } from './ics';
import { R, TONES, change, here, sayDay, sayLength, sayTime, sayWhen, toMin, todayKey } from './model';
import type { Cal, CalEvent, Ev, Item } from './model';
import { nameDay } from './views';

export function CalDialog({ cal, count, onClose, order }: { cal: Partial<Rec<Cal>>; count: number; onClose: () => void; order: number }) {
  const [name, setName] = useState(cal.name ?? ''); const [colour, setColour] = useState<Tone>(cal.colour ?? 'moss');
  const save = async () => { if (!name.trim()) return; const { createdAt, updatedAt, ...old } = cal; if (await change({ putCals: [{ order, ...old, id: cal.id ?? newId(), name: name.trim(), colour }] })) onClose(); };
  return <Dialog open onClose={onClose} title={cal.id ? 'Edit calendar' : 'New calendar'} width={380} onSubmit={save} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!name.trim()} onClick={save}>{cal.id ? 'Save' : 'Add calendar'}</Button></>}>
    <div className="app-calendar cal-caldlg"><TextField label="Name" placeholder="Work, Family, Football" value={name} onChange={setName} autoFocus maxLength={80} /><div role="radiogroup" aria-label="Colour">{TONES.map((t) => <button type="button" key={t.value} role="radio" aria-checked={colour === t.value} aria-label={t.label} title={t.label} style={{ '--c': `var(--tone-${t.value})` } as CSSProperties} onClick={() => setColour(t.value)} />)}</div>{cal.id ? <p className="cal-hint">{plural(count, 'event')} in this calendar.</p> : null}</div>
  </Dialog>;
}
export async function removeCal(cal: Rec<Cal>, cals: Rec<Cal>[], evs: Ev[]) {
  const others = cals.filter((c) => c.id !== cal.id); const mine = evs.filter((e) => e.calendar === cal.id || (cals[0].id === cal.id && !cals.some((c) => c.id === e.calendar)));
  if (!mine.length) { await change({ removeCals: [cal.id] }, `Deleted ${cal.name}`); return; }
  const to = await os.choose<string>({ title: `Delete ${cal.name}?`, body: `It has ${plural(mine.length, 'event')}.`, options: [...others.map((c) => ({ value: c.id, label: `Move them to ${c.name}` })), { value: '', label: 'Delete the events too', danger: true }] }); if (to === null) return;
  await change({ removeCals: [cal.id], ...(to ? { put: mine.map((e) => ({ ...e, calendar: to })) } : { remove: mine.map((e) => e.id) }) }, `Deleted ${cal.name}`);
}

// ---- .ics
export interface Incoming { parsed: Parsed; from: string }
export function readIcs(text: string, from: string): Incoming | null { try { const parsed = parseIcs(text, newId); if (!parsed.events.length) { os.toast('There are no events in this file.'); return null; } return { parsed, from }; } catch (e: any) { os.toast(e?.message || 'This file could not be read.', { tone: 'bad' }); return null; } }
export function ImportDialog({ inc, cals, onClose, onDone }: { inc: Incoming; cals: Rec<Cal>[]; onClose: () => void; onDone: (day: string) => void }) {
  const { parsed, from } = inc; const name = parsed.name || from.replace(/\.ics$/i, '') || 'Imported'; const same = cals.find((c) => c.name.toLowerCase() === name.toLowerCase()); const [to, setTo] = useState(same?.id ?? 'new'); const [busy, setBusy] = useState(false);
  const list = useMemo(() => parsed.events.filter((e) => !e.series).sort((a, b) => a.start - b.start), [parsed]); const t = Date.now(); const next = list.map((e) => ({ e, o: R.nextAfter(e, t, here()) })).filter((x) => x.o).sort((a, b) => a.o!.start - b.o!.start)[0]?.o ?? null;
  const add = async () => {
    setBusy(true); const calendar = to === 'new' ? newId() : to; const have = await store<CalEvent>('calendar.events').all(); const uids = new Map(have.filter((e) => e.uid && !e.series).map((e) => [e.uid!, e])); const ids = new Map<string, string>(); const remove: string[] = [];
    // The same file twice brings an event up to date and does not double it.
    for (const e of parsed.events) { const old = e.uid ? uids.get(e.uid) : undefined; if (old) { ids.set(e.id, old.id); remove.push(...have.filter((x) => x.series === old.id).map((x) => x.id)); } }
    const put = parsed.events.map((e) => { const id = ids.get(e.id) ?? e.id; const old = have.find((x) => x.id === id); return { ...e, id, calendar: old && to === 'new' && cals.some((c) => c.id === old.calendar) ? old.calendar : calendar, ...(e.series ? { series: ids.get(e.series) ?? e.series } : {}) } as CalEvent & { id: string }; });
    const fresh = to === 'new' && put.some((e) => e.calendar === calendar); const used = new Set(cals.map((c) => c.colour)); const colour = (TONES.find((x) => !used.has(x.value)) ?? TONES[1]).value;
    const ok = await change({ put, remove, ...(fresh ? { putCals: [{ id: calendar, name, colour, order: cals.length }] } : {}) }, `${plural(put.length - ids.size, 'event')} added${ids.size ? `, ${ids.size} brought up to date` : ''}`); setBusy(false); if (ok) { onClose(); onDone(next?.day ?? list[list.length - 1]?.day ?? todayKey()); }
  };
  return <Dialog open onClose={onClose} title={`Add events from ${from}`} width={460} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" busy={busy} onClick={add}>Add {plural(parsed.events.length, 'event')}</Button></>}>
    <div className="app-calendar cal-import"><Select label="Put them in" value={to} onChange={setTo} options={[{ value: 'new', label: `A new calendar, ${name}` }, ...cals.map((c) => ({ value: c.id, label: c.name }))]} />
      <ul>{list.slice(0, 6).map((e) => <li key={e.id}><b>{e.title}</b><small>{sayWhen(e, e.allDay)}{e.repeat ? `. ${R.sayRule(e.repeat, e.day)}` : ''}</small></li>)}</ul>{list.length > 6 ? <p className="cal-hint">And {list.length - 6} more.</p> : null}
      {parsed.simplified.length ? <p className="cal-hint">{plural(parsed.simplified.length, 'event')} with a rule that this calendar cannot follow: only the first day is added ({parsed.simplified.slice(0, 3).join(', ')}).</p> : null}{parsed.skipped ? <p className="cal-hint">{plural(parsed.skipped, 'cancelled or empty entry', 'cancelled or empty entries')} left out.</p> : null}</div>
  </Dialog>;
}
export function fromComputer(done: (i: Incoming) => void) { const i = document.createElement('input'); i.type = 'file'; i.accept = '.ics,text/calendar'; i.onchange = async () => { const f = i.files?.[0]; if (!f) return; const r = readIcs(await f.text(), f.name); if (r) done(r); }; i.click(); }
const safe = (s: string) => s.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Calendar';
export async function exportIcs(evs: Ev[], name: string) {
  if (!evs.length) { os.toast('There is nothing to export yet.'); return; } const text = writeIcs(evs, name); const file = `${safe(name)}.ics`;
  const to = await os.choose<string>({ title: `Export ${name}`, body: `${plural(evs.length, 'event')} as an .ics file, which other calendars can read.`, options: [{ value: 'files', label: 'Save to Files', icon: 'files' }, { value: 'computer', label: 'Download to this computer', icon: 'download' }] }); if (!to) return;
  if (to === 'computer') { const u = URL.createObjectURL(new Blob([text], { type: 'text/calendar' })); const a = document.createElement('a'); a.href = u; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); return; }
  try { const folder = await files.ensure('/Documents'); const at = await os.pickSave({ name: file, ending: '.ics', folder: folder.path }); if (!at) return; const n = await files.create(at.parentId, at.name, text, { onConflict: 'rename' }); os.toast(`Saved ${n.name}`, { action: { label: 'Show in Files', run: () => os.open('files', { folderId: n.parentId, selectId: n.id }) } }); } catch (e) { os.fail(e); }
}

// ---- printing
const h = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
export function printCalendar(view: string, title: string, days: string[], items: Item[], month: string) {
  const on = (d: string) => items.filter((i) => i.kind !== 'draft' && i.day <= d && (i.allDay || i.end - i.start >= R.DAY ? i.endDay >= d : i.day === d)); const line = (i: Item) => `<li>${i.allDay ? '' : `<time>${h(sayTime(i.start))}</time> `}${i.kind === 'task' ? (i.done ? '☑ ' : '☐ ') : ''}${h(i.title)}${i.place ? ` <small>${h(i.place)}</small>` : ''}</li>`;
  let body: string; const wide = view === 'month' || view === 'week';
  if (view === 'month') body = `<table class="m"><thead><tr>${days.slice(0, 7).map((d) => `<th>${h(nameDay(d, { weekday: 'long' }))}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: days.length / 7 }, (_, w) => `<tr>${days.slice(w * 7, w * 7 + 7).map((d) => `<td class="${d.slice(0, 7) === month ? '' : 'o'}"><b>${Number(d.slice(8))}</b><ul>${on(d).map(line).join('')}</ul></td>`).join('')}</tr>`).join('')}</tbody></table>`;
  else if (view === 'week') body = `<table class="w"><thead><tr>${days.map((d) => `<th>${h(sayDay(d))}</th>`).join('')}</tr></thead><tbody><tr>${days.map((d) => `<td><ul>${on(d).map((i) => line(i).replace(/<time>.*?<\/time>/, `<time>${h(sayTime(i.start))} to ${h(sayTime(i.end))}</time><br>`)).join('')}</ul></td>`).join('')}</tr></tbody></table>`;
  else body = days.map((d) => ({ d, l: on(d) })).filter((x) => x.l.length || days.length === 1).map((x) => `<section><h2>${h(nameDay(x.d, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h2><ul>${x.l.map((i) => `<li><time>${i.allDay ? 'All day' : `${h(sayTime(i.start))} to ${h(sayTime(i.end))}`}</time> <span>${h(i.title)}${i.place ? `<small>${h(i.place)}</small>` : ''}${i.event?.note ? `<small>${h(i.event.note)}</small>` : ''}</span></li>`).join('') || '<li>Nothing planned</li>'}</ul></section>`).join('') || '<p>Nothing planned.</p>';
  const css = `@page{size:A4 ${wide ? 'landscape' : 'portrait'};margin:12mm}*{box-sizing:border-box}body{font:10pt/1.35 "Atkinson Hyperlegible Next Variable","Atkinson Hyperlegible Next",sans-serif;color:#1A2338;margin:0}h1{font:600 20pt "Zilla Slab",serif;margin:0 0 5mm}h2{font:600 12pt "Zilla Slab",serif;margin:5mm 0 1mm}table{width:100%;border-collapse:collapse;table-layout:fixed}th{text-align:left;font-size:9pt;padding:1mm}td{border:.3mm solid #9AA5A2;vertical-align:top;padding:1.2mm;overflow-wrap:anywhere}.m td{height:${Math.floor(160 / (days.length / 7))}mm;font-size:8pt}.m td b{font-size:10pt}.o{color:#7b8492}.w td{height:150mm;font-size:9pt}ul{list-style:none;margin:0;padding:0}.w li{margin-bottom:2mm}time{font-variant-numeric:tabular-nums;font-weight:600}small{color:#525C70}section{break-inside:avoid}section li{display:flex;gap:4mm;padding:1mm 0;border-top:.2mm solid #D3D9D6}section time{flex:0 0 32mm}section small{display:block;white-space:pre-line}`;
  document.querySelector('iframe[data-cal-print]')?.remove(); const f = document.createElement('iframe'); f.dataset.calPrint = ''; f.title = 'Print'; f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden'; const fonts = [...document.querySelectorAll('link[rel=stylesheet]')].map((l) => `<link rel="stylesheet" href="${h((l as HTMLLinkElement).href)}">`).join('');
  f.srcdoc = `<!doctype html><meta charset="utf-8"><title>${h(title)}</title>${fonts}<style>html,body{background:#fff!important;height:auto!important;overflow:visible!important}${css}</style><h1>${h(title)}</h1>${body}`; f.onload = () => { const w = f.contentWindow!; const go = () => { w.focus(); w.print(); }; (f.contentDocument as any)?.fonts?.ready ? (f.contentDocument as any).fonts.ready.then(go) : go(); setTimeout(() => f.remove(), 120000); }; document.body.append(f);
}

// ---- free time
export function FreeDialog({ evs, onClose, onPick }: { evs: Ev[]; onClose: () => void; onPick: (start: number, end: number) => void }) {
  const [len, setLen] = useState(60); const [weeks, setWeeks] = useState(1); const [weekdays, setWeekdays] = useState(true); const [work] = useSetting<[string, string]>('calendar.hours', ['08:00', '18:00']); const setWork = (v: [string, string]) => setSetting('calendar.hours', v);
  const days = useMemo(() => {
    const z = here(); const t = todayKey(); const now = Math.ceil(Date.now() / 900000) * 900000; const out: { day: string; slots: [number, number][] }[] = [];
    for (let i = 0; i < weeks * 7; i++) {
      const day = R.shiftDay(t, i); if (weekdays && [0, 6].includes(R.weekdayOf(R.dayNum(day)))) continue; const a = Math.max(now, R.momentOf(R.dayNum(day), toMin(work[0]), z)); const b = R.momentOf(R.dayNum(day), toMin(work[1]), z); if (b - a < len * 60000) continue;
      const taken = R.expandAll(evs, a, b, z).filter((o) => !o.allDay).sort((x, y) => x.start - y.start); const slots: [number, number][] = []; let at = a; for (const o of taken) { if (o.start - at >= len * 60000) slots.push([at, o.start]); at = Math.max(at, o.end); } if (b - at >= len * 60000) slots.push([at, b]); if (slots.length) out.push({ day, slots });
    }
    return out;
  }, [evs, len, weeks, weekdays, work]);
  const text = days.map((d) => `${sayDay(d.day)}: ${d.slots.map(([a, b]) => `${sayTime(a)} to ${sayTime(b)}`).join(', ')}`).join('\n');
  return <Dialog open onClose={onClose} title="Find free time" width={520} actions={<><Button icon="copy" disabled={!days.length} onClick={async () => { await os.copy(`${text}\n`, 'Free times'); os.toast('Copied, ready to paste into a letter'); }}>Copy as text</Button><Button variant="primary" onClick={onClose}>Done</Button></>}>
    <div className="app-calendar cal-free"><div className="cal-freeset"><Select label="At least" value={len} onChange={setLen} options={[15, 30, 45, 60, 90, 120, 180, 240].map((m) => ({ value: m, label: sayLength(m * 60000) }))} /><Select label="In the next" value={weeks} onChange={setWeeks} options={[1, 2, 3, 4].map((w) => ({ value: w, label: plural(w, 'week') }))} /><TimeField label="Between" value={work[0]} onChange={(v) => { if (toMin(v) < toMin(work[1])) setWork([v, work[1]]); }} /><TimeField label="and" value={work[1]} onChange={(v) => { if (toMin(v) > toMin(work[0])) setWork([work[0], v]); }} /></div><Checkbox checked={weekdays} onChange={setWeekdays} label="Monday to Friday only" />
      {days.length ? <ul>{days.map((d) => <li key={d.day}><b>{sayDay(d.day)}</b><span>{d.slots.map(([a, b]) => <button type="button" key={a} className={cx('cal-slot')} title="Plan something here" onClick={() => onPick(a, Math.min(b, a + len * 60000))}>{sayTime(a)} to {sayTime(b)}</button>)}</span></li>)}</ul> : <p className="cal-none">No gap of {sayLength(len * 60000)} in these hours. Try a shorter time or more weeks.</p>}</div>
  </Dialog>;
}
