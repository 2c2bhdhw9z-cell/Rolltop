import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, cx, EmptyState, ErrorState, Icon, IconButton, Loading, Menu, openMenu, Progress, SearchField, Segmented, Split, SplitButton, Tag, type MenuItems } from '@rt/kit';
import { files, formatSize, os, plural, useFolder, useKeys, useLive, useSetting, type AppProps, type FileNode } from '@rt/sdk';
import { Crumbs, placeName } from './Crumbs';
import { Details } from './Details';
import { isFolder, KINDS, kindOf, listTagged, sortNodes, tagOf, trail, useTree, type At, type Kind, type SortBy, type ViewMode } from './lib';
import { Look } from './Look';
import * as ops from './ops';
import { Pane, type ColumnId } from './Pane';
import { Places, useStorage } from './Places';
import { Usage } from './Usage';
import './style.css';

type Found = { items: FileNode[]; loading: boolean; error: any; reload: () => void };
/** Lately, starred, tags, the Trash and search results: lists that are not one folder. */
function useOther(ask: string | null, get: () => Promise<FileNode[]>): Found {
  const [s, set] = useState<{ key: string | null; items: FileNode[]; loading: boolean; error: any }>({ key: null, items: [], loading: true, error: null }); const fn = useRef(get); fn.current = get; const run = useRef(0); const t = useRef<any>(0); const cur = useRef(ask); cur.current = ask;
  const reload = useCallback(async () => { const my = ++run.current; const key = cur.current; if (key === null) return; try { const items = await fn.current(); if (my === run.current) set({ key, items, loading: false, error: null }); } catch (error) { if (my === run.current) set({ key, items: [], loading: false, error }); } }, []);
  useEffect(() => { clearTimeout(t.current); if (ask === null) return; t.current = setTimeout(reload, ask.startsWith('?') ? 160 : 0); return () => clearTimeout(t.current); }, [ask, reload]);
  const again = () => { if (cur.current === null) return; clearTimeout(t.current); t.current = setTimeout(reload, 120); }; useLive('files', again); useLive('resync', again);
  return { items: s.items, loading: s.loading || s.key?.[0] !== ask?.[0] || (s.key !== ask && ask?.[0] !== '?'), error: s.error, reload };
}

export default function Files({ win, args }: AppProps) {
  const tree = useTree(); const argKey = JSON.stringify(args || {}); const st = win.state;
  const [at, setAt] = useState<At>(() => (st.for === argKey && st.at) || args?.folderId || 'root');
  const [back, setBack] = useState<At[]>([]); const [fwd, setFwd] = useState<At[]>([]);
  const [viewPref, setViewPref] = useSetting<ViewMode>('files.view', 'list'); const [mode, setMode] = useState<ViewMode>(st.view || viewPref);
  const [sorts, setSort] = useSetting<SortBy>('files.sort', { key: 'name', dir: 'asc' }); const [trashSort, setTrashSort] = useState<SortBy>({ key: 'trashedAt', dir: 'desc' }); const [lateSort, setLateSort] = useState<SortBy>({ key: 'modifiedAt', dir: 'desc' });
  const [q, setQ] = useState<string>(st.for === argKey ? st.q || '' : ''); const [here, setHere] = useState(false); const [kinds, setKinds] = useState<Kind[]>([]);
  const [sel, setSel] = useState<string[]>([]); const [reveal, setReveal] = useState<{ id: string; n: number } | null>(null); const [renaming, setRenaming] = useState<string | null>(null);
  const [typing, setTyping] = useState(false); const [look, setLook] = useState(false); const [details, setDetails] = useSetting('files.details', true); const [over, setOver] = useState(false); const [usageOpen, setUsageOpen] = useState(false);
  const [tile, setTile] = useSetting('files.tile', 116); const clip = ops.useClip(); const ups = ops.useUploads(); const { usage, trashCount } = useStorage(); const root = useRef<HTMLDivElement>(null);
  const search = q.trim(); const folderOn = isFolder(at); const inTrash = at === ':trash' && !search;
  const folder = useFolder(folderOn ? at : null);
  const other = useOther(search ? `?${here ? at : ''}?${search}` : folderOn ? null : at, () => (search ? files.search(search, 300, here && folderOn ? at : undefined) : at === ':recent' ? files.recent(100) : at === ':starred' ? files.starred() : at === ':trash' ? files.trashed() : listTagged(tagOf(at) || '')));
  const right = folderOn && !!folder.folder && (at === 'root' ? !folder.folder.parentId : folder.folder.id === at);
  const src: Found = search || !folderOn ? other : { ...folder, loading: folder.loading && !right, items: right ? folder.items : [] };
  const sort = inTrash ? trashSort : search ? null : at === ':recent' ? lateSort : sorts; const onSort = inTrash ? setTrashSort : at === ':recent' ? setLateSort : (s: SortBy) => setSort(s);
  const items = useMemo(() => { const l = kinds.length ? src.items.filter((n) => kinds.includes(kindOf(n))) : src.items; return sort ? sortNodes(l, sort) : l; }, [src.items, kinds, sort?.key, sort?.dir]); // eslint-disable-line react-hooks/exhaustive-deps
  const selSet = useMemo(() => new Set(sel), [sel]); const chosen = useMemo(() => items.filter((n) => selSet.has(n.id)), [items, selSet]);
  const cut = useMemo(() => new Set(clip?.cut ? clip.nodes.map((n) => n.id) : []), [clip]);
  const target = folderOn && !search ? (folder.folder && right ? folder.folder.id : null) : null; const view: ViewMode = mode === 'columns' && (search || !folderOn || win.width < 620) ? 'list' : mode;
  const wide = win.width >= 860; const showDetails = wide ? details : over; const focusPane = () => setTimeout(() => root.current?.querySelector<HTMLElement>('.fi-pane.is-main')?.focus({ preventScroll: true }));

  // ---- going places
  const want = useRef<string | null>(null);
  const norm = (a: At) => (tree.root && a === tree.root.id ? 'root' : a);
  const show = (id: string) => { setSel([id]); setReveal((r) => ({ id, n: (r?.n || 0) + 1 })); };
  const enter = (a: At, select?: string) => { setAt(a); setQ(''); setRenaming(null); setTyping(false); setKinds([]); if (select) show(select); else { setSel([]); setReveal(null); } };
  const go = (to: At, select?: string) => { const a = norm(to); if (a === at) { setQ(''); setTyping(false); if (select) show(select); return; } setBack((b) => [...b.slice(-49), at]); setFwd([]); enter(a, select); focusPane(); };
  const goBack = () => { if (!back.length) return; const a = back[back.length - 1]; setBack(back.slice(0, -1)); setFwd([at, ...fwd]); enter(a, folderOn ? at : undefined); focusPane(); };
  const goFwd = () => { if (!fwd.length) return; const a = fwd[0]; setFwd(fwd.slice(1)); setBack([...back, at]); enter(a); focusPane(); };
  const up = folderOn && at !== 'root' ? norm(tree.byId.get(at)?.parentId || folder.folder?.parentId || 'root') : null; const goUp = () => { if (up) go(up, at); };
  const goTo = (n: FileNode) => (n.kind === 'folder' ? go(n.id) : go(n.parentId || 'root', n.id));
  const open = (n: FileNode, far = false) => {
    if (n.trashedAt) { os.toast(`“${n.name}” is in the Trash`, { action: { label: 'Put it back', run: () => ops.restore([n]) } }); return; }
    if (n.kind === 'folder') { if (far) os.open('files', { folderId: n.id }); else go(n.id); return; }
    if (os.appFor(n)) os.openFile(n); else { show(n.id); setLook(true); }
  };
  useEffect(() => { // what the opener asked for
    if (st.for === argKey) return; win.setState({ for: argKey }); const a = args || {};
    if (a.selectId) files.get(a.selectId).then((n) => { if (n.trashedAt) { go(':trash', n.id); return; } setAt(norm(n.parentId || 'root')); setQ(''); show(n.id); if (a.preview) setLook(true); }).catch(() => os.toast('That file is not in the cabinet any more', { tone: 'bad' }));
    else if (a.folderId) go(a.folderId); else if (a.place) go(a.place); else if (a.search) setQ(String(a.search));
  }, [argKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { win.setState({ at, view: mode, q: search ? q : '' }); }, [at, mode, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = search ? `Search: ${search}` : placeName(at, tree); useEffect(() => { win.setTitle(title); }, [title]); // eslint-disable-line react-hooks/exhaustive-deps
  // The folder that is shown was thrown away somewhere else: step out of it.
  useEffect(() => { if (folderOn && right && folder.folder?.trashedAt) { const p = folder.folder.parentId; enter(p && tree.byId.has(p) ? norm(p) : 'root'); } }, [folder.folder?.trashedAt, right]); // eslint-disable-line react-hooks/exhaustive-deps
  const changeMode = (m: ViewMode) => { setMode(m); setViewPref(m); focusPane(); };

  // ---- doing things
  const making = useRef(false);
  const makeFolder = async (parent = target) => { if (!parent || making.current) return; making.current = true; setTimeout(() => { making.current = false; }, 600); (document.activeElement as HTMLElement | null)?.blur?.(); const n = await ops.newFolder(parent, parent === target ? items.map((i) => i.name) : (tree.kids.get(parent) || []).map((k) => k.name)); if (!n) return; if (parent !== target) { go(parent, n.id); } folder.reload(); want.current = n.id; };
  const makeFile = async (name: string, data = '') => { if (!target) return; const n = await ops.newFile(target, name, data); if (n) { folder.reload(); want.current = n.id; } };
  useEffect(() => { if (want.current && items.some((n) => n.id === want.current)) { const id = want.current; want.current = null; show(id); setRenaming(id); } }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const draft = useRef(''); useEffect(() => { if (!renaming) return; return () => { draft.current = ''; }; }, [renaming]);
  const doRename = async (n: FileNode, name: string | null) => {
    setRenaming(null); focusPane(); if (name === null) return;
    if (name[0] === '\u0000') { const typed = name.slice(1).trim(); if (typed && typed !== n.name && typed !== draft.current.trim()) os.toast(`Still called “${n.name}”`, { action: { label: `Use “${typed.length > 24 ? `${typed.slice(0, 22)}…` : typed}”`, run: () => ops.rename(n, typed) } }); return; }
    if (await ops.rename(n, name)) { draft.current = ''; src.reload(); } else { draft.current = name; setRenaming(n.id); } // the typed name stays to be corrected
  };
  const doTrash = (nodes: FileNode[]) => { const i = items.findIndex((n) => n.id === nodes[nodes.length - 1]?.id); const next = items.slice(i + 1).concat(items.slice(0, Math.max(0, i)).reverse()).find((n) => !nodes.some((x) => x.id === n.id)); ops.trash(nodes); if (next && look) show(next.id); else { setSel([]); setLook(false); } };
  const pasteHere = async (to = target) => { if (!to) { os.toast('Open a folder first, then paste into it'); return; } const r = await ops.paste(to); if (r.length && to === target) { setSel(r.map((n) => n.id)); setReveal((x) => ({ id: r[0].id, n: (x?.n || 0) + 1 })); } };
  const pickFolder = async (nodes: FileNode[], copy: boolean) => { const f = await os.pickFile({ kind: 'folder', title: copy ? `Copy ${ops.say(nodes)} to` : `Move ${ops.say(nodes)} to`, action: copy ? 'Copy here' : 'Move here' }); if (f) await (copy ? ops.copyTo : ops.move)(nodes, f.id); };
  const duplicate = async (nodes: FileNode[]) => { for (const p of new Set(nodes.map((n) => n.parentId))) { const r = await ops.copyTo(nodes.filter((n) => n.parentId === p), p!); if (r.length && p === target) { setSel(r.map((n) => n.id)); setReveal((x) => ({ id: r[0].id, n: (x?.n || 0) + 1 })); } } };
  const unzip = async (n: FileNode) => { const d = await ops.unzip(n); if (d && n.parentId === target) { folder.reload(); show(d.id); } };
  const askTag = async (nodes: FileNode[]) => { const t = await os.prompt({ title: `Tag ${ops.say(nodes)}`, label: 'Tag', placeholder: 'For example: tax', action: 'Add tag' }); if (t) ops.setTags(nodes, (x) => [...x, t]); };

  const newItems = (): MenuItems => [
    { label: 'Folder', icon: 'folder-plus', keys: 'mod+shift+f', run: () => makeFolder() }, '-', { label: 'Text file', icon: 'file-text', run: () => makeFile('New text.txt') }, { label: 'Markdown file', icon: 'file-text', run: () => makeFile('New note.md') }, { label: 'Table (CSV)', icon: 'file-sheet', run: () => makeFile('New table.csv', 'Name,Value\n') }, '-',
    ...os.apps().filter((a) => a.creates && a.opens?.length && a.id !== 'files').map((a) => ({ label: a.creates!.label, icon: a.icon, hint: `in ${a.name}`, run: () => os.open(a.id, { ...a.creates!.args, ...(target ? { folderId: target } : {}) }) })),
  ];
  const itemMenu = (nodes: FileNode[]): MenuItems => {
    const one = nodes.length === 1 ? nodes[0] : null; if (!nodes.length) return blankMenu();
    if (nodes[0].trashedAt) return [{ label: 'Put back', icon: 'restore', run: () => ops.restore(nodes) }, { label: 'Delete for good', icon: 'trash', danger: true, run: () => ops.destroy(nodes) }];
    const apps = one && one.kind === 'file' ? os.appsFor(one) : []; const allStarred = nodes.every((n) => n.starred);
    return [
      one && { label: 'Open', icon: one.kind === 'folder' ? 'folder-open' : apps[0]?.icon || 'eye', keys: 'enter', run: () => open(one) }, one?.kind === 'folder' && { label: 'Open in a new window', icon: 'windows', run: () => open(one, true) }, apps.length > 1 && { label: 'Open with', icon: 'external', items: apps.map((a) => ({ label: a.name, icon: a.icon, run: () => os.openFile(one!, a.id) })) },
      { label: 'Quick look', icon: 'eye', keys: 'space', run: () => { if (one) show(one.id); setLook(true); } }, (search || !folderOn) && one && { label: 'Show in its folder', icon: 'folder', run: () => go(one.parentId || 'root', one.id) }, '-',
      one && { label: 'Rename', icon: 'pencil', keys: 'f2', run: () => setRenaming(one.id) }, { label: 'Duplicate', icon: 'copy', keys: 'mod+d', run: () => duplicate(nodes) }, { label: 'Move to…', icon: 'move-to', run: () => pickFolder(nodes, false) }, { label: 'Copy to…', icon: 'folder', run: () => pickFolder(nodes, true) }, '-',
      { label: 'Cut', icon: 'cut', keys: 'mod+x', run: () => ops.toClip(nodes, true) }, { label: 'Copy', icon: 'copy', keys: 'mod+c', run: () => ops.toClip(nodes, false) }, one?.kind === 'folder' && !!clip && { label: `Paste into “${one.name}”`, icon: 'paste', run: () => pasteHere(one.id) }, one && { label: 'Copy the path', icon: 'link', run: () => { os.copy(one.path); os.toast('Path copied'); } }, '-',
      { label: allStarred ? 'Remove the star' : 'Star', icon: allStarred ? 'star-filled' : 'star', run: () => ops.star(nodes, !allStarred) }, { label: 'Add a tag…', icon: 'tag', run: () => askTag(nodes) }, '-',
      { label: one?.kind === 'file' ? 'Download' : 'Download as zip', icon: 'download', run: () => ops.download(nodes) }, one && /\.zip$/i.test(one.name) && { label: 'Unpack here', icon: 'file-zip', run: () => unzip(one) }, one && { label: 'Details', icon: 'info', keys: 'mod+i', run: () => { show(one.id); if (wide) setDetails(true); else setOver(true); } }, '-',
      { label: 'Move to the Trash', icon: 'trash', danger: true, keys: 'delete', run: () => doTrash(nodes) },
    ];
  };
  const sortItems = (): MenuItems => (['name', 'modifiedAt', 'size', 'kind'] as const).map((k) => ({ label: { name: 'Name', modifiedAt: 'Last changed', size: 'Size', kind: 'Kind' }[k], checked: sort?.key === k, run: () => onSort({ key: k, dir: sort?.key === k ? (sort.dir === 'asc' ? 'desc' : 'asc') : k === 'name' || k === 'kind' ? 'asc' : 'desc' }) }));
  const blankMenu = (): MenuItems => (inTrash ? [{ label: 'Empty the Trash', icon: 'trash', danger: true, disabled: !items.length, run: () => ops.emptyTrash(trashCount) }] : [
    target && { label: 'New', icon: 'plus', items: newItems() }, target && { label: 'Paste', icon: 'paste', keys: 'mod+v', disabled: !clip, run: () => pasteHere() }, target && { label: 'Upload files', icon: 'upload', run: () => ops.askFiles(target) }, target && { label: 'Upload a folder', icon: 'folder-plus', run: () => ops.askFiles(target, true) }, '-',
    { label: 'Choose everything', icon: 'select', keys: 'mod+a', disabled: !items.length, run: () => setSel(items.map((n) => n.id)) }, !search && { label: 'Sort by', icon: 'sort', items: sortItems() }, { label: 'Undo the last step', icon: 'undo', keys: 'mod+z', disabled: !ops.canUndo(), run: ops.undo }, '-',
    target && { label: at === 'root' ? 'Download everything as zip' : 'Download this folder as zip', icon: 'download', run: () => ops.download([folder.folder!]) }, target && { label: 'Open in a new window', icon: 'windows', run: () => os.open('files', { folderId: target }) }]);
  const treeMenu = (e: any, n: FileNode) => openMenu(e, [{ label: 'Open', icon: 'folder-open', run: () => go(n.id) }, { label: 'Open in a new window', icon: 'windows', run: () => os.open('files', { folderId: n.id }) }, { label: 'New folder inside', icon: 'folder-plus', run: () => makeFolder(n.id) }, '-',
    { label: 'Rename', icon: 'pencil', run: async () => { const v = await os.prompt({ title: `Rename “${n.name}”`, label: 'Name', value: n.name, action: 'Rename' }); if (v) ops.rename(n, v); } }, !!clip && { label: 'Paste into it', icon: 'paste', run: () => pasteHere(n.id) }, { label: 'Download as zip', icon: 'download', run: () => ops.download([n]) }, '-', { label: 'Move to the Trash', icon: 'trash', danger: true, run: () => ops.trash([n]) }]);

  const live = (fn: () => void) => () => { if (look) return false; fn(); }; const some = (fn: (n: FileNode[]) => void) => live(() => { if (chosen.length && !inTrash) fn(chosen); });
  useKeys(win, {
    f2: some((c) => { if (c.length === 1) setRenaming(c[0].id); }), delete: live(() => { if (chosen.length) { if (inTrash) ops.destroy(chosen); else doTrash(chosen); } }), 'mod+backspace': some(doTrash), 'mod+x': some((c) => ops.toClip(c, true)), 'mod+c': () => { if (look || !chosen.length || inTrash || String(getSelection())) return false; ops.toClip(chosen, false); },
    'mod+d': some(duplicate), 'mod+shift+f': live(() => makeFolder()), 'mod+f': live(() => root.current?.querySelector<HTMLInputElement>('.fi-search input')?.focus()), '/': live(() => root.current?.querySelector<HTMLInputElement>('.fi-search input')?.focus()), 'mod+l': live(() => setTyping(true)), 'mod+i': live(() => (wide ? setDetails(!details) : setOver(!over))),
    'alt+arrowleft': live(goBack), 'alt+arrowright': live(goFwd), 'alt+arrowup': live(goUp), backspace: live(goUp), 'mod+z': (e) => { if ((e.target as HTMLElement).closest('input,textarea') || look) return false; ops.undo(); }, 'mod+1': live(() => changeMode('list')), 'mod+2': live(() => changeMode('grid')), 'mod+3': live(() => changeMode('columns')),
    escape: (e) => { if (look || (e.target as HTMLElement).closest('input,textarea')) return false; if (over) setOver(false); else if (sel.length) setSel([]); else if (clip?.cut) ops.dropClip(); else return false; },
  });
  const paste = useRef(pasteHere); paste.current = pasteHere; const focused = useRef(win.focused); focused.current = win.focused; const landing = useRef(target); landing.current = target;
  useEffect(() => { // Ctrl+V: files from the computer first, otherwise what was cut or copied here
    const h = (e: ClipboardEvent) => { if (!focused.current || document.querySelector('.rt-veil') || (e.target as HTMLElement).closest?.('input,textarea,[contenteditable=true]')) return; const l = [...(e.clipboardData?.files || [])]; e.preventDefault(); if (l.length) { if (landing.current) ops.upload(landing.current, l.map((file) => ({ path: [/^image\.png$/.test(file.name) ? `Pasted picture ${new Date().toLocaleDateString('sv')}.png` : file.name], file }))); else os.toast('Open a folder first, then paste into it'); } else paste.current(); };
    document.addEventListener('paste', h); return () => document.removeEventListener('paste', h);
  }, []);

  const bytes = chosen.reduce((n, x) => n + (x.kind === 'file' ? x.size : 0), 0); const columns: ColumnId[] = inTrash ? ['name', 'in', 'trashedAt', 'size'] : search || !folderOn ? ['name', 'in', 'modifiedAt', 'size'] : ['name', 'modifiedAt', 'size', 'kind'];
  const empty = kinds.length && src.items.length ? <EmptyState icon="filter" title="Nothing of that kind here" body={`${plural(src.items.length, 'item')} hidden by the filter.`} action={<Button onClick={() => setKinds([])}>Show everything</Button>} />
    : search ? <EmptyState icon="search" title={`Nothing found for “${search}”`} body={here ? 'Only this folder was searched.' : 'Names and the text inside files were searched.'} action={here ? <Button onClick={() => setHere(false)}>Search the whole cabinet</Button> : undefined} />
    : inTrash ? <EmptyState icon="trash" title="The Trash is empty" body="What you throw away waits here until you empty it." />
    : at === ':recent' ? <EmptyState icon="clock" title="Nothing yet" body="Files you make or change show up here, the newest first." />
    : at === ':starred' ? <EmptyState icon="star" title="No stars yet" body="Star the files and folders you need often. Right-click one and choose Star, or drag it onto Starred." />
    : tagOf(at) !== null ? <EmptyState icon="tag" title="Nothing has this tag any more" action={<Button onClick={() => go('root')}>Go to the cabinet</Button>} />
    : <EmptyState icon="folder-open" title={at === 'root' ? 'Your cabinet is empty' : 'This folder is empty'} body="Drop files here from your computer, or make something new." action={<><Button variant="primary" icon="upload" onClick={() => ops.askFiles(target!)}>Upload files</Button><Button icon="folder-plus" onClick={() => makeFolder()}>New folder</Button></>} />;
  const pane = (extra = {}) => <Pane key={`${at}|${view}`} className="is-main" label={title} items={items} mode={view === 'columns' ? 'column' : view} columns={columns} sort={sort || undefined} onSort={search ? undefined : onSort} sel={selSet} onSel={setSel} onOpen={open} onLook={() => setLook(true)} renaming={renaming} draft={draft.current} onRename={doRename} cut={cut} reveal={reveal} folderId={target} tile={tile}
    onDropped={(n) => { setSel(n.map((x) => x.id)); }} onMenu={(e, n) => openMenu(e, itemMenu(n))} autoFocus={win.focused && !typing && !(document.activeElement as HTMLElement)?.matches?.('input')} empty={empty} {...extra} />;
  const body = src.error ? <ErrorState title={src.error.status === 404 ? 'This folder is not there any more' : undefined} error={src.error.status === 404 ? 'It may have been moved or thrown away.' : src.error} retry={src.error.status === 404 ? () => go('root') : src.reload} /> : src.loading && !src.items.length ? <Loading /> : view === 'columns' ? <Columns at={at} go={go} open={open} pane={pane} chosen={chosen} menu={(e, n) => openMenu(e, itemMenu(n))} /> : pane();
  const waiting = ups.filter((u) => u.state === 'waiting' || u.state === 'going').length;
  return (
    <div ref={root} className={cx('app-files', win.width < 620 && 'is-narrow')}>
      <Split sideWidth={210} collapseBelow={620} sideLabel="Places" bar={false} resizable side={<Places at={search ? '' : at} go={(a) => go(a)} menuFor={treeMenu} trashCount={trashCount} usage={usage} onUsage={() => setUsageOpen(true)} />} main={
        <div className="fi-main">
          <div className="fi-bar" role="toolbar" aria-label="Files">
            <SplitButton label="Places" /><IconButton icon="arrow-left" label="Back" keys="alt+left" disabled={!back.length} onClick={goBack} />{win.width >= 620 ? <IconButton icon="arrow-right" label="Forward" keys="alt+right" disabled={!fwd.length} onClick={goFwd} /> : null}<IconButton icon="arrow-up" label="Up one folder" keys="alt+up" disabled={!up} onClick={goUp} />
            <Crumbs at={at} go={go} goTo={goTo} typing={typing} setTyping={setTyping} />
            <SearchField className="fi-search" value={q} onChange={(t) => { setQ(t); setSel([]); setLook(false); }} placeholder="Search names and text" onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'Enter') { e.preventDefault(); if (items.length) { if (!chosen.length) show(items[0].id); focusPane(); } } }} />
          </div>
          <div className="fi-bar is-second">
            {inTrash ? <Button size="s" icon="trash" disabled={!trashCount} onClick={() => ops.emptyTrash(trashCount)}>Empty the Trash</Button> : <><Menu trigger={<Button size="s" variant="primary" icon="plus" iconAfter="chevron-down" disabled={!target}>New</Button>} items={newItems} /><Menu trigger={win.width < 480 ? <IconButton icon="upload" label="Upload" disabled={!target} /> : <Button size="s" icon="upload" disabled={!target}>Upload</Button>} items={() => [{ label: 'Files', icon: 'file', run: () => ops.askFiles(target!) }, { label: 'A whole folder', icon: 'folder', run: () => ops.askFiles(target!, true) }]} /></>}
            {search && folderOn && at !== 'root' ? <Segmented label="Where to search" value={here ? 'here' : 'all'} onChange={(v) => setHere(v === 'here')} options={[{ value: 'all', label: 'Everywhere' }, { value: 'here', label: `In ${placeName(at, tree)}` }]} /> : null}
            {kinds.map((k) => <Tag key={k} onRemove={() => setKinds(kinds.filter((x) => x !== k))}>{KINDS.find((x) => x.id === k)!.label}</Tag>)}
            <span className="fi-grow" />
            <Menu align="end" trigger={<IconButton icon="filter" label="Filter by kind" active={kinds.length > 0} />} items={() => [...KINDS.map((k) => ({ label: k.label, icon: k.icon, checked: kinds.includes(k.id), run: () => setKinds(kinds.includes(k.id) ? kinds.filter((x) => x !== k.id) : [...kinds, k.id]) })), '-', { label: 'Show everything', disabled: !kinds.length, run: () => setKinds([]) }]} />
            <Menu align="end" trigger={<IconButton icon="sort" label="Sort" disabled={!sort} />} items={() => [...sortItems(), '-', { label: 'Upwards', icon: 'arrow-up', checked: sort?.dir === 'asc', run: () => sort && onSort({ ...sort, dir: 'asc' }) }, { label: 'Downwards', icon: 'arrow-down', checked: sort?.dir === 'desc', run: () => sort && onSort({ ...sort, dir: 'desc' }) }]} />
            {win.width < 480 ? <IconButton icon={view === 'grid' ? 'rows' : 'grid'} label={view === 'grid' ? 'Show as a list' : 'Show as a grid'} onClick={() => changeMode(view === 'grid' ? 'list' : 'grid')} /> : <Segmented label="View" iconOnly value={view} onChange={changeMode} options={[{ value: 'list', label: 'List', icon: 'rows' }, { value: 'grid', label: 'Grid', icon: 'grid' }, ...(win.width >= 620 ? [{ value: 'columns' as const, label: 'Columns', icon: 'columns', disabled: !folderOn || !!search }] : [])]} />}
            <IconButton icon="sidebar-right" label="Details" keys="mod+i" active={showDetails} onClick={() => (wide ? setDetails(!details) : setOver(!over))} />
          </div>
          <div className="fi-body">
            <div className="fi-stage">{body}</div>
            {showDetails ? <><div className={cx('fi-veil', wide && 'is-off')} onClick={() => setOver(false)} /><aside className={cx('fi-side', !wide && 'is-over')} aria-label="Details"><Details nodes={chosen} place={at} folder={right && !search ? folder.folder : null} count={items.length} onOpen={open} onLook={() => setLook(true)} onClose={() => (wide ? setDetails(false) : setOver(false))} onUnzip={unzip} go={go} /></aside></> : null}
          </div>
          {ups.length ? <Uploads ups={ups} /> : null}
          <div className="fi-foot" role="status">
            {chosen.length ? <><span>{plural(chosen.length, 'item')} chosen{bytes ? `, ${formatSize(bytes)}` : ''}</span><span className="fi-grow" />{inTrash
              ? <><Button size="s" variant="quiet" icon="restore" onClick={() => ops.restore(chosen)}>Put back</Button><Button size="s" variant="quiet" icon="trash" onClick={() => ops.destroy(chosen)}>Delete for good</Button></>
              : <><IconButton size="s" icon="download" label="Download" onClick={() => ops.download(chosen)} /><IconButton size="s" icon="move-to" label="Move to" onClick={() => pickFolder(chosen, false)} /><IconButton size="s" icon={chosen.every((n) => n.starred) ? 'star-filled' : 'star'} label={chosen.every((n) => n.starred) ? 'Remove the star' : 'Star'} onClick={() => ops.star(chosen, !chosen.every((n) => n.starred))} /><IconButton size="s" icon="trash" label="Move to the Trash" keys="delete" onClick={() => doTrash(chosen)} /></>}<IconButton size="s" icon="close" label="Choose nothing" onClick={() => setSel([])} /></>
              : <><span>{src.loading ? '' : search ? `${plural(items.length, 'hit')}` : plural(items.length, 'item')}{waiting ? `, ${plural(waiting, 'upload')} running` : ''}</span><span className="fi-grow" />{view === 'grid' ? <label className="fi-zoom"><Icon name="image" size={14} /><input type="range" min={92} max={212} step={12} value={tile} aria-label="Size of the pictures" onChange={(e) => setTile(Number(e.target.value))} /></label> : null}</>}
          </div>
        </div>} />
      {look && chosen.length ? <Look nodes={chosen.length > 1 ? chosen : items} at={chosen[0]} onMove={(n) => { if (chosen.length === 1) show(n.id); }} onClose={() => { setLook(false); focusPane(); }} onOpen={open} onTrash={(n) => doTrash([n])} /> : null}
      <Usage open={usageOpen} usage={usage} onClose={() => setUsageOpen(false)} goTo={(n) => { setUsageOpen(false); goTo(n); }} emptyTrash={() => ops.emptyTrash(trashCount)} trashCount={trashCount} />
    </div>
  );
}

function Uploads({ ups }: { ups: ops.Upload[] }) {
  const busy = ups.filter((u) => u.state === 'going' || u.state === 'waiting'); const all = ups.reduce((n, u) => n + u.size, 0); const sent = ups.reduce((n, u) => n + u.size * (u.state === 'done' ? 1 : u.part), 0); const bad = ups.filter((u) => u.state === 'failed').length; const done = ups.filter((u) => u.state === 'done').length; const stopped = ups.filter((u) => u.state === 'stopped').length; const order = { going: 0, failed: 1, waiting: 2, stopped: 3, done: 4 };
  return <section className="fi-ups" aria-label="Uploads"><header><strong>{busy.length ? `Uploading ${plural(busy.length, 'file')}` : bad ? `${plural(bad, 'upload')} did not work` : !done && stopped ? `${plural(stopped, 'upload')} stopped` : `${plural(done, 'file')} uploaded`}</strong><span>{formatSize(sent)} of {formatSize(all)}</span><span className="fi-grow" />{busy.length > 1 ? <Button size="s" variant="quiet" onClick={() => busy.forEach(ops.stopUpload)}>Stop all</Button> : null}{busy.length ? null : <IconButton size="s" icon="close" label="Close the list" onClick={ops.clearUploads} />}</header>
    <ul>{[...ups].sort((a, b) => order[a.state] - order[b.state]).slice(0, 60).map((u) => <li key={u.id}><span className="fi-up-name" title={u.node?.name || u.name}>{u.node?.name || u.name}</span>{u.state === 'going' ? <Progress value={u.part} label={`Upload of ${u.name}`} /> : <small className={cx(u.state === 'failed' && 'is-bad')}>{u.state === 'done' ? formatSize(u.size) : u.state === 'waiting' ? 'Waiting' : u.state === 'stopped' ? 'Stopped' : u.error}</small>}
      {u.state === 'going' || u.state === 'waiting' ? <IconButton size="s" icon="close" label={`Stop ${u.name}`} onClick={() => ops.stopUpload(u)} /> : u.state === 'done' ? <Icon name="check" size={16} className="is-good" /> : <Button size="s" variant="quiet" onClick={() => ops.retryUpload(u)}>Try again</Button>}</li>)}</ul></section>;
}

/** One column per folder on the way; the last one belongs to what is chosen. */
function Columns({ at, go, open, pane, chosen, menu }: { at: At; go: (a: At, select?: string) => void; open: (n: FileNode) => void; pane: (extra?: any) => React.ReactNode; chosen: FileNode[]; menu: (e: any, n: FileNode[]) => void }) {
  const tree = useTree(); const way = trail(tree, at); const ref = useRef<HTMLDivElement>(null); const one = chosen.length === 1 ? chosen[0] : null; const next = one?.kind === 'folder' ? one : null;
  useEffect(() => { const e = ref.current; if (e) e.scrollTo({ left: e.scrollWidth }); }, [at, next?.id, way.length]);
  const side = (by: -1 | 1) => { if (by > 0 && next) files.list(next.id).then((r) => go(next.id, sortNodes(r.items, { key: 'name', dir: 'asc' })[0]?.id)); if (by < 0 && way.length > 1) go(way[way.length - 2].id, at); };
  return <div ref={ref} className="fi-cols">{way.slice(0, -1).map((n, i) => <Quiet key={n.id} id={n.id} lit={way[i + 1].id} go={go} open={open} menu={menu} />)}<div className="fi-col is-live">{pane({ onSide: side })}</div>{next ? <Quiet key={next.id} id={next.id} go={go} open={open} menu={menu} /> : null}</div>;
}
function Quiet({ id, lit, go, open, menu }: { id: string; lit?: string; go: (a: At, select?: string) => void; open: (n: FileNode) => void; menu: (e: any, n: FileNode[]) => void }) {
  const f = useFolder(id); const [sort] = useSetting<SortBy>('files.sort', { key: 'name', dir: 'asc' }); const items = useMemo(() => sortNodes(f.items, sort), [f.items, sort.key, sort.dir]); const sel = useMemo(() => new Set(lit ? [lit] : []), [lit]);
  return <div className="fi-col">{f.loading && !items.length ? <Loading /> : <Pane mode="column" label={f.folder?.name || 'Folder'} items={items} sel={sel} dim={!lit} folderId={id} onSel={(ids) => { if (ids.length) go(id, ids[ids.length - 1]); }} onOpen={open} onMenu={menu} reveal={lit ? { id: lit, n: 1 } : null} empty={<p className="fi-hint">Empty</p>} />}</div>;
}
