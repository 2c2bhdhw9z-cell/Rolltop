// One note: its name, the text, and at the foot who links here.
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Prec, type Extension } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { openSearchPanel } from '@codemirror/search';
import { startCompletion } from '@codemirror/autocomplete';
import { syntaxTree } from '@codemirror/language';
import { Button, cx, ErrorState, Icon, IconButton, Loading, Menu, MonthGrid, Popover, SaveState, Select, Spacer, SplitButton, Toolbar, ToolbarGroup, type MenuItems } from '@rt/kit';
import { dayKey, files, formatDate, fromDayKey, onFlush, os, plural, stem, useDocument, useKeys, type FileNode, type Win } from '@rt/sdk';
import { Editor, type EditorMemory } from '../../kit/editor';
import { mask } from '../../../server/notes-text.js';
import { cleanTitle, countWords, dayOf, headsOf, moveNote, nameFrom, nameOf, PICTURES, HOME, placeOf, plainText, type Note, type Snap } from './book';
import { addWebLink, blockAt, insertBlock, insertText, makeTable, noteKeys, setBlock, toggleInline, type Block, type Inline } from './commands';
import { noteCompletion } from './complete';
import { liveMarkdown, redraw, toggleTick, type NoteHost } from './live';
import { headingKey, listKeys, notesMarkdown, wikiParts } from './markdown';
import { bringIn, chooseFiles, partOf, pictureUrl, render, type RenderHost } from './out';
import { enterTable, tables } from './tables';

export interface Jump { n: number; heading?: string; at?: number; end?: number; focus?: 'title' | 'text' }
export interface Acts {
  open(id: string, o?: { jump?: Omit<Jump, 'n'>; aside?: boolean }): void; follow(target: string, heading: string, aside: boolean): void; tag(tag: string): void; day(day: string): void; menu(n: FileNode): MenuItems; template(v: { from: number; to: number } | null): void; pin(n: FileNode): void; trash(n: FileNode): void;
}
export interface PageApi { view: EditorView | null; insert(text: string): void; text(): string; title(): void; host: RenderHost }
const stamp = () => { const d = new Date(); return `${dayKey(d)} ${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}.${String(d.getSeconds()).padStart(2, '0')}`; };
const linkPath = (p: string) => encodeURI(p).replace(/[()]/g, (c) => (c === '(' ? '%28' : '%29'));

export function hostFor(s: () => Snap, from: () => { path: string; folder: string }, again: () => void, depth = 0): RenderHost {
  return { picture: (src) => pictureUrl(s(), from().folder, src, again), exists: (t) => !!s().resolve(t, from().path), embed: (t, h) => { const n = s().resolve(t, from().path); if (!n || depth > 1) return null; const at = h ? placeOf(n, h) : null; return `<div class="md-embedded">${render(partOf(n, h, at).slice(0, 6000), hostFor(s, () => n, again, depth + 1))}</div>`; } };
}

export function Page({ id, win, s, jump, acts, memory, reading, setReading, details, setDetails, nav, api, recent }: { id: string; win: Win; s: Snap; jump: Jump | null; acts: Acts; memory: EditorMemory; reading: boolean; setReading: (v: boolean) => void; details: boolean; setDetails: (v: boolean) => void; nav: { back?: () => void; next?: () => void }; api: React.RefObject<PageApi | null>; recent: string[] }) {
  const doc = useDocument<string>(id, { win, parse: (t) => t.replace(/\r\n?/g, '\n') }); const node = doc.node; const note = s.map.get(id) ?? null; const text = doc.value; const day = dayOf(note);
  const scroller = useRef<HTMLDivElement>(null); const [view, setView] = useState<EditorView | null>(null); const viewRef = useRef<EditorView | null>(null); const title = useRef<HTMLTextAreaElement>(null);
  const now = useRef({ s, note, acts, node, recent, text }); now.current = { s, note, acts, node, recent, text };
  const [fmt, setFmt] = useState<{ block: Block; on: string }>({ block: 'text', on: '' }); const again = useCallback(() => { viewRef.current?.dispatch({ effects: redraw.of(null) }); }, []);
  const where = useCallback(() => ({ path: now.current.note?.path || '', folder: now.current.note?.folder || '' }), []);
  const host = useMemo(() => hostFor(() => now.current.s, where, again), []); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- pictures ---- */
  const waiting = useRef<{ pos: number }[]>([]);
  const addPictures = useCallback(async (list: File[], view: EditorView | null, pos: number) => {
    const spot = { pos }; waiting.current.push(spot);
    try { const dir = await files.ensure(`${HOME}/${PICTURES}`); for (const f of list) { const ext = /\.[a-z0-9]+$/i.exec(f.name)?.[0] || `.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`; const plain = /^(image|blob|unnamed|clipboard)?\.?\w*$/i.test(stem(f.name)) && /^(image|blob|unnamed|clipboard)?$/i.test(stem(f.name)); const n = await files.upload(dir.id, f, { name: plain ? `Picture ${stamp()}${ext}` : cleanTitle(stem(f.name)) + ext }); const md = `![](${linkPath(n.path.slice(HOME.length + 1))})`;
      const v = viewRef.current; if (v && v === view) { const at = Math.min(spot.pos, v.state.doc.length); const l = v.state.doc.lineAt(at); const pre = l.text.slice(0, at - l.from).trim() ? '\n' : ''; const post = l.text.slice(at - l.from).trim() ? '\n' : ''; v.dispatch({ changes: { from: at, insert: `${pre}${md}\n${post}` }, selection: { anchor: at + pre.length + md.length + 1 }, userEvent: 'input.paste', scrollIntoView: true }); } else doc.set((p) => `${p.slice(0, spot.pos)}${md}\n${p.slice(spot.pos)}`); } }
    catch (e) { os.fail(e, 'That picture could not be added.'); } finally { waiting.current = waiting.current.filter((x) => x !== spot); }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const cabinetPicture = useCallback(async () => { const n = await os.pickFile({ title: 'Choose a picture', endings: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg'], action: 'Put it in' }); const v = viewRef.current; if (n && v) insertText(v, `![](${linkPath(n.path.startsWith(`${HOME}/`) ? n.path.slice(HOME.length + 1) : n.path)})\n`); }, []);

  /* ---- the editor's extensions, made once ---- */
  const extensions = useMemo<Extension>(() => {
    const nh: NoteHost = { picture: host.picture!, exists: host.exists!, open: (t, h, aside) => now.current.acts.follow(t, h, aside), openTag: (t) => now.current.acts.tag(t), embed: (t, h) => host.embed!(t, h), preview: (t, h) => { const n = now.current.s.resolve(t, where().path); if (!n) return null; const at = h ? placeOf(n, h) : null; return render(partOf(n, h, at).slice(0, 900), hostFor(() => now.current.s, () => n, again, 1)); },
      menu: (e, w) => { const v = viewRef.current; if (!v) return; const f = now.current.s.picture(w.src, where().folder); import('@rt/kit').then(({ openMenu }) => openMenu(e as any, [f && { label: 'Open the picture', icon: 'image', run: () => os.openFile(f) }, { label: 'Original size', icon: 'fit', run: () => { const t = v.state.sliceDoc(w.from, w.to); v.dispatch({ changes: { from: w.from, to: w.to, insert: t.replace(/\|\d+(\]\]|\]\()/, '$1') } }); } }, { label: 'Edit as text', icon: 'text', run: () => { v.dispatch({ selection: { anchor: w.to } }); v.focus(); } }, '-', { label: 'Take it out of the note', icon: 'trash', run: () => v.dispatch({ changes: { from: w.from, to: w.to }, userEvent: 'delete' }) }])); } };
    const followHere = (v: EditorView) => { const p = v.state.selection.main.head; let done = false; syntaxTree(v.state).iterate({ from: p, to: p, enter: (n) => { if (done) return false; if (n.name === 'Wikilink') { const w = wikiParts(v.state.sliceDoc(n.from, n.to).replace(/^!?\[\[|\]\]$/g, '')); now.current.acts.follow(w.target, w.heading, false); done = true; } else if (n.name === 'Hashtag') { now.current.acts.tag(v.state.sliceDoc(n.from + 1, n.to)); done = true; } } }); return done || (/^\s*(?:[-*+]|\d+[.)])\s+\[[ xX]\]/.test(v.state.doc.lineAt(p).text) && toggleTick(v, v.state.doc.lineAt(p).from)); };
    return [
      Prec.high(keymap.of([{ key: 'Mod-Enter', run: followHere }])), noteCompletion({ here: () => now.current.note, recent: () => now.current.recent, template: (at) => now.current.acts.template(at), picture: cabinetPicture }), keymap.of(noteKeys), listKeys, notesMarkdown(), liveMarkdown(nh), tables,
      EditorView.domEventHandlers({
        paste(e, v) { const list = [...(e.clipboardData?.files || [])].filter((f) => f.type.startsWith('image/')); if (!list.length || e.clipboardData!.getData('text/plain')) return false; e.preventDefault(); addPictures(list, v, v.state.selection.main.from); return true; },
        drop(e, v) { const list = [...(e.dataTransfer?.files || [])]; if (!list.length) return false; e.preventDefault(); e.stopPropagation(); const pics = list.filter((f) => f.type.startsWith('image/')); const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }, false); if (pics.length) addPictures(pics, v, pos); const rest = list.filter((f) => !f.type.startsWith('image/')); if (rest.length) bringIn(rest.map((file) => ({ file, path: file.name })), where().folder); return true; },
      }),
      EditorView.updateListener.of((u) => { if (u.docChanged) for (const w of waiting.current) w.pos = u.changes.mapPos(w.pos, 1); if (u.selectionSet || u.docChanged || u.focusChanged) { const st = u.state; const p = st.selection.main.head; const on: string[] = []; for (let n: any = syntaxTree(st).resolveInner(p, -1); n; n = n.parent) on.push(n.name); const f = { block: blockAt(st), on: on.join(' ') }; setFmt((o) => (o.block === f.block && o.on === f.on ? o : f)); } }),
      EditorView.scrollMargins.of(() => ({ top: 20, bottom: 60 })),
    ];
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { again(); }, [s.names]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---- the name ---- */
  const real = node ? stem(node.name) : ''; const auto = !!node?.meta?.auto; const [typed, setTyped] = useState<string | null>(null); const typedRef = useRef<string | null>(null); typedRef.current = typed; const [bad, setBad] = useState(''); const timer = useRef<any>(0); const busy = useRef<Promise<any> | null>(null);
  const rename = useCallback(async (want: string, o: { auto?: boolean } = {}) => {
    clearTimeout(timer.current); const n = now.current.node; const name = cleanTitle(want); if (!n || !name) return; const end = /\.[^.]+$/.exec(n.name)?.[0] || '.md'; const same = name === stem(n.name);
    if (busy.current) await busy.current.catch(() => {});
    busy.current = (async () => {
      await doc.saveNow(); if (!same) { const r = await moveNote(n.id, { name: name + end, free: o.auto }); if (r.links) os.toast(`Renamed. ${plural(r.links, 'link')} in ${plural(r.notes, 'other note')} ${r.links === 1 ? 'follows' : 'follow'}.`); } if (!o.auto && n.meta?.auto) await files.update(n.id, { meta: { auto: null } }); setBad('');
    })(); try { await busy.current; if (typedRef.current !== null && cleanTitle(typedRef.current) === name && document.activeElement !== title.current) setTyped(null); } catch (e: any) { if (e.code === 'exists') setBad('Another note here already has this name.'); else os.fail(e, 'The name was not changed.'); } finally { busy.current = null; }
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const typeName = (v: string) => { v = v.replace(/\n/g, ' '); setTyped(v); setBad(''); clearTimeout(timer.current); if (!now.current.s.back(id).length) timer.current = setTimeout(() => { if (typedRef.current) rename(typedRef.current); }, 1200); };
  const settle = () => { if (typed === null) return; if (!cleanTitle(typed)) { setTyped(null); setBad(''); return; } rename(typed); };
  useEffect(() => { const go = () => { const v = typedRef.current; if (v !== null && cleanTitle(v) && cleanTitle(v) !== stem(now.current.node?.name || '')) return rename(v); }; const off = onFlush(go); return () => { off(); go(); }; }, [rename]);
  // A note nobody named takes its first line as its name, until it has been left once.
  useEffect(() => { if (!auto || typed !== null || text === undefined) return; const n = nameFrom(text); if (!n || n === real || (n.length >= 3 && real.replace(/ \d+$/, '') === n)) return; const t = setTimeout(() => { if (typedRef.current === null) rename(n, { auto: true }); }, 1400); return () => clearTimeout(t); }, [text, auto, typed, real, rename]);
  useEffect(() => () => { const n = now.current; if (n.node?.meta?.auto && n.text && nameFrom(n.text)) { const go = nameFrom(n.text); const was = stem(n.node.name); (async () => { try { if (/^New note( \d+)?$/.test(was) && go) await moveNote(n.node!.id, { name: `${go}.md`, free: true }); await files.update(n.node!.id, { meta: { auto: null } }); } catch { /* it keeps its name */ } })(); } }, [id]);
  const fresh = auto && /^New note( \d+)?$/.test(real); const shown = typed ?? (fresh ? '' : real);
  useEffect(() => { win.setTitle(note ? nameOf(note) : real || 'Notes'); }, [real, note?.title]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = title.current; if (t) { t.style.height = '0'; t.style.height = `${t.scrollHeight}px`; } }, [shown, win.width, details, text === undefined]);

  /* ---- going to a place ---- */
  const done = useRef(0);
  useEffect(() => {
    if (!jump || jump.n === done.current || text === undefined) return; if (jump.focus === 'title') { if (title.current) { done.current = jump.n; title.current.focus(); title.current.select(); } return; } if (!view && !reading) return; done.current = jump.n;
    const at = jump.at ?? (jump.heading ? headsOf(mask(text)).find((h) => headingKey(h.text) === headingKey(jump.heading!))?.at : undefined);
    if (reading) { if (jump.heading) scroller.current?.querySelector(`#${CSS.escape(headingKey(jump.heading).replace(/ /g, '-'))}`)?.scrollIntoView({ block: 'start' }); return; }
    if (at !== undefined && view) { const to = Math.min(view.state.doc.length, jump.end ?? at); view.dispatch({ selection: { anchor: Math.min(at, view.state.doc.length), head: to }, effects: EditorView.scrollIntoView(Math.min(at, view.state.doc.length), { y: jump.end ? 'center' : 'start', yMargin: 28 }) }); view.focus(); } else if (jump.focus === 'text' && view) { view.focus(); }
  }, [jump, view, text === undefined, reading]); // eslint-disable-line react-hooks/exhaustive-deps
  const ready = useCallback((v: EditorView) => { viewRef.current = v; setView(v); }, []); useEffect(() => () => { viewRef.current = null; }, []);
  const tops = memory as unknown as Map<string, any>; const topKey = `top:${id}`; useEffect(() => { const el = scroller.current; if (!el || text === undefined) return; const t = tops.get(topKey); if (t && !jump?.at && !jump?.heading) el.scrollTop = t; const f = () => tops.set(topKey, el.scrollTop); el.addEventListener('scroll', f, { passive: true }); return () => el.removeEventListener('scroll', f); }, [text === undefined, reading]); // eslint-disable-line react-hooks/exhaustive-deps

  api.current = { view, host, insert: (t) => { if (view && !reading) insertText(view, t); else doc.set((p) => p + t.replace('\u0001', '')); }, text: () => now.current.text ?? '', title: () => { title.current?.focus(); title.current?.select(); } };
  useKeys(win, { 'mod+s': () => { settle(); doc.saveNow(); }, 'mod+f': () => { if (view && !reading) openSearchPanel(view); else return false; }, 'mod+shift+m': () => false });
  const cmd = (f: (v: EditorView) => any) => () => { if (view) f(view); }; const inline = (k: Inline, icon: string, label: string, keys: string, n: string) => <IconButton icon={icon} label={label} keys={keys} active={fmt.on.split(' ').includes(n)} onClick={cmd((v) => toggleInline(v, k))} />;
  const room = (win.width < 640 ? win.width : win.width - 270) - (details && win.width >= 900 ? 272 : 0);
  const puts: { label: string; icon: string; run?: () => void; items?: MenuItems }[] = [
    { label: 'Link to a note', icon: 'link', run: cmd((v) => { const r = v.state.selection.main; const t = v.state.sliceDoc(r.from, r.to); if (t && !t.includes('\n')) insertText(v, `[[${cleanTitle(t)}]]`); else { insertText(v, '[['); setTimeout(() => startCompletion(v), 30); } }) },
    { label: 'Link to a web page', icon: 'globe', run: async () => { if (!view) return; const u = await os.prompt({ title: 'Link to a web page', label: 'Address', placeholder: 'https://', action: 'Add link' }); if (u?.trim()) addWebLink(view, u.trim(), ''); } },
    { label: 'Picture', icon: 'image', items: [{ label: 'From this computer', icon: 'upload', run: async () => { const l = await chooseFiles({ accept: 'image/*' }); if (view && l.length) { await addPictures(l.map((x) => x.file), view, view.state.selection.main.head); view.focus(); } } }, { label: 'From the cabinet', icon: 'folder', run: cabinetPicture }] },
    { label: 'Table', icon: 'table', run: cmd((v) => { const p = v.state.selection.main.from; insertBlock(v, `${makeTable(2, 3)}\n`); requestAnimationFrame(() => enterTable(v, p)); }) },
    { label: 'Block of code', icon: 'code-block', run: cmd((v) => { const t = v.state.sliceDoc(v.state.selection.main.from, v.state.selection.main.to); insertBlock(v, t ? `\`\`\`\n${t}\n\`\`\`` : '```\n\u0001\n```'); }) },
    { label: 'Dividing line', icon: 'divider', run: cmd((v) => insertBlock(v, '---\n')) }, { label: 'Template', icon: 'stamp', run: () => acts.template(null) },
  ];
  const late = useDeferredValue(text ?? ''); const words = useMemo(() => countWords(plainText(late)), [late]);
  const back = useMemo(() => { const m = new Map<string, { note: Note; lines: { at: number; end: number; text: string }[] }>(); for (const b of s.back(id)) { const l0 = b.note.text.lastIndexOf('\n', b.link.at) + 1; let l1 = b.note.text.indexOf('\n', b.link.end); if (l1 < 0) l1 = b.note.text.length; const e = m.get(b.note.id) || { note: b.note, lines: [] }; const t = plainText(b.note.text.slice(l0, l1)).trim(); if (e.lines.length < 4 && !e.lines.some((x) => x.text === t)) e.lines.push({ at: b.link.at, end: b.link.end, text: t }); m.set(b.note.id, e); } return [...m.values()].sort((a, b) => b.note.node.modifiedAt - a.note.node.modifiedAt); }, [s, id]);
  const loose = useMemo(() => (note && !day ? s.loose(note) : []), [s, note?.title, day]); const [showLoose, setShowLoose] = useState(false);
  const linkIt = async (m: (typeof loose)[number]) => { try { const t = m.note.text; const said = t.slice(m.at, m.end); const name = said.toLowerCase() === note!.title.toLowerCase() && said === note!.title ? `[[${note!.title}]]` : `[[${note!.title}|${said}]]`; const n = await files.write(m.note.id, t.slice(0, m.at) + name + t.slice(m.end), { rev: m.note.node.rev }); os.toast(`Linked in ${nameOf(m.note)}`, { action: { label: 'Undo', run: () => { files.write(m.note.id, t, { rev: n.rev }).catch((e) => os.fail(e)); } } }); } catch (e) { os.fail(e, 'That note changed in the meantime. Try again.'); } };

  if (doc.status === 'error' && text === undefined) return <div className="nt-page"><Toolbar label="Note"><SplitButton label="Notes" /></Toolbar><ErrorState title="This note is not there" error={doc.error} retry={() => { doc.reload(); }} /></div>;
  const gone = !!node?.trashedAt; const outside = !!node && !note && s.ready && !gone && !node.path.toLowerCase().startsWith('/notes/');
  const readClick = (e: React.MouseEvent) => { const t = (e.target as HTMLElement).closest<HTMLElement>('[data-note],[data-tag],a[href^="#"]'); if (!t) return; e.preventDefault(); if (t.dataset.tag) acts.tag(t.dataset.tag); else if (t.dataset.note !== undefined) acts.follow(t.dataset.note.replace(/\.md$/i, ''), t.dataset.heading || '', e.ctrlKey || e.metaKey); };
  return <div className={cx('nt-page', reading && 'is-reading')}>
    <Toolbar label="Note" className="nt-top"><SplitButton label="Notes" /><IconButton icon="arrow-left" label="Back" keys="alt+arrowleft" disabled={!nav.back} onClick={nav.back} /><IconButton icon="arrow-right" label="Forward" keys="alt+arrowright" disabled={!nav.next} onClick={nav.next} className="nt-wide" />
      {day ? <DayBar day={day} s={s} go={acts.day} /> : <span className="nt-where">{note?.folder ? <><Icon name="folder" size={16} />{note.folder.replace(/\//g, ' / ')}</> : null}</span>}
      <Spacer /><SaveState doc={doc} />
      <IconButton icon={reading ? 'pencil' : 'book'} label={reading ? 'Write' : 'Read'} keys="mod+e" onClick={() => setReading(!reading)} />{node ? <IconButton icon="pin" active={!!node.meta?.pinned} label={node.meta?.pinned ? 'Unpin' : 'Pin'} onClick={() => acts.pin(node)} /> : null}<IconButton icon="sidebar-right" label="Details" active={details} onClick={() => setDetails(!details)} />{node ? <Menu align="end" trigger={<IconButton icon="more" label="More for this note" />} items={() => acts.menu(node)} /> : null}</Toolbar>
    {reading ? null : <div className="nt-format" onMouseDown={(e) => { if ((e.target as HTMLElement).closest('.rk-iconbutton,.nt-keep')) e.preventDefault(); }}><Toolbar label="Format">
      <Select quiet label="Kind of line" hideLabel value={fmt.block} onChange={(b: Block) => { if (view && blockAt(view.state) !== b) setBlock(view, b); else view?.focus(); }} options={[{ value: 'text', label: 'Text' }, { value: 'h1', label: 'Heading 1' }, { value: 'h2', label: 'Heading 2' }, { value: 'h3', label: 'Heading 3' }, { value: 'bullets', label: 'List' }, { value: 'numbers', label: 'Numbered list' }, { value: 'checks', label: 'Checklist' }, { value: 'quote', label: 'Quote' }]} />
      <ToolbarGroup label="Letters">{inline('bold', 'bold', 'Bold', 'mod+b', 'StrongEmphasis')}{inline('italic', 'italic', 'Italic', 'mod+i', 'Emphasis')}{room < 460 ? null : <>{inline('strike', 'strike', 'Strike through', 'mod+shift+x', 'Strikethrough')}{inline('mark', 'highlight', 'Mark', 'mod+shift+h', 'Marked')}{inline('code', 'code-inline', 'Code', 'mod+shift+c', 'InlineCode')}</>}</ToolbarGroup>
      <ToolbarGroup label="Lines"><IconButton icon="bullet-list" label="List" keys="mod+shift+8" active={fmt.block === 'bullets'} onClick={cmd((v) => setBlock(v, 'bullets'))} /><IconButton icon="check-list" label="Checklist" keys="mod+shift+9" active={fmt.block === 'checks'} onClick={cmd((v) => setBlock(v, 'checks'))} />{room < 460 ? null : <IconButton icon="quote" label="Quote" active={fmt.block === 'quote'} onClick={cmd((v) => setBlock(v, 'quote'))} />}</ToolbarGroup>
      {room < 700 ? <Menu trigger={room < 460 ? <IconButton icon="plus" label="Put in" /> : <Button size="s" variant="quiet" icon="plus">Put in</Button>} items={[...(room < 460 ? [{ label: 'Strike through', icon: 'strike', run: cmd((v) => toggleInline(v, 'strike')) }, { label: 'Mark', icon: 'highlight', run: cmd((v) => toggleInline(v, 'mark')) }, { label: 'Code', icon: 'code-inline', run: cmd((v) => toggleInline(v, 'code')) }, '-' as const] : []), ...puts.map((x) => ({ label: x.label, icon: x.icon, run: x.run, items: x.items }))]} />
        : <ToolbarGroup label="Put in">{puts.map((x) => (x.items ? <Menu key={x.icon} trigger={<IconButton icon={x.icon} label={x.label} />} items={x.items} /> : <IconButton key={x.icon} icon={x.icon} label={x.label} onClick={x.run} />))}</ToolbarGroup>}
      <Spacer /><IconButton icon="search" label="Find in this note" keys="mod+f" onClick={cmd(openSearchPanel)} /></Toolbar></div>}
    {gone || outside ? <div className="nt-strip"><Icon name={gone ? 'trash' : 'folder'} size={18} /><span>{gone ? 'This note is in the Trash. Put it back to go on writing.' : `This file lives in ${node!.path.split('/').slice(0, -1).join('/') || 'the cabinet'}, so links to it are not kept.`}</span>{gone ? <Button size="s" onClick={() => { files.restore(id).catch((e) => os.fail(e)); }}>Put back</Button> : <Button size="s" onClick={async () => { try { await doc.saveNow(); await files.update(id, { parentId: (await files.ensure(HOME)).id, onConflict: 'rename' }); } catch (e) { os.fail(e); } }}>Move to Notes</Button>}</div> : null}
    <div className="nt-scroll" ref={scroller} onMouseDown={(e) => { if (e.target === e.currentTarget && view && !reading) { e.preventDefault(); view.focus(); view.dispatch({ selection: { anchor: view.state.doc.length } }); } }}>
      {text === undefined ? <Loading /> : <article className="nt-sheet">
        <header className="nt-head">{day ? <><h1>{nameOf(note!)}</h1><p>{formatDate(fromDayKey(day))}</p></> : <><textarea ref={title} rows={1} value={shown} placeholder={fresh ? 'Name this note' : 'Name'} aria-label="Name of the note" spellCheck={false} readOnly={gone} aria-invalid={!!bad} onChange={(e) => typeName(e.target.value)} onBlur={settle} onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === shown.length)) { e.preventDefault(); if (reading) e.currentTarget.blur(); else { view?.focus(); view?.dispatch({ selection: { anchor: 0 } }); } } else if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); view?.focus(); } }} />{bad ? <p className="nt-bad" role="alert">{bad}</p> : null}</>}</header>
        {reading ? <div className="md-body nt-read" onClick={readClick} dangerouslySetInnerHTML={{ __html: render(late, host) }} /> : <Editor docKey={id} value={text} onChange={doc.set} memory={memory} extensions={extensions} flow spellCheck readOnly={gone} label="Text of the note" placeholder="Write here. [[ links to a note, # makes a tag, / puts things in." onReady={ready} />}
        <Foot back={back} loose={loose} open={showLoose} setOpen={setShowLoose} acts={acts} link={linkIt} title={note?.title || ''} />
      </article>}
    </div>
    <div className="nt-status"><span>{plural(words, 'word')}</span>{words > 199 ? <span>{plural(Math.max(1, Math.round(words / 230)), 'minute')} to read</span> : null}{note && note.todo + note.done > 0 ? <span>{note.done} of {note.todo + note.done} ticked</span> : null}<Spacer /><span>{back.length ? `${plural(back.length, 'note')} ${back.length === 1 ? 'links' : 'link'} here` : ''}</span></div>
  </div>;
}
function DayBar({ day, s, go }: { day: string; s: Snap; go: (d: string) => void }) {
  const days = useMemo(() => s.notes.map(dayOf).filter(Boolean).sort() as string[], [s]); const before = days.filter((d) => d < day).pop(); const after = days.find((d) => d > day); const today = dayKey();
  return <span className="nt-daybar"><IconButton icon="chevron-left" label={before ? `Day before: ${before}` : 'No earlier day note'} disabled={!before} onClick={() => go(before!)} /><Popover label="Choose a day" trigger={<Button size="s" variant="quiet" icon="calendar">{day === today ? 'Today' : day}</Button>}>{(close) => <MonthGrid value={day} marked={(d) => days.includes(d)} onChange={(d) => { close(); go(d); }} />}</Popover><IconButton icon="chevron-right" label={after ? `Day after: ${after}` : 'No later day note'} disabled={!after} onClick={() => go(after!)} />{day !== today ? <Button size="s" variant="quiet" onClick={() => go(today)}>Today</Button> : null}</span>;
}
function Foot({ back, loose, open, setOpen, acts, link, title }: { back: { note: Note; lines: { at: number; end: number; text: string }[] }[]; loose: { note: Note; at: number; end: number }[]; open: boolean; setOpen: (v: boolean) => void; acts: Acts; link: (m: any) => void; title: string }): ReactNode {
  const [all, setAll] = useState(false); if (!back.length && !loose.length) return null;
  return <footer className="nt-foot">{back.length ? <section aria-label="Linked from"><h2>Linked from</h2><ul className="nt-backs">{(all ? back : back.slice(0, 12)).map((b) => <li key={b.note.id}><button type="button" className="nt-back" onClick={(e) => acts.open(b.note.id, { aside: e.ctrlKey || e.metaKey })}>{nameOf(b.note)}</button>{b.lines.filter((l) => l.text && l.text !== title).map((l) => <button type="button" key={l.at} className="nt-line" onClick={() => acts.open(b.note.id, { jump: { at: l.at, end: l.end } })}>{l.text.slice(0, 220)}</button>)}</li>)}</ul>{back.length > 12 && !all ? <button type="button" className="nt-more" onClick={() => setAll(true)}>Show all {back.length}</button> : null}</section> : null}
    {loose.length ? <section aria-label="Named without a link"><button type="button" className="nt-more" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name={open ? 'chevron-down' : 'chevron-right'} size={16} />Named without a link in {plural(loose.length, 'note')}</button>{open ? <ul className="nt-loose">{loose.map((m) => { const a = m.note.text.lastIndexOf('\n', m.at) + 1; const f = Math.max(a, m.at - 50); let z = m.note.text.indexOf('\n', m.end); if (z < 0) z = m.note.text.length; return <li key={m.note.id}><button type="button" className="nt-back" onClick={() => acts.open(m.note.id, { jump: { at: m.at, end: m.end } })}>{nameOf(m.note)}</button><span>{f > a ? '…' : ''}{m.note.text.slice(f, m.at)}<b>{m.note.text.slice(m.at, m.end)}</b>{m.note.text.slice(m.end, Math.min(z, m.end + 80))}</span><Button size="s" onClick={() => link(m)}>Link it</Button></li>; })}</ul> : null}</section> : null}</footer>;
}
