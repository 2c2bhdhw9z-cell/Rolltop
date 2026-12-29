import { useEffect, useRef, useState } from 'react';
import { Button, IconButton, Menu, TagField, TiesPanel, VersionsPanel } from '@rt/kit';
import { api, formatDate, formatSize, formatTime, os, plural, useFile, useLive, type FileNode } from '@rt/sdk';
import { kindName, kindOf, KINDS, useTags, type At } from './lib';
import { placeName } from './Crumbs';
import * as ops from './ops';
import { parentName } from './Pane';
import { Preview, wayOf } from './Preview';

interface Props { nodes: FileNode[]; place: At; folder: FileNode | null; count: number; onOpen: (n: FileNode) => void; onLook: () => void; onClose: () => void; onUnzip: (n: FileNode) => void; go: (a: At, select?: string) => void }
const day = (t: number) => `${formatDate(t)}, ${formatTime(t)}`;

/** Everything about what is chosen: a look inside, facts, tags, string and earlier copies. */
export function Details(p: Props) {
  const one = p.nodes.length === 1 ? p.nodes[0] : p.nodes.length ? null : p.folder;
  return <div className="fi-details"><header><h3>{p.nodes.length > 1 ? plural(p.nodes.length, 'item') : one ? (one.parentId ? one.name : 'Cabinet') : placeName(p.place)}</h3><IconButton size="s" icon="close" label="Hide the details" onClick={p.onClose} /></header>
    {p.nodes.length > 1 ? <Many nodes={p.nodes} /> : one ? <One key={one.id} node={one} self={!p.nodes.length} {...p} /> : <p className="fi-hint">{plural(p.count, 'item')}. Choose one to see more about it.</p>}</div>;
}
function Many({ nodes }: { nodes: FileNode[] }) {
  const all = useTags(); const shared = nodes[0].tags.filter((t) => nodes.every((n) => n.tags.includes(t))); const bytes = nodes.reduce((n, x) => n + (x.kind === 'file' ? x.size : 0), 0); const kinds = KINDS.map((k) => ({ ...k, n: nodes.filter((x) => kindOf(x) === k.id).length })).filter((k) => k.n);
  return <><dl className="fi-facts">{kinds.map((k) => <div key={k.id}><dt>{k.label}</dt><dd>{k.n}</dd></div>)}{bytes ? <div><dt>Size</dt><dd>{formatSize(bytes)}</dd></div> : null}</dl>
    {nodes[0].trashedAt ? null : <TagField label="Tags on all of them" value={shared} suggestions={all.map((t) => t.tag)} onChange={(next) => ops.setTags(nodes, (t) => [...t.filter((x) => next.includes(x) || !shared.includes(x)), ...next.filter((x) => !t.includes(x))])} />}</>;
}
function One({ node: given, self, place, folder, onOpen, onLook, onUnzip, go }: Props & { node: FileNode; self: boolean }) {
  const live = useFile(given.id).node; const node = live && live.rev >= given.rev ? { ...given, ...live } : given; const all = useTags(); const [w, setW] = useState<{ files: number; folders: number; bytes: number } | null>(null); const t = useRef<any>(0); const isFolder = node.kind === 'folder';
  const weigh = () => { if (isFolder) api.get(`files/item/${encodeURIComponent(node.id)}/weight`).then(setW).catch(() => {}); };
  useEffect(() => { weigh(); return () => clearTimeout(t.current); }, [node.id]); useLive('files', () => { clearTimeout(t.current); t.current = setTimeout(weigh, 500); }); // eslint-disable-line react-hooks/exhaustive-deps
  const apps = isFolder || node.trashedAt ? [] : os.appsFor(node); const top = !node.parentId; const plays = ['sound', 'video'].includes(wayOf(node));
  return <>
    {self ? null : <div className="fi-peek"><div inert={!plays}><Preview node={node} /></div>{plays ? null : <button type="button" aria-label={`Quick look at ${node.name}`} onClick={onLook} />}</div>}
    {self || node.trashedAt ? null : <div className="fi-doing"><Button size="s" variant="primary" icon={isFolder ? 'folder-open' : apps[0]?.icon || 'eye'} onClick={() => onOpen(node)}>{isFolder ? 'Open' : apps[0] ? `Open in ${apps[0].name}` : 'Look'}</Button>
      {apps.length > 1 ? <Menu trigger={<IconButton size="s" icon="chevron-down" label="Open with another app" />} items={apps.slice(1).map((a) => ({ label: a.name, icon: a.icon, run: () => os.openFile(node, a.id) }))} /> : null}<IconButton size="s" icon="download" label={isFolder ? 'Download as zip' : 'Download'} onClick={() => ops.download([node])} />{/\.zip$/i.test(node.name) ? <Button size="s" icon="file-zip" onClick={() => onUnzip(node)}>Unpack</Button> : null}
      <IconButton size="s" icon={node.starred ? 'star-filled' : 'star'} label={node.starred ? 'Remove the star' : 'Star'} active={node.starred} onClick={() => ops.star([node], !node.starred)} /></div>}
    {node.trashedAt ? <div className="fi-doing"><Button size="s" variant="primary" icon="restore" onClick={() => ops.restore([node])}>Put back</Button></div> : null}
    <dl className="fi-facts">
      {top ? null : <div><dt>Kind</dt><dd>{kindName(node)}</dd></div>}
      {isFolder ? w ? <div><dt>Inside</dt><dd>{w.files || w.folders ? `${plural(w.files, 'file')}${w.folders ? `, ${plural(w.folders, 'folder')}` : ''}, ${formatSize(w.bytes)}` : 'Nothing yet'}</dd></div> : null : <div><dt>Size</dt><dd>{formatSize(node.size)}</dd></div>}
      {top ? null : <div><dt>{node.trashedAt ? 'Was in' : 'Folder'}</dt><dd>{node.trashedAt || node.parentId === folder?.id ? parentName(node.trashPath || node.path) : <button type="button" className="fi-link" onClick={() => go(node.parentId!, node.id)}>{parentName(node.path)}</button>}</dd></div>}
      <div><dt>Made</dt><dd>{day(node.createdAt)}</dd></div>{isFolder ? null : <div><dt>Changed</dt><dd>{day(node.modifiedAt)}</dd></div>}{node.trashedAt ? <div><dt>Thrown away</dt><dd>{day(node.trashedAt)}</dd></div> : null}
    </dl>
    {node.trashedAt || top ? null : <><TagField label="Tags" value={node.tags} suggestions={all.map((x) => x.tag)} onChange={(next) => ops.setTags([node], () => next)} />
      <TiesPanel subject={{ type: isFolder ? 'folder' : 'file', id: node.id, title: node.name, app: isFolder ? 'files' : apps[0]?.id || 'files', args: isFolder ? { folderId: node.id } : { fileId: node.id } }} />{isFolder ? null : <VersionsPanel fileId={node.id} />}</>}
    {place === ':trash' ? <p className="fi-hint">It stays here until you empty the Trash.</p> : null}
  </>;
}
