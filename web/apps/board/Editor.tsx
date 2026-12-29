import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ending, files, live, modKey, os, stem, useDocument, useKeys, type FileNode, type Win } from '@rt/sdk';
import { Button, Dialog, ErrorState, Icon, IconButton, Kbd, Loading, Menu, openMenu, SaveState, SearchField, Segmented, Select, Spacer, TextField, Toggle, Toolbar, ToolbarGroup, type MenuItems } from '@rt/kit';
import { hold, SelectionBar, ToolOptions } from './Bars';
import { paint } from './colours';
import { cellAt, Engine, type Tool } from './engine';
import { download, toPng, toSvg } from './export';
import { clamp, id as newItemId, parseBoard, serializeBoard, straightBox, union, wordsOf, type BoardDoc, type Item, type Paper, type Pt, type TableItem } from './model';
import { Side } from './Side';
import { TEMPLATES } from './templates';
import { Typing } from './Typing';

const CLIP = 'application/x-rolltop-board';
let lastCopy: Item[] = [];
const TOOLS: { id: Tool; icon: string; label: string; key: string }[] = [
  { id: 'select', icon: 'select', label: 'Select', key: 'v' }, { id: 'hand', icon: 'hand', label: 'Move the board', key: 'h' }, { id: 'pen', icon: 'pen', label: 'Pen', key: 'p' }, { id: 'marker', icon: 'highlight', label: 'Highlighter', key: 'm' }, { id: 'eraser', icon: 'eraser', label: 'Eraser', key: 'e' },
  { id: 'note', icon: 'sticky-note', label: 'Note', key: 'n' }, { id: 'text', icon: 'text', label: 'Text', key: 't' }, { id: 'shape', icon: 'rect', label: 'Shape', key: 's' }, { id: 'link', icon: 'connector', label: 'Connector', key: 'c' }, { id: 'frame', icon: 'crop', label: 'Frame', key: 'f' }, { id: 'table', icon: 'table', label: 'Table', key: 'b' },
];
const isPicture = (n: { name: string; mime?: string | null }) => !!n.mime?.startsWith('image/') || /\.(png|jpe?g|gif|webp|svg|avif|bmp)$/i.test(n.name);

export function Editor({ win, fileId, onHome }: { win: Win; fileId: string; onHome: () => void }) {
  const doc = useDocument<BoardDoc>(fileId, { parse: parseBoard, serialize: serializeBoard, win, delay: 500 });
  const [engine] = useState(() => new Engine((f) => files.url(f)));
  const version = useSyncExternalStore(engine.subscribe, engine.getVersion);
  const [side, setSide] = useState<string | null>(win.state.side ?? null);
  const [find, setFind] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'export' | 'keys' | null>(null);
  const [name, setName] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const docRef = useRef(doc); docRef.current = doc;
  const ready = doc.value !== undefined, title = doc.node ? stem(doc.node.name) : '';
  const showSide = (s: string | null) => { setSide(s); win.setState({ side: s }); };

  useEffect(() => { win.setTitle(title || 'Board'); }, [title]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { engine.onDoc = doc.set; }, [doc.set]); // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => { if (doc.value) engine.adopt(doc.value); }, [doc.value]); // eslint-disable-line react-hooks/exhaustive-deps
  engine.onCam = (cam) => win.setState({ cam });
  engine.onOpenCard = (it) => { if (it.type !== 'card') return; if (it.ref.type === 'file') files.get(it.ref.id).then((n) => os.openFile(n)).catch((e) => os.fail(e, 'That file could not be opened.')); else if (it.ref.app) os.open(it.ref.app, it.ref.args); };

  // The first words name a board that has no name yet.
  const naming = useRef(false);
  useEffect(() => {
    const node = doc.node;
    if (!node?.meta?.unnamed || engine.edit || naming.current || !doc.value) return;
    const first = doc.value.items.find((i) => (i.type === 'text' || i.type === 'note' || i.type === 'shape') && i.text.trim().length > 2);
    if (!first) return;
    const t = wordsOf(first).trim().split('\n')[0].replace(/[\\/:*?"<>|#]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 48).trim();
    if (t.length < 3) return;
    naming.current = true;
    files.update(node.id, { name: `${t}.board`, meta: { ...node.meta, unnamed: undefined }, onConflict: 'rename' }).catch(() => { naming.current = false; });
  }, [version, doc.node, doc.value]); // eslint-disable-line react-hooks/exhaustive-deps
  const rename = async () => { const v = name?.trim(); setName(null); if (!v || v === title || !doc.node) return; try { await files.update(doc.node.id, { name: `${v}.board`, meta: { ...doc.node.meta, unnamed: undefined } }); } catch (e) { os.fail(e, 'The name could not be changed.'); } };

  /* ---- pictures and cards ---- */
  const spot = () => engine.at ?? engine.centre();
  const addNode = useCallback(async (n: Pick<FileNode, 'id' | 'name' | 'kind' | 'mime'>, at: Pt) => {
    if (!isPicture(n)) { const app = os.appFor(n as FileNode)?.id; engine.insert([{ id: newItemId(), type: 'card', x: 0, y: 0, w: 230, h: 84, z: 0, icon: 'file', ref: n.kind === 'folder' ? { type: 'folder', id: n.id, title: n.name, app: 'files', args: { folderId: n.id } } : { type: 'file', id: n.id, title: n.name, app, args: { fileId: n.id } }, note: n.kind === 'folder' ? 'Folder in the cabinet' : 'File in the cabinet' }], at); return; }
    const img = new Image(); img.src = files.url(n.id);
    try { await img.decode(); } catch { os.toast(`${n.name} cannot be shown as a picture`, { tone: 'bad' }); return; }
    const nw = img.naturalWidth || 300, nh = img.naturalHeight || 200, k = Math.min(1, 520 / nw, 420 / nh);
    engine.insert([{ id: newItemId(), type: 'image', x: 0, y: 0, w: nw * k, h: nh * k, z: 0, file: n.id, name: n.name, nw, nh }], at);
  }, [engine]);
  const addFiles = useCallback(async (list: File[], at: Pt) => {
    if (!list.length) return;
    try {
      const pics = await files.ensure('/Boards/Pictures'), other = list.some((f) => !isPicture({ name: f.name, mime: f.type })) ? await files.ensure('/Boards/Files') : null;
      let i = 0;
      for (const f of list) { const pic = isPicture({ name: f.name, mime: f.type }), node = await files.upload((pic ? pics : other!).id, f, { name: f.name && f.name !== 'image.png' ? f.name : `Pasted picture${ending(f.name) || '.png'}` }); await addNode(node, { x: at.x + i * 30, y: at.y + i * 30 }); i++; }
    } catch (e) { os.fail(e, 'The file could not be added.'); }
  }, [addNode]);
  const pickPicture = async () => { const n = await os.pickFile({ title: 'Put a picture on the board', endings: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'], action: 'Put it on the board' }); if (n) addNode(n, engine.centre()); };
  const pickCard = async () => { const n = await os.pickFile({ title: 'Put a file on the board', action: 'Put it on the board' }); if (n) addNode(n, engine.centre()); };
  const upload = () => { const i = document.createElement('input'); i.type = 'file'; i.multiple = true; i.accept = 'image/*'; i.onchange = () => addFiles([...(i.files ?? [])], engine.centre()); i.click(); };

  /* ---- copy and paste ---- */
  const pasteItems = (list: Item[]) => { const b = union(list.filter((i) => i.type !== 'link').map(straightBox)); const same = b && engine.at === null; engine.insert(list, same ? { x: b.x + b.w / 2 + 24, y: b.y + b.h / 2 + 24 } : spot()); };
  const pasteText = (t: string) => { const s = t.replace(/\r\n?/g, '\n').trim(); if (!s) return; const long = s.length > 280; engine.insert([long ? { id: newItemId(), type: 'text', x: 0, y: 0, w: 460, h: 100, z: 0, text: s, size: 16 } : { id: newItemId(), type: 'note', x: 0, y: 0, w: 168, h: 168, z: 0, text: s, fill: engine.prefs.note }], spot()); engine.style(() => ({})); };
  const focused = useRef(win.focused); focused.current = win.focused;
  useEffect(() => {
    const free = (e: Event) => { const t = e.target as HTMLElement; return focused.current && !engine.edit && !engine.show && !t.closest?.('input, textarea, [contenteditable=true], [data-rk-layer]') && (t === document.body || root.current?.contains(t) || !!root.current?.closest('.rt-window')?.contains(t)); };
    const copy = (e: ClipboardEvent) => {
      if (!free(e) || !engine.sel.size || !e.clipboardData) return;
      e.preventDefault(); lastCopy = engine.copied(); e.clipboardData.setData(CLIP, JSON.stringify(lastCopy)); e.clipboardData.setData('text/plain', lastCopy.map(wordsOf).filter(Boolean).join('\n') || 'Part of a board');
      if (e.type === 'cut') engine.remove();
    };
    const paste = (e: ClipboardEvent) => {
      if (!free(e) || !e.clipboardData) return;
      const own = e.clipboardData.getData(CLIP), list = [...e.clipboardData.files];
      e.preventDefault();
      if (own) { try { const b = parseBoard(JSON.stringify({ items: JSON.parse(own) })); pasteItems(b.items); return; } catch { /* then as words */ } }
      if (list.length) addFiles(list, spot()); else pasteText(e.clipboardData.getData('text/plain'));
    };
    document.addEventListener('copy', copy); document.addEventListener('cut', copy); document.addEventListener('paste', paste);
    return () => { document.removeEventListener('copy', copy); document.removeEventListener('cut', copy); document.removeEventListener('paste', paste); };
  }, [engine, addFiles]); // eslint-disable-line react-hooks/exhaustive-deps
  const byCommand = (c: 'copy' | 'cut') => { engine.stage.focus({ preventScroll: true }); requestAnimationFrame(() => document.execCommand(c)); };

  /* ---- menus ---- */
  const more = (cell?: [number, number]): MenuItems => {
    const p = engine.picked(), t = p.length === 1 && p[0].type === 'table' ? (p[0] as TableItem) : null, free = p.some((i) => !i.lock);
    const table = (fn: (t: TableItem) => TableItem) => engine.change((put) => put(fn(t!)));
    return [
      ...(t && free ? [{ label: 'Rows and columns', icon: 'table', items: cell ? [{ label: 'Row above', run: () => table((k) => engine.tableWith(k, 'row', cell[0])) }, { label: 'Row below', run: () => table((k) => engine.tableWith(k, 'row', cell[0] + 1)) }, { label: 'Column on the left', run: () => table((k) => engine.tableWith(k, 'col', cell[1])) }, { label: 'Column on the right', run: () => table((k) => engine.tableWith(k, 'col', cell[1] + 1)) }, '-', { label: 'Delete this row', danger: true, disabled: t.rows.length < 2, run: () => table((k) => engine.tableWithout(k, 'row', cell[0])) }, { label: 'Delete this column', danger: true, disabled: t.cols.length < 2, run: () => table((k) => engine.tableWithout(k, 'col', cell[1])) }]
        : [{ label: 'Delete the last row', danger: true, disabled: t.rows.length < 2, run: () => table((k) => engine.tableWithout(k, 'row', k.rows.length - 1)) }, { label: 'Delete the last column', danger: true, disabled: t.cols.length < 2, run: () => table((k) => engine.tableWithout(k, 'col', k.cols.length - 1)) }] } as any, '-' as const] : []),
      { label: 'Cut', icon: 'cut', keys: 'mod+x', disabled: !free, run: () => byCommand('cut') }, { label: 'Copy', icon: 'copy', keys: 'mod+c', run: () => byCommand('copy') }, { label: 'Duplicate', icon: 'layers', keys: 'mod+d', run: () => engine.duplicate() },
      { label: 'Copy as a picture', icon: 'image', run: async () => { try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng({ items: engine.picked(), scale: 2, paper: true }) })]); os.toast('Copied as a picture'); } catch (e) { os.fail(e, 'The browser did not allow copying a picture.'); } } }, '-',
      { label: 'To the front', icon: 'layer-up', keys: ']', disabled: !free, run: () => engine.layer('front') }, { label: 'One step forward', disabled: !free, keys: 'mod+]', run: () => engine.layer('up') }, { label: 'One step back', disabled: !free, keys: 'mod+[', run: () => engine.layer('down') }, { label: 'To the back', icon: 'layer-down', keys: '[', disabled: !free, run: () => engine.layer('back') }, '-',
      p.length > 1 && { label: 'Group', icon: 'marquee', keys: 'mod+g', run: () => engine.group() }, p.some((i) => i.g?.length) && { label: 'Ungroup', keys: 'mod+shift+g', run: () => engine.ungroup() },
      p.length > 0 && { label: 'Put a frame around', icon: 'crop', run: frameAround },
      p.every((i) => i.lock) ? { label: 'Unlock', icon: 'unlock', run: () => engine.lock(false) } : { label: 'Lock in place', icon: 'lock', run: () => engine.lock(true) }, '-',
      { label: 'Delete', icon: 'trash', danger: true, keys: 'delete', disabled: !free, run: () => engine.remove() },
    ];
  };
  const frameAround = () => { const b = engine.bounds(engine.picked().filter((i) => i.type !== 'frame')); if (!b) return; const n = engine.frames().length + 1, id = newItemId(); engine.change((put) => put({ id, type: 'frame', x: b.x - 28, y: b.y - 28, w: b.w + 56, h: b.h + 56, z: 0, title: `Frame ${n}`, fill: 'none', n })); engine.startEdit(id, undefined, { all: true }); };
  engine.onContext = (e, it) => {
    if (it) { openMenu(e, more(it.type === 'table' ? cellAt(it, engine.toBoard(engine.local(e))) : undefined)); return; }
    const at = engine.toBoard(engine.local(e));
    openMenu(e, [
      { label: 'Paste here', icon: 'paste', keys: 'mod+v', run: async () => { engine.at = at; let t = ''; try { t = await navigator.clipboard.readText(); } catch { /* use what this app remembers */ } if (lastCopy.length && (!t || t === (lastCopy.map(wordsOf).filter(Boolean).join('\n') || 'Part of a board'))) pasteItems(lastCopy); else if (t) pasteText(t); else os.toast('There is nothing to paste'); } },
      { label: 'Select everything', icon: 'marquee', keys: 'mod+a', run: () => engine.selectAll() }, '-',
      { label: 'Picture from the cabinet', icon: 'image', run: pickPicture }, { label: 'File from the cabinet', icon: 'file', run: pickCard }, '-',
      { label: 'Show everything', icon: 'fit', keys: 'shift+1', run: () => engine.fitAll() }, ...board(),
    ]);
  };
  const board = (): MenuItems => [
    { label: 'Paper', icon: 'grid', items: ([['dots', 'Dots'], ['squares', 'Squares'], ['lines', 'Lines'], ['plain', 'Plain']] as [Paper, string][]).map(([v, label]) => ({ label, checked: engine.paper === v, run: () => engine.setPaper(v) })) },
    { label: 'Line up with neighbours', checked: engine.prefs.snap, run: () => engine.setPref({ snap: !engine.prefs.snap }) }, { label: 'Hold to the grid', checked: engine.prefs.grid, run: () => engine.setPref({ grid: !engine.prefs.grid }) }, { label: 'Little map', checked: engine.prefs.map, run: () => engine.setPref({ map: !engine.prefs.map }) },
  ];

  /* ---- keys ---- */
  const step = (e: KeyboardEvent, x: number, y: number) => { if (engine.edit || engine.show || !engine.sel.size) return false; const k = e.shiftKey ? 24 : 1; engine.nudge(x * k, y * k); };
  const onBoard = () => !!root.current?.querySelector('.app-board-stage')?.contains(document.activeElement) || document.activeElement === document.body || !!document.activeElement?.classList.contains('rt-window');
  const free = (fn: () => any) => () => (engine.edit || engine.show ? false : fn());
  const flip = (by: number) => () => { if (!engine.show) return false; engine.showStep(by); };
  const arrows = (key: string, x: number, y: number, by: number) => ({ [key]: (e: KeyboardEvent) => (engine.show ? engine.showStep(by) : step(e, x, y)), [`shift+${key}`]: (e: KeyboardEvent) => step(e, x, y), [`alt+${key}`]: () => { if (engine.edit) return false; engine.walk(x ? (x > 0 ? 'e' : 'w') : y > 0 ? 's' : 'n'); } });
  useKeys(win, {
    ...Object.fromEntries(TOOLS.map((t) => [t.key, free(() => engine.setTool(t.id))])),
    ...arrows('arrowleft', -1, 0, -1), ...arrows('arrowright', 1, 0, 1), ...arrows('arrowup', 0, -1, -1), ...arrows('arrowdown', 0, 1, 1),
    'mod+z': free(() => engine.undo()), 'mod+shift+z': free(() => engine.redo()), 'mod+y': free(() => engine.redo()), 'mod+a': free(() => engine.selectAll()), 'mod+d': free(() => engine.duplicate()), 'mod+g': free(() => engine.group()), 'mod+shift+g': free(() => engine.ungroup()),
    'delete': free(() => engine.remove()), 'backspace': () => (engine.show ? engine.showStep(-1) : engine.edit ? false : engine.remove()), ']': free(() => engine.layer('front')), '[': free(() => engine.layer('back')), 'mod+]': free(() => engine.layer('up')), 'mod+[': free(() => engine.layer('down')),
    '+': free(() => engine.zoomBy(1.25)), '=': free(() => engine.zoomBy(1.25)), '-': free(() => engine.zoomBy(0.8)), '0': free(() => engine.zoomAt({ x: engine.W / 2, y: engine.H / 2 }, 1)), 'mod+0': free(() => engine.zoomAt({ x: engine.W / 2, y: engine.H / 2 }, 1)), 'mod+=': free(() => engine.zoomBy(1.25)), 'mod+-': free(() => engine.zoomBy(0.8)),
    '!': free(() => engine.fitAll()), '1': free(() => engine.fitAll()), '2': free(() => { const b = engine.bounds(engine.picked()); if (b) engine.goTo(b); }), 'mod+f': free(() => setFind((f) => f ?? '')), '?': free(() => setDialog('keys')), 'f5': () => { if (engine.frames().length) engine.startShow(); else return false; },
    'enter': () => { if (engine.show) return engine.showStep(1); const p = engine.picked(); if (engine.edit || p.length !== 1 || !onBoard()) return false; if (p[0].type === 'card') engine.onOpenCard(p[0]); else engine.startEdit(p[0].id); }, 'f2': () => { const p = engine.picked(); if (engine.edit || p.length !== 1) return false; engine.startEdit(p[0].id); },
    'tab': () => { const p = engine.picked(); if (engine.edit || engine.show || p.length !== 1 || !onBoard() || (p[0].type !== 'note' && p[0].type !== 'shape') || p[0].lock) return false; engine.beside(p[0], 'e', p[0].type === 'shape'); },
    'space': flip(1), 'pagedown': flip(1), 'pageup': flip(-1), 'escape': () => { if (document.fullscreenElement) document.exitFullscreen(); if (find !== null && !engine.edit && !engine.sel.size) { closeFind(); return; } return engine.escape() ? undefined : false; },
  });

  /* ---- finding ---- */
  const hits = useMemo(() => { const q = find?.trim().toLowerCase(); return q ? engine.list().filter((i) => wordsOf(i).toLowerCase().includes(q)).sort((a, b) => a.y - b.y || a.x - b.x) : []; }, [find, doc.value]); // eslint-disable-line react-hooks/exhaustive-deps
  const [hitAt, setHitAt] = useState(0);
  useEffect(() => { engine.found = new Set(hits.map((h) => h.id)); setHitAt(0); if (hits[0] && !engine.edit) engine.goTo(engine.boxOf(hits[0]), false); engine.wake(); }, [hits]); // eslint-disable-line react-hooks/exhaustive-deps
  const nextHit = (by: number) => { if (!hits.length) return; const n = (hitAt + by + hits.length) % hits.length; setHitAt(n); engine.select([hits[n].id]); engine.goTo(engine.boxOf(hits[n]), false); };
  const closeFind = () => { const h = hits[hitAt]; setFind(null); engine.found = new Set(); if (h && engine.items.has(h.id)) engine.select([h.id]); engine.stage?.focus({ preventScroll: true }); engine.wake(); };

  const present = () => { if (!engine.frames().length) { os.toast('A show goes from frame to frame. Draw a frame first.', { action: { label: 'Frame tool', run: () => engine.setTool('frame') } }); return; } engine.startShow(); engine.stage.focus({ preventScroll: true }); };

  if (doc.status === 'error' && !ready) return <div className="app-board"><ErrorState error={doc.error} retry={() => doc.reload()} title="This board did not open" /><div className="app-board-back"><Button icon="board" onClick={onHome}>All boards</Button></div></div>;
  if (!ready) return <div className="app-board"><Loading label="Opening the board" /></div>;
  const narrow = win.width < 620, show = engine.show, empty = engine.items.size === 0;
  const tools = narrow ? TOOLS.filter((t) => !['marker', 'frame', 'table', 'hand'].includes(t.id)) : TOOLS, rest = narrow ? TOOLS.filter((t) => ['marker', 'frame', 'table', 'hand'].includes(t.id)) : [];
  return (
    <div ref={root} className={`app-board app-board-editor${show ? ' is-show' : ''}${narrow ? ' is-narrow' : ''}`} data-frames={engine.stats.frames}>
      {show ? null : (
        <Toolbar label="Board">
          <IconButton icon="chevron-left" label="All boards" onClick={() => { if (engine.edit) engine.stopEdit(); onHome(); }} />
          {name === null ? <button type="button" className="app-board-name" title="Rename" onClick={() => setName(title)}>{title}</button>
            : <TextField label="Name of the board" value={name} onChange={setName} onEnter={rename} onBlur={rename} autoFocus onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); rename(); } }} />}
          {narrow ? null : <SaveState doc={doc} />}
          <Spacer />
          <ToolbarGroup label="Undo">
            <IconButton icon="undo" label="Undo" keys="mod+z" disabled={!engine.canUndo} onMouseDown={hold} onClick={() => engine.undo()} /><IconButton icon="redo" label="Redo" keys="mod+shift+z" disabled={!engine.canRedo} onMouseDown={hold} onClick={() => engine.redo()} />
          </ToolbarGroup>
          <ToolbarGroup label="Board">
            {narrow ? null : <IconButton icon="search" label="Find on the board" keys="mod+f" active={find !== null} onClick={() => (find === null ? setFind('') : closeFind())} />}
            <IconButton icon="sidebar-right" label="Frames and details" active={!!side} onClick={() => showSide(side ? null : 'frames')} />
            {narrow ? <IconButton icon="play" label="Show" onClick={present} /> : <Button icon="play" onClick={present}>Show</Button>}
            <Menu align="end" trigger={<IconButton icon="more" label="More for this board" />} items={[
              narrow && { label: 'Find on the board', icon: 'search', run: () => setFind('') },
              { label: 'Add a template', icon: 'plus', items: TEMPLATES.map((t) => ({ label: t.name, icon: t.icon, hint: t.hint, run: () => { const made = t.make(), b = engine.bounds(), all = engine.items.size > 0; const at = all && b ? { x: b.x + b.w + 1000, y: b.y + b.h / 2 } : engine.centre(); const out = engine.insert(made, at); const box = engine.bounds(out); if (box) engine.goTo(box); engine.select([]); } })) },
              { label: 'Picture from the cabinet', icon: 'image', run: pickPicture }, { label: 'Picture from this computer', icon: 'upload', run: upload }, { label: 'File from the cabinet', icon: 'file', run: pickCard }, '-',
              { label: 'Export as a picture', icon: 'download', run: () => setDialog('export') }, '-', ...board(), '-', { label: 'Keys and tricks', icon: 'keyboard', keys: '?', run: () => setDialog('keys') },
            ]} />
          </ToolbarGroup>
        </Toolbar>
      )}
      <div className="app-board-middle">
        <div className="app-board-area">
          <Stage engine={engine} first={doc.value!} cam={win.state.cam} onDrop={async (e) => {
            const at = engine.toBoard(engine.local(e)), own = e.dataTransfer.getData('application/x-rolltop-files'), list = [...e.dataTransfer.files], words = e.dataTransfer.getData('text/plain');
            if (own) { let i = 0; for (const n of JSON.parse(own)) { await addNode(n, { x: at.x + i * 30, y: at.y + i * 30 }); i++; } } else if (list.length) addFiles(list, at); else if (words) { engine.at = at; pasteText(words); }
          }} />
          {show ? <Show engine={engine} root={root} /> : <>
            {empty && !engine.edit && engine.tool === 'select' ? <div className="app-board-hint"><h2>An empty board</h2><p>Take a note from the tray below, or double-click anywhere and type.</p><div><Button icon="sticky-note" onClick={() => { const c = engine.centre(), id = newItemId(); engine.change((put) => put({ id, type: 'note', x: c.x - 84, y: c.y - 84, w: 168, h: 168, z: 1, text: '', fill: engine.prefs.note })); engine.startEdit(id); }}>Write a note</Button><Menu trigger={<Button iconAfter="chevron-down">Start from a template</Button>} items={TEMPLATES.map((t) => ({ label: t.name, icon: t.icon, hint: t.hint, run: () => { engine.insert(t.make(), engine.centre()); engine.select([]); engine.fitAll(); } }))} /></div></div> : null}
            <SelectionBar engine={engine} more={() => more(engine.edit?.cell)} />
            {find !== null ? <div className="app-board-bar app-board-find" role="search"><SearchField value={find} onChange={setFind} placeholder="Find on the board" autoFocus onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); nextHit(e.shiftKey ? -1 : engine.sel.has(hits[hitAt]?.id) ? 1 : 0); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFind(); } }} /><span role="status">{find.trim() ? (hits.length ? `${hitAt + 1} of ${hits.length}` : 'Nothing found') : ''}</span><IconButton icon="chevron-up" label="The one before" disabled={!hits.length} onClick={() => nextHit(-1)} /><IconButton icon="chevron-down" label="The next one" disabled={!hits.length} onClick={() => nextHit(1)} /><IconButton icon="close" label="Close the search" onClick={closeFind} /></div> : null}
            <div className="app-board-foot">
              <ToolOptions engine={engine} />
              <div className="app-board-bar app-board-tray" role="toolbar" aria-label="Tools" onMouseDown={hold}>
                {tools.map((t, i) => <span key={t.id} className={(narrow ? [1, 3] : [2, 5, 9]).includes(i) ? 'has-line' : undefined}><IconButton icon={t.icon} label={t.label} keys={t.key} tipSide="top" active={engine.tool === t.id} onClick={() => engine.setTool(engine.tool === t.id && t.id !== 'select' ? 'select' : t.id)} /></span>)}
                <Menu align="end" trigger={<IconButton icon="plus" label="More to add" tipSide="top" />} items={[...rest.map((t) => ({ label: t.label, icon: t.icon, run: () => engine.setTool(t.id) })), rest.length > 0 && '-' as const, { label: 'Picture from the cabinet', icon: 'image', run: pickPicture }, { label: 'Picture from this computer', icon: 'upload', run: upload }, { label: 'File from the cabinet', icon: 'file', run: pickCard }]} />
              </div>
            </div>
            <div className="app-board-bar app-board-zoom" role="toolbar" aria-label="Zoom" onMouseDown={hold}>
              <IconButton size="s" icon="minus" label="Smaller" tipSide="top" onClick={() => engine.zoomBy(0.8)} /><button type="button" className="app-board-percent" title="Back to 100%" onClick={() => engine.zoomAt({ x: engine.W / 2, y: engine.H / 2 }, 1)}>{Math.round(engine.cam.z * 100)}%</button><IconButton size="s" icon="plus" label="Larger" tipSide="top" onClick={() => engine.zoomBy(1.25)} /><IconButton size="s" icon="fit" label="Show everything" keys="1" tipSide="top" onClick={() => engine.fitAll()} />
            </div>
            {engine.prefs.map && !narrow && win.width > 780 && win.height > 420 && !empty ? <LittleMap engine={engine} /> : null}
          </>}
        </div>
        {side && !show ? <Side engine={engine} node={doc.node} tab={side} onTab={showSide} onClose={() => showSide(null)} onRestored={() => doc.reload()} present={present} narrow={win.width < 760} /> : null}
      </div>
      {dialog === 'export' ? <Export engine={engine} name={title} folder={doc.node?.parentId ?? undefined} onClose={() => setDialog(null)} /> : null}
      <Keys open={dialog === 'keys'} onClose={() => setDialog(null)} />
    </div>
  );
}

function Stage({ engine, first, cam, onDrop }: { engine: Engine; first: BoardDoc; cam: any; onDrop: (e: React.DragEvent) => void }) {
  const stage = useRef<HTMLDivElement>(null), base = useRef<HTMLCanvasElement>(null), over = useRef<HTMLCanvasElement>(null);
  const [words, setWords] = useState<string[]>([]);
  useLayoutEffect(() => {
    engine.adopt(first); if (cam?.z) engine.cam = cam;
    engine.mount(stage.current!, base.current!, over.current!);
    if (!cam?.z) { const b = engine.bounds(); engine.setCam(b ? engine.fitCam(b, 70, 1) : { x: -engine.W / 2, y: -engine.H / 2, z: 1 }); engine.tell(); }
    // What is on the board, in words, for screen readers. Behind the typing, never in its way.
    let t: any = 0;
    const read = () => { clearTimeout(t); t = setTimeout(() => setWords(engine.list().slice(0, 300).map(Engine.say)), 900); };
    read(); const off = engine.subscribe(read), away = live.on('resync', () => engine.repaint());
    return () => { off(); away(); clearTimeout(t); engine.unmount(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={stage} className="app-board-stage" tabIndex={0} role="application" aria-label="Board" aria-describedby={undefined} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }} onDrop={(e) => { e.preventDefault(); onDrop(e); }}>
      <canvas ref={base} /><canvas ref={over} />
      <Typing engine={engine} />
      <ul className="app-board-words" aria-label="On the board">{words.map((w, i) => <li key={i}>{w}</li>)}</ul>
    </div>
  );
}

function LittleMap({ engine }: { engine: Engine }) {
  const ref = useRef<HTMLCanvasElement>(null), at = useRef({ x: 0, y: 0, z: 1 });
  useEffect(() => {
    let last = 0, late: any = 0;
    const draw = () => {
      last = performance.now();
      const el = ref.current, c = el?.getContext('2d'); if (!el || !c) return;
      const W = el.clientWidth, H = el.clientHeight, d = 2, v = engine.view(), b = union([engine.bounds() ?? v, v])!, z = Math.min((W - 10) / b.w, (H - 10) / b.h), ox = W / 2 - (b.x + b.w / 2) * z, oy = H / 2 - (b.y + b.h / 2) * z;
      if (el.width !== W * d) { el.width = W * d; el.height = H * d; }
      at.current = { x: ox, y: oy, z };
      c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, W, H); const { look } = engine;
      for (const i of engine.list()) {
        if (i.type === 'link') { const p = engine.way(i).pts; c.strokeStyle = look.ink2; c.globalAlpha = 0.5; c.lineWidth = 0.8; c.beginPath(); c.moveTo(ox + p[0].x * z, oy + p[0].y * z); c.lineTo(ox + p[p.length - 1].x * z, oy + p[p.length - 1].y * z); c.stroke(); c.globalAlpha = 1; continue; }
        const x = ox + i.x * z, y = oy + i.y * z, w = Math.max(1.5, i.w * z), h = Math.max(1.5, i.h * z);
        if (i.type === 'frame' || (i.type === 'shape' && i.fill === 'none')) { c.strokeStyle = look.ink2; c.globalAlpha = 0.6; c.lineWidth = 1; c.strokeRect(x, y, w, h); c.globalAlpha = 1; continue; }
        c.fillStyle = i.type === 'note' || i.type === 'shape' ? paint(i.fill, look) : i.type === 'ink' ? paint(i.line, look) : look.ink2; c.globalAlpha = i.type === 'text' || i.type === 'ink' ? 0.45 : 0.95; c.fillRect(x, y, w, h); c.globalAlpha = 1;
      }
      c.strokeStyle = look.accent; c.lineWidth = 1.5; c.strokeRect(ox + v.x * z, oy + v.y * z, v.w * z, v.h * z);
    };
    // Ten times a second is plenty for a map.
    const off = engine.onFrame(() => { clearTimeout(late); if (performance.now() - last > 100) draw(); else late = setTimeout(draw, 110); });
    return () => { off(); clearTimeout(late); };
  }, [engine]);
  const go = (e: React.PointerEvent) => { if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId); else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = e.currentTarget.getBoundingClientRect(), m = at.current, x = (e.clientX - r.left - m.x) / m.z, y = (e.clientY - r.top - m.y) / m.z; engine.setCam({ x: x - engine.W / 2 / engine.cam.z, y: y - engine.H / 2 / engine.cam.z, z: engine.cam.z }); };
  return <canvas ref={ref} className="app-board-bar app-board-map" role="img" aria-label="Little map: click to go there" onPointerDown={go} onPointerMove={go} />;
}

function Show({ engine, root }: { engine: Engine; root: React.RefObject<HTMLDivElement | null> }) {
  const all = engine.frames(), at = engine.show!.at;
  const full = () => { if (document.fullscreenElement) document.exitFullscreen(); else root.current?.requestFullscreen?.().catch(() => os.toast('The browser did not allow the full screen')); };
  return (
    <div className="app-board-showbar" role="toolbar" aria-label="Show">
      <IconButton icon="chevron-left" label="Back" disabled={at === 0} tipSide="top" onClick={() => engine.showStep(-1)} /><span role="status"><b>{all[at]?.title}</b> {at + 1} of {all.length}</span><IconButton icon="chevron-right" label="Next" tipSide="top" onClick={() => engine.showStep(1)} />
      <IconButton icon="fullscreen" label="Full screen" tipSide="top" onClick={full} /><Button size="s" variant="quiet" onClick={() => { if (document.fullscreenElement) document.exitFullscreen(); engine.stopShow(); engine.stage.focus({ preventScroll: true }); }}>End the show</Button>
    </div>
  );
}

function Export({ engine, name, folder, onClose }: { engine: Engine; name: string; folder?: string; onClose: () => void }) {
  const frames = engine.frames(), chosen = engine.picked();
  const [what, setWhat] = useState(chosen.length ? 'sel' : 'all'), [kind, setKind] = useState<'png' | 'svg'>('png'), [scale, setScale] = useState(2), [paper, setPaper] = useState(true), [busy, setBusy] = useState<'' | 'save' | 'load'>('');
  const frame = frames.find((f) => f.id === what), file = `${(frame ? `${name}, ${frame.title}` : name).replace(/[\\/:*?"<>|]/g, ' ')}.${kind}`;
  const make = async () => { const ask = { items: what === 'sel' ? chosen : [...engine.items.values()], box: frame ? straightBox(frame) : undefined, bare: !!frame, scale: kind === 'svg' ? 1 : scale, paper }; return kind === 'png' ? toPng(ask) : new Blob([await toSvg(ask)], { type: 'image/svg+xml' }); };
  const run = async (where: 'save' | 'load') => {
    setBusy(where);
    try {
      if (where === 'load') { download(file, await make()); onClose(); return; }
      const to = await os.pickSave({ title: 'Save the picture', name: stem(file), ending: `.${kind}`, folder });
      if (to) { const n = await files.create(to.parentId, ending(to.name) ? to.name : `${to.name}.${kind}`, await make()); os.toast(`Saved ${n.name}`, { action: { label: 'Open', run: () => os.openFile(n) } }); onClose(); }
    } catch (e) { os.fail(e, 'The picture could not be made.'); } finally { setBusy(''); }
  };
  return (
    <Dialog open onClose={onClose} title="Export as a picture" actions={<><Button icon="download" busy={busy === 'load'} disabled={!engine.items.size} onClick={() => run('load')}>Download</Button><Button variant="primary" icon="drive" busy={busy === 'save'} disabled={!engine.items.size} onClick={() => run('save')}>Save to the cabinet</Button></>}>
      <div className="app-board-form">
        <Select label="What" value={what} onChange={setWhat} options={[{ value: 'all', label: 'The whole board' }, ...(chosen.length ? [{ value: 'sel', label: chosen.length === 1 ? 'The selected thing' : `The ${chosen.length} selected things` }] : []), ...frames.map((f) => ({ value: f.id, label: `Frame: ${f.title || 'without a name'}` }))]} />
        <Segmented label="Kind" value={kind} onChange={setKind} options={[{ value: 'png', label: 'PNG picture' }, { value: 'svg', label: 'SVG drawing' }]} />
        {kind === 'png' ? <Segmented label="Size" value={scale} onChange={setScale} options={[{ value: 1, label: 'Normal' }, { value: 2, label: 'Double' }, { value: 4, label: 'Four times' }]} /> : <p className="rk-hint">Stays sharp at any size and can be opened in drawing programs.</p>}
        <Toggle label="With the paper behind it" checked={paper} onChange={setPaper} />
      </div>
    </Dialog>
  );
}

function Keys({ open, onClose }: { open: boolean; onClose: () => void }) {
  const row = (k: string[], t: string) => <tr key={t}><td>{k.map((x) => <Kbd key={x} keys={x.includes('+') || x.length === 1 ? x : undefined}>{x}</Kbd>)}</td><td>{t}</td></tr>;
  return (
    <Dialog open={open} onClose={onClose} title="Keys and tricks" width={560}>
      <table className="app-board-keys"><tbody>
        {TOOLS.map((t) => row([t.key], t.label))}
        {row(['Tab'], 'On a note: another note beside it. On a shape: the next shape, connected')}
        {row(['Enter'], 'Type on the selected thing')}{row(['Escape'], 'Finish typing. What you typed stays')}
        {row(['Space'], 'Hold it and drag to move the board')}{row([`${modKey} and wheel`], 'Zoom where the pointer is')}{row(['1'], 'Show everything')}{row(['2'], 'Show the selection')}{row(['0'], 'Back to 100%')}
        {row(['Alt and drag'], 'Drag a copy')}{row(['Shift and drag'], 'Keep to one direction, or keep the proportions')}{row([`${modKey} and drag`], 'Do not line up with neighbours')}{row(['Alt and arrows'], 'Go to the next thing in that direction')}{row(['Arrows'], 'Move a little, with Shift a lot')}
        {row(['mod+d'], 'Duplicate')}{row(['mod+g'], 'Group')}{row(['mod+f'], 'Find on the board')}
      </tbody></table>
    </Dialog>
  );
}
export { clamp };
