import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { EditorView } from 'prosemirror-view';
import type { Node as PMNode } from 'prosemirror-model';
import { files, formatSize, formatWhen, newId, os, useSetting, type FileNode, type FileVersion } from '@rt/sdk';
import { Button, Dialog, ErrorState, IconButton, Loading, NumberField, Segmented, Select, Spacer, TiesPanel, Toggle, cx } from '@rt/kit';
import { LOOKS, M, MARGINS, PAPERS, SIZES, countWords, fontCss, fromText, lookOf, outlineOf, type Note, type Strip } from './schema';
import { goTo } from './engine';
import { lookVars } from './pages';
import { outward } from './engine';

/** Text that is handed on half a second after the last key, and at once when the field goes away. */
export function useDraft(value: string, commit: (t: string) => void): [string, (t: string) => void, () => void] {
  const [text, set] = useState(value); const now = useRef<string | null>(null); const c = useRef(commit); c.current = commit; const timer = useRef<any>(0);
  const keep = useCallback(() => { clearTimeout(timer.current); if (now.current !== null) { const t = now.current; now.current = null; c.current(t); } }, []);
  useEffect(() => { if (now.current === null) set(value); }, [value]); useEffect(() => keep, [keep]);
  return [text, (t) => { set(t); now.current = t; clearTimeout(timer.current); timer.current = setTimeout(keep, 500); }, keep];
}
const Head = ({ title, onClose }: { title: string; onClose?: () => void }) => <header className="wr-sidehead"><h2>{title}</h2><Spacer />{onClose ? <IconButton icon="close" size="s" label={`Close ${title}`} onClick={onClose} /> : null}</header>;

export function Outline({ doc, at, onGo }: { doc: PMNode; at: number; onGo: (pos: number) => void }) {
  const heads = useMemo(() => outlineOf(doc), [doc]); let now = -1; heads.forEach((h, i) => { if (h.pos <= at) now = i; });
  return <><Head title="Outline" />{heads.length ? <ol className="wr-outline">{heads.map((h, i) => <li key={i}><button type="button" className={cx(`is-${h.level}`, i === now && 'is-now')} aria-current={i === now || undefined} onClick={() => onGo(h.pos)}>{h.text}</button></li>)}</ol> : <p className="wr-dim">Give a line the style Heading 1, 2 or 3 and it is listed here.</p>}</>;
}

export function Stats({ doc, pages, setGoal }: { doc: PMNode; pages: number | null; setGoal: (n: number) => void }) {
  const c = countWords(doc); const min = c.words / 220; const rows: [string, string][] = [['Words', c.words.toLocaleString()], ['Characters', c.chars.toLocaleString()], ['Without spaces', c.solid.toLocaleString()], ['Paragraphs', c.paragraphs.toLocaleString()], ...(pages ? [['Pages', String(pages)] as [string, string]] : []), ['Reading time', !c.words ? '0 min' : min < 1 ? 'under 1 min' : `${Math.round(min)} min`]];
  return <div className="wr-stats"><dl>{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><NumberField label="Word goal" value={doc.attrs.goal || 0} min={0} max={1000000} step={100} onChange={(n) => setGoal(Math.max(0, Math.round(n || 0)))} hint={doc.attrs.goal ? 'Set it to 0 to stop counting towards it.' : 'Shows how far along you are.'} /></div>;
}

function StripFields({ label, value, onChange }: { label: string; value: Strip | null; onChange: (s: Strip | null) => void }) {
  const cur = useRef(value); cur.current = value; const set = (k: keyof Strip, t: string) => { const n = { ...cur.current, [k]: t || undefined }; onChange(n.left || n.centre || n.right ? n : null); };
  return <fieldset className="wr-stripset"><legend>{label}</legend>{(['left', 'centre', 'right'] as const).map((k) => <StripField key={k} label={`${label} ${k}`} hint={{ left: 'Left', centre: 'Centre', right: 'Right' }[k]} value={value?.[k] || ''} onChange={(t) => set(k, t)} />)}</fieldset>;
}
function StripField({ label, hint, value, onChange }: { label: string; hint: string; value: string; onChange: (t: string) => void }) { const [t, set, keep] = useDraft(value, onChange); return <input className="wr-input" aria-label={label} placeholder={hint} value={t} onChange={(e) => set(e.target.value)} onBlur={keep} />; }

export function Layout({ doc, set, onClose }: { doc: PMNode; set: (patch: Record<string, any>) => void; onClose: () => void }) {
  const look = lookOf(doc); const type = doc.attrs.type; const page = doc.attrs.page; const [plain, setPlain] = useSetting('write.plainTyping', false); const [spell, setSpell] = useSetting('write.spelling', true); const numbered = /\{page\}/.test(JSON.stringify([doc.attrs.head, doc.attrs.foot]));
  return <><Head title="Page and type" onClose={onClose} /><div className="wr-form">
    <div className="wr-looks" role="radiogroup" aria-label="Look of the document">{LOOKS.map((l) => <button key={l.id} type="button" role="radio" aria-checked={look.id === l.id} onClick={() => set({ type: { look: l.id } })}><b style={{ fontFamily: fontCss(l.head), fontWeight: l.weight }}>{l.label}</b><small style={{ fontFamily: fontCss(l.body) }}>{l.hint}</small></button>)}</div>
    <div className="wr-two"><Select label="Text size" value={String(look.size)} options={[...new Set([...SIZES.filter((s) => s <= 20), look.size])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: `${s} pt` }))} onChange={(v) => set({ type: { ...type, size: Number(v) } })} /><Select label="Line spacing" value={String(look.line)} options={[...new Set([1, 1.15, 1.3, 1.45, 1.7, 2, look.line])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: String(s) }))} onChange={(v) => set({ type: { ...type, line: Number(v) } })} /></div>
    <div className="wr-two"><Select label="Paper" value={page.size} options={Object.entries(PAPERS).map(([value, p]) => ({ value, label: p.label }))} onChange={(size) => set({ page: { ...page, size } })} /><Select label="Margins" value={page.margin} options={Object.entries(MARGINS).map(([value, p]) => ({ value, label: p.label }))} onChange={(margin) => set({ page: { ...page, margin } })} /></div>
    <Segmented label="Direction of the page" value={page.landscape ? 'wide' : 'tall'} options={[{ value: 'tall', label: 'Upright' }, { value: 'wide', label: 'Sideways' }]} onChange={(v) => set({ page: { ...page, landscape: v === 'wide' || undefined } })} />
    <Toggle side="end" label="Page numbers" checked={numbered} onChange={(on) => { const cut = (s: Strip | null) => { if (!s) return null; const o: any = {}; for (const k in s) if (!/\{page\}/.test((s as any)[k] || '')) o[k] = (s as any)[k]; return Object.keys(o).length ? o : null; }; set(on ? { foot: { ...doc.attrs.foot, centre: '{page}' } } : { head: cut(doc.attrs.head), foot: cut(doc.attrs.foot) }); }} />
    <StripFields label="Header" value={doc.attrs.head} onChange={(head) => set({ head })} /><StripFields label="Footer" value={doc.attrs.foot} onChange={(foot) => set({ foot })} /><p className="rk-hint">{'{page}, {pages}, {title} and {date} are filled in on every page.'}</p>
    <Toggle side="end" label="None on the first page" checked={doc.attrs.plainFirst} onChange={(plainFirst) => set({ plainFirst })} /><hr />
    <Toggle side="end" label="Check spelling" checked={spell} onChange={setSpell} /><Toggle side="end" label="Curly quotes and dashes while typing" checked={!plain} onChange={(v) => setPlain(!v)} />
  </div></>;
}

/* ---- ties and earlier copies ---- */
export function Details({ fileId, title, before, onClose }: { fileId: string; title: string; before?: () => Promise<void>; onClose?: () => void }) {
  return <><Head title="Details" onClose={onClose} /><div className="wr-form"><TiesPanel subject={{ type: 'file', id: fileId, title, app: 'write', args: { fileId } }} /><Copies fileId={fileId} before={before} /></div></>;
}
function Copies({ fileId, before }: { fileId: string; before?: () => Promise<void> }) {
  const [data, setData] = useState<{ current: FileNode; versions: FileVersion[] } | null>(null); const [error, setError] = useState<any>(null); const [look, setLook] = useState<{ v: FileVersion; doc: PMNode | null; html: string } | null>(null); const [busy, setBusy] = useState(false);
  const load = useCallback(() => files.versions(fileId).then((d) => { setData(d); setError(null); }, setError), [fileId]); useEffect(() => { load(); const t = setInterval(load, 20000); return () => clearInterval(t); }, [load]);
  const show = async (v: FileVersion) => { try { const doc = fromText(await files.versionText(fileId, v.rev)); const d = document.createElement('div'); d.append(outward.serializeFragment(doc.content)); setLook({ v, doc, html: d.innerHTML }); } catch (e) { os.fail(e, 'That copy cannot be shown.'); } };
  const bring = async (v: FileVersion) => { setBusy(true); try { await before?.(); await files.restoreVersion(fileId, v.rev); os.toast(`Brought back the copy from ${formatWhen(v.savedAt)}`, { tone: 'good' }); setLook(null); load(); } catch (e) { os.fail(e, 'That copy could not be brought back.'); } finally { setBusy(false); } };
  const old = data?.versions.filter((v) => v.rev !== data.current.rev) ?? [];
  return <section className="wr-copies" aria-label="Earlier copies"><h3>Earlier copies</h3>{error ? <ErrorState error={error} retry={load} /> : !data ? <Loading inline /> : !old.length ? <p className="rk-hint">None yet. The desk keeps copies as you work, a few minutes apart.</p> : <ul className="wr-copylist">{old.map((v) => <li key={v.rev}><span><strong>{formatWhen(v.savedAt)}</strong><small>{formatSize(v.size)}</small></span><Button size="s" onClick={() => show(v)}>Look</Button></li>)}</ul>}
    <Dialog open={!!look} onClose={() => setLook(null)} width={680} title={look ? `Copy from ${formatWhen(look.v.savedAt)}` : ''} actions={look ? <><Button onClick={() => setLook(null)}>Close</Button><Button variant="primary" busy={busy} onClick={() => bring(look.v)}>Bring this one back</Button></> : null}>{look ? <div className="app-write wr-look"><div className="wr-flow wr-doc is-flow" style={lookVars(look.doc!) as any}><div className="ProseMirror" dangerouslySetInnerHTML={{ __html: look.html }} /></div></div> : null}</Dialog></section>;
}

/* ---- comments, next to the words they are about ---- */
interface CommentsProps { view: EditorView; fresh: string | null; clearFresh: () => void; me: string; margin?: boolean; scale?: number; left?: number; flow?: HTMLElement; onClose?: () => void }
export function Comments({ view, fresh, clearFresh, me, margin, scale = 1, left = 0, flow, onClose }: CommentsProps) {
  const doc = view.state.doc; const notes = doc.attrs.notes as Record<string, Note>; const [done, setDone] = useState(false); const box = useRef<HTMLDivElement>(null);
  const places = useMemo(() => { const m = new Map<string, number>(); doc.descendants((n, pos) => { n.marks.forEach((k) => { if (k.type === M.comment && !m.has(k.attrs.id)) m.set(k.attrs.id, pos); }); }); return m; }, [doc]);
  const list = Object.values(notes).filter((n) => done || !n.done || n.id === fresh).sort((a, b) => (places.get(a.id) ?? 1e9) - (places.get(b.id) ?? 1e9)); const closed = Object.values(notes).filter((n) => n.done).length; const here = view.state.selection.$from.marks().find((m) => m.type === M.comment)?.attrs.id;
  const set = (id: string, patch: Partial<Note> | null) => { const all = { ...view.state.doc.attrs.notes }; if (patch) all[id] = { ...all[id], ...patch }; else delete all[id]; const tr = view.state.tr.setDocAttribute('notes', all); if (!patch) view.state.doc.descendants((n, pos) => { const m = n.marks.find((k) => k.type === M.comment && k.attrs.id === id); if (m) tr.removeMark(pos, pos + n.nodeSize, m); }); view.dispatch(tr); };
  useLayoutEffect(() => { if (!margin || !box.current || !flow) return; const top = flow.getBoundingClientRect().top; let y = 0; for (const c of box.current.querySelectorAll<HTMLElement>('.wr-card')) { const at = view.dom.querySelector(`[data-comment="${c.dataset.id}"]`); const want = at ? at.getBoundingClientRect().top - top - 6 : y; y = Math.max(want, y); c.style.top = `${y}px`; y += c.offsetHeight + 8; } });
  const cards = list.map((n) => <Card key={n.id} note={n} me={me} here={here === n.id} fresh={fresh === n.id} lost={!places.has(n.id)} onGo={() => { const p = places.get(n.id); if (p !== undefined) goTo(view, p); }} onSet={(patch) => set(n.id, patch)} onDone={() => { if (fresh === n.id) clearFresh(); }} />);
  if (margin) return <div ref={box} className="wr-margin" style={{ left }} aria-label="Comments" data-scale={scale}>{cards}{closed ? <Button size="s" variant="quiet" className="wr-doneswitch" onClick={() => setDone(!done)}>{done ? 'Hide settled' : `Show ${closed} settled`}</Button> : null}</div>;
  return <><Head title="Comments" onClose={onClose} /><div ref={box} className="wr-form wr-cards">{cards.length ? cards : <p className="wr-dim">No open comments. Mark some words, then choose Insert, Comment.</p>}{closed ? <Button size="s" variant="quiet" onClick={() => setDone(!done)}>{done ? 'Hide settled' : `Show ${closed} settled`}</Button> : null}</div></>;
}
function Card({ note, me, here, fresh, lost, onGo, onSet, onDone }: { note: Note; me: string; here: boolean; fresh: boolean; lost: boolean; onGo: () => void; onSet: (p: Partial<Note> | null) => void; onDone: () => void }) {
  const [edit, setEdit] = useState(fresh || !note.text); const [text, setText, keep] = useDraft(note.text, (t) => onSet({ text: t })); const [reply, setReply] = useState<string | null>(null); const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (fresh) { const t = setTimeout(() => area.current?.focus(), 40); return () => clearTimeout(t); } }, [fresh]);
  const finish = () => { onDone(); if (!text.trim()) { onSet(null); return; } keep(); setEdit(false); }; const send = () => { const t = (reply || '').trim(); if (t) onSet({ replies: [...(note.replies || []), { text: t, by: me, at: Date.now() }] }); setReply(null); };
  return <article className={cx('wr-card', here && 'is-here', note.done && 'is-done')} data-id={note.id}>
    <header><strong>{note.by}</strong><time>{formatWhen(note.at)}</time><Spacer />{edit ? null : <><IconButton size="s" icon={note.done ? 'undo' : 'check'} label={note.done ? 'Open again' : 'Settle'} onClick={() => onSet({ done: !note.done })} /><IconButton size="s" icon="trash" label="Delete comment" onClick={() => onSet(null)} /></>}</header>
    {edit ? <><textarea ref={area} className="rk-textarea" aria-label="Comment" rows={2} value={text} placeholder="Your comment" onChange={(e) => setText(e.target.value)} onBlur={finish} onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} /></> : <p onClick={onGo} onDoubleClick={() => setEdit(true)} title="Click to go there, double click to change">{note.text}</p>}
    {lost ? <small className="wr-dim">The words it was about are gone.</small> : null}
    {(note.replies || []).map((r, i) => <div key={i} className="wr-reply"><strong>{r.by}</strong> <time>{formatWhen(r.at)}</time><p>{r.text}</p></div>)}
    {edit || note.done ? null : reply === null ? <button type="button" className="rk-linkish" onClick={() => setReply('')}>Reply</button> : <textarea autoFocus className="rk-textarea" aria-label="Reply" rows={2} value={reply} onChange={(e) => setReply(e.target.value)} onBlur={send} onKeyDown={(e) => { if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) { e.preventDefault(); e.stopPropagation(); e.currentTarget.blur(); } }} />}
  </article>;
}
void newId;
