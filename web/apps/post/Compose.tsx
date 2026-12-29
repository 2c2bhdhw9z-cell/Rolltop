import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react';
import { Button, cx, DateField, Dialog, Icon, IconButton, Menu, Progress, Spacer, TimeField, type MenuItems } from '@rt/kit';
import { addDays, api, dayKey, files, formatSize, fromDayKey, getSetting, newId, nextSlot, onFlush, os, store, timeKey, useCollection, useMe, useUsers, type FileNode } from '@rt/sdk';
import { quote } from './letter';
import { enclosureIcon, findPeople, leaves, under, type Enclosure, type Init, type Letter, type Template } from './model';
import { Pen, type PenHandle } from './Pen';
import { To, type ToHandle } from './To';

export interface ComposeHandle { focus(): void; quote(text: string): void }
interface Props { draft: Letter | null; init: Init; focus: 'to' | 'body' | null; inThread: boolean; handle?: Ref<ComposeHandle>; onDraft: (id: string) => void; onSent: (l: Letter) => void; onGone: (undo?: Letter) => void }
const DRAG = 'application/x-rolltop-files';
type Coming = { key: string; name: string; part: number };

export function Compose({ draft, init, focus, inThread, handle, onDraft, onSent, onGone }: Props) {
  const me = useMe(); const users = useUsers(); const { items: templates } = useCollection<Template>('post.templates');
  const startBody = useMemo(() => { if (draft) return draft.body; const sign = String(getSetting('post.signature', '') || '').trim(); return [init.body ?? '', sign && `${init.body ? '' : '\u00a0\n\n'}${sign}`].filter(Boolean).join('\n\n'); }, []);
  const [to, setTo] = useState(draft?.to.map((p) => p.id) ?? init.to ?? []); const [cc, setCc] = useState(draft?.cc.map((p) => p.id) ?? init.cc ?? []); const [bcc, setBcc] = useState(draft?.bcc?.map((p) => p.id) ?? init.bcc ?? []); const [more, setMore] = useState(cc.length + bcc.length > 0);
  const [subject, setSubject] = useState(draft?.subject ?? init.subject ?? ''); const [enc, setEnc] = useState<Enclosure[]>(draft?.files ?? []); const [coming, setComing] = useState<Coming[]>([]); const [state, setState] = useState<'new' | 'saved' | 'unsaved' | 'saving' | 'error'>(draft ? 'saved' : 'new'); const [sending, setSending] = useState(false); const [over, setOver] = useState(false); const [later, setLater] = useState(false); const [nobody, setNobody] = useState(false);
  const pen = useRef<PenHandle>(null); const toRef = useRef<ToHandle>(null); const ccRef = useRef<ToHandle>(null); const bccRef = useRef<ToHandle>(null); const subjectRef = useRef<HTMLInputElement>(null); const pick = useRef<HTMLInputElement>(null);
  const id = useRef(draft?.id ?? null); const mine = useRef(!draft); const text = useRef<() => string>(() => startBody); const dirty = useRef(false); const done = useRef(false); const timer = useRef<any>(0); const now = useRef({ to, cc, bcc, subject, enc }); now.current = { to, cc, bcc, subject, enc }; const cbs = useRef({ onDraft }); cbs.current = { onDraft };

  // ---- the draft on the server. One step after the other, so that an older text never lands on a newer one.
  const save = useCallback((extra?: Record<string, any>, last = false): Promise<any> => {
    clearTimeout(timer.current); if (!dirty.current && !extra) return under.way;
    const step = async () => {
      if (done.current || (!dirty.current && !extra)) return; dirty.current = false; const { to, cc, bcc, subject } = now.current; const b = { to, cc, bcc, subject, body: text.current(), ...extra }; setState('saving'); const o = { keepalive: b.body.length < 40000 };
      try { const r = id.current ? await api.patch(`post/drafts/${id.current}`, b, o) : await api.post('post/drafts', { ...b, replyTo: init.replyTo }, o); const fresh = !id.current; id.current = r.letter.id; setEnc(r.letter.files); setState(dirty.current ? 'unsaved' : 'saved'); if (fresh && !last) cbs.current.onDraft(r.letter.id); }
      catch (e) { dirty.current = true; setState('error'); if (!last) timer.current = setTimeout(() => save().catch(() => {}), 6000); throw e; }
    };
    const p = under.way.catch(() => {}).then(step); under.way = p.catch(() => {}); return p;
  }, []);
  const touch = useCallback(() => { dirty.current = true; setState('unsaved'); clearTimeout(timer.current); timer.current = setTimeout(() => { save().catch(() => {}); }, 700); }, [save]);
  useEffect(() => {
    if (init.attach?.length || init.fromLetters?.length) save({ ...(init.attach?.length ? { attachments: init.attach } : {}), ...(init.fromLetters?.length ? { fromLetters: init.fromLetters } : {}) }).catch((e) => os.fail(e, 'The files were not enclosed.')); else if (!draft && init.body) { dirty.current = true; save().catch(() => {}); }
    if (focus === 'to') toRef.current?.focus(); else if (focus === 'body') pen.current?.focus('start');
    const off = onFlush(() => save(undefined, true).catch(() => {}));
    return () => {
      off(); clearTimeout(timer.current); if (done.current) return; const n = now.current; const empty = !n.to.length && !n.cc.length && !n.bcc.length && !n.subject.trim() && !n.enc.length && (!text.current() || text.current() === startBody) && !init.body;
      if (mine.current && (empty || (init.replyTo && text.current() === startBody && !n.enc.length))) { under.way = under.way.catch(() => {}).then(() => id.current && api.del(`post/drafts/${id.current}`)).catch(() => {}); return; } // nothing was written: nothing is kept
      save(undefined, true).catch((e) => os.fail(e, 'The last words of the draft were not saved.'));
    };
  }, []);
  useImperativeHandle(handle, () => ({ focus: () => pen.current?.focus(), quote: (t) => { pen.current?.insert(`${quote(t)}\n\n\u00a0`); } }), []);
  const set = <T,>(f: (v: T) => void) => (v: T) => { f(v); setNobody(false); touch(); };

  // ---- enclosures
  const enclose = async (nodes: { id: string; kind: string }[]) => { const f = nodes.filter((n) => n.kind === 'file'); if (f.length < nodes.length) os.toast('Folders cannot be enclosed. Pack them into a zip file first.'); if (f.length) try { await save({ attachments: f.map((n) => n.id) }); } catch (e) { os.fail(e, 'The file was not enclosed.'); } };
  const upload = async (list: File[]) => {
    if (!list.length) return; let folder: FileNode; try { folder = await files.ensure('/Letters'); } catch (e) { os.fail(e); return; }
    for (const f of list) { const key = newId(); setComing((c) => [...c, { key, name: f.name || 'Picture', part: 0 }]); try { const n = await files.upload(folder.id, f, { name: f.name || `Picture ${dayKey()}.png`, onProgress: (part) => setComing((c) => c.map((x) => (x.key === key ? { ...x, part } : x))) }); await enclose([n]); } catch (e) { os.fail(e, `${f.name} was not uploaded.`); } setComing((c) => c.filter((x) => x.key !== key)); }
  };
  const fromCabinet = async () => { const n = await os.pickFile({ title: 'Enclose a file', action: 'Enclose' }); if (n) enclose([n]); };
  const drop = (e: React.DragEvent) => { setOver(false); const t = e.dataTransfer.types; if (t.includes(DRAG)) { e.preventDefault(); try { enclose(JSON.parse(e.dataTransfer.getData(DRAG))); } catch {} } else if (t.includes('Files')) { e.preventDefault(); e.stopPropagation(); upload([...e.dataTransfer.files]); } };
  const dragOver = (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG) || e.dataTransfer.types.includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setOver(true); } };

  // ---- away with it
  const send = async (sendAt?: number) => {
    if (sending || coming.length) return; const okay = [toRef, ccRef, bccRef].map((r) => r.current?.settle() ?? true); if (okay.includes(false)) return; await new Promise((r) => setTimeout(r, 0));
    const n = now.current; if (!n.to.length && !n.cc.length && !n.bcc.length) { setNobody(true); toRef.current?.focus(); return; } const body = text.current();
    const own = body.split('\n').filter((l) => !l.startsWith('>')).join('\n'); if (!n.enc.length && /\b(attached|attachment|enclosed|enclosure)\b/i.test(own) && !(await os.confirm({ title: 'Send without a file?', body: 'The letter speaks of something enclosed, but nothing is.', action: 'Send anyway', cancel: 'Back to the letter' }))) return;
    if (!n.subject.trim() && !body.trim() && !n.enc.length && !(await os.confirm({ title: 'Send an empty letter?', action: 'Send it empty', cancel: 'Back to the letter' }))) return;
    setSending(true); clearTimeout(timer.current); await under.way.catch(() => {});
    try { const { to, cc, bcc, subject } = now.current; const r = await api.post('post/send', { to, cc, bcc, subject, body, replyTo: id.current ? undefined : init.replyTo, draftId: id.current ?? undefined, sendAt }); done.current = true; onSent(r.letter); } catch (e) { setSending(false); dirty.current = true; os.fail(e, 'The letter was not sent. It is still here.'); }
  };
  const drop2 = async () => {
    clearTimeout(timer.current); await under.way.catch(() => {}); if (!id.current && !text.current().trim()) { done.current = true; onGone(); return; }
    try { if (dirty.current || !id.current) { dirty.current = true; await save(undefined, true); } done.current = true; const r = await api.patch(`post/letters/${id.current}`, { folder: 'trash' }); onGone(r.letter); } catch (e) { done.current = false; os.fail(e, 'The draft could not be thrown away.'); }
  };
  const at = (d: Date, h: number) => +new Date(d.getFullYear(), d.getMonth(), d.getDate(), h); const today = new Date(); const monday = addDays(today, ((8 - today.getDay()) % 7) || 7); const evening = at(today, 18);
  const laterItems: MenuItems = [Date.now() < evening - 1800000 && { label: 'This evening', hint: leaves(evening), icon: 'sunset', run: () => send(evening) }, { label: 'Tomorrow morning', hint: leaves(at(addDays(today, 1), 8)), icon: 'sunrise', run: () => send(at(addDays(today, 1), 8)) }, dayKey(monday) !== dayKey(addDays(today, 1)) && { label: 'Monday morning', hint: leaves(at(monday, 8)), icon: 'calendar', run: () => send(at(monday, 8)) }, '-', { label: 'Pick a day and time...', icon: 'clock', run: () => setLater(true) }];
  const useTemplate = (t: Template) => { if (!subject.trim() && t.subject) { setSubject(t.subject); } pen.current?.insert(t.body); touch(); };
  const keep = async () => { const body = text.current(); if (!body.trim()) { os.toast('Write the letter first, then keep it as a template.'); return; } const name = await os.prompt({ title: 'Keep as a template', label: 'Name', value: subject, action: 'Keep' }); if (name?.trim()) { const old = templates.find((t) => t.name.toLowerCase() === name.trim().toLowerCase()); await store<Template>('post.templates').put({ id: old?.id, name: name.trim(), subject, body }).then(() => os.toast(`Kept as “${name.trim()}”`), (e) => os.fail(e)); } };
  const templateItems: MenuItems = [...[...templates].sort((a, b) => a.name.localeCompare(b.name)).map((t) => ({ label: t.name, icon: 'file-text', run: () => useTemplate(t) })), templates.length ? '-' : { heading: 'No templates yet' }, { label: 'Keep this letter as a template...', icon: 'bookmark', run: keep }, !!templates.length && { label: 'Throw away a template', icon: 'trash', items: templates.map((t) => ({ label: t.name, run: () => { store('post.templates').remove(t.id); os.toast(`Threw away “${t.name}”`, { action: { label: 'Undo', run: () => { store('post.templates').put(t); } } }); } })) }];
  const taken = [...to, ...cc, ...bcc]; const label = { new: '', saved: 'Draft saved', unsaved: 'Draft not saved yet', saving: 'Saving the draft', error: 'Not saved, trying again' }[state];
  const reply = !!init.replyTo || (inThread && !!draft);

  return <section className={cx('post-sheet post-compose', over && 'is-over')} aria-label={reply ? 'Your answer' : 'New letter'} onDrop={drop} onDragOver={dragOver} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }}>
    <To label="To" value={to} onChange={set(setTo)} taken={taken} handle={toRef} after={more ? null : <Button size="s" variant="quiet" className="post-more" onClick={() => setMore(true)}>Copy to</Button>} />
    {nobody ? <p className="post-nobody" role="alert">Say who the letter is for.</p> : null}
    {more ? <><To label="Copy" value={cc} onChange={set(setCc)} taken={taken} handle={ccRef} /><To label="Blind copy" value={bcc} onChange={set(setBcc)} taken={taken} handle={bccRef} /></> : null}
    <div className="post-to post-subject"><label className="post-to-label" htmlFor={`s-${init.replyTo ?? 'n'}`}>Subject</label><input id={`s-${init.replyTo ?? 'n'}`} ref={subjectRef} value={subject} maxLength={300} autoComplete="off" onChange={(e) => set(setSubject)(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (e.ctrlKey || e.metaKey) send(); else pen.current?.focus('start'); } }} /></div>
    <Pen initial={startBody} label="Letter" placeholder={reply ? 'Write your answer' : 'Write your letter'} handle={pen} onChange={(t) => { text.current = t; touch(); }} onSend={() => send()} onPasteFiles={upload} />
    {enc.length || coming.length ? <ul className="post-enc" aria-label="Enclosed">{enc.map((f) => <li key={f.id}><Icon name={enclosureIcon(f)} size={18} /><span title={f.name}>{f.name}</span><small>{formatSize(f.size)}</small><IconButton size="s" icon="close" label={`Take out ${f.name}`} onClick={() => save({ removeFiles: [f.id] }).catch((e) => os.fail(e))} /></li>)}{coming.map((f) => <li key={f.key}><Icon name="upload" size={18} /><span>{f.name}</span><Progress value={f.part} label={`Uploading ${f.name}`} /></li>)}</ul> : null}
    <footer className="post-foot">
      <span className="post-send"><Button variant="primary" icon="send" busy={sending} disabled={coming.length > 0} tooltip="Ctrl+Enter" onClick={() => send()}>Send</Button><Menu align="start" items={laterItems} trigger={<IconButton icon="chevron-down" label="Send later" variant="primary" />} /></span>
      <Menu items={[{ label: 'From the cabinet...', icon: 'files', run: fromCabinet }, { label: 'From this computer...', icon: 'upload', run: () => pick.current?.click() }]} trigger={<Button variant="quiet" icon="paperclip">Enclose</Button>} />
      <Menu items={templateItems} trigger={<IconButton icon="stamp" label="Templates" />} />
      <Spacer /><span className={cx('post-saved', state === 'error' && 'is-bad')} role="status">{label}</span>
      <IconButton icon="trash" label={id.current || state !== 'new' ? 'Throw the draft away' : 'Close'} onClick={drop2} />
      <input ref={pick} type="file" multiple hidden onChange={(e) => { upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
    </footer>
    <Later open={later} onClose={() => setLater(false)} onPick={(t) => { setLater(false); send(t); }} />
    {over ? <div className="post-over"><Icon name="paperclip" size={26} /><b>Let go to enclose</b></div> : null}
  </section>;
}

function Later({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (t: number) => void }) {
  const [day, setDay] = useState(''); const [time, setTime] = useState(''); useEffect(() => { if (open) { const s = nextSlot(new Date(Date.now() + 1800000)); setDay(dayKey(s)); setTime(timeKey(s)); } }, [open]);
  const at = day && time ? +fromDayKey(day).setHours(Number(time.slice(0, 2)), Number(time.slice(3, 5))) : 0; const past = !!at && at <= Date.now();
  return <Dialog open={open} onClose={onClose} title="Send later" width={360} onSubmit={() => { if (at && !past) onPick(at); }} actions={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!at || past} onClick={() => onPick(at)}>Send then</Button></>}>
    <div className="app-post-later"><DateField label="Day" value={day} min={dayKey()} onChange={setDay} /><TimeField label="Time" value={time} onChange={setTime} /></div>
    <p className="app-post-later-say">{past ? 'That moment has already gone by.' : at ? `The letter leaves ${leaves(at)}. Until then you can take it back.` : 'Pick a day and a time.'}</p>
  </Dialog>;
}
export { findPeople };
