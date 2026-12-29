import { useEffect, useState } from 'react';
import { cx, Icon, openMenu, Sidebar, SidebarHeading, SidebarItem, useCloseSide, type MenuItems } from '@rt/kit';
import { formatSize, getSetting, plural, setSetting, useLive, files, type FileNode } from '@rt/sdk';
import { isFolder, tagOf, trail, useTags, useTree, type At } from './lib';
import { dropOn, overFolder, trash } from './ops';
import { tagTone } from './Pane';
import { DRAG, dragging, setTags, star } from './ops';

interface Props { at: At; go: (at: At) => void; menuFor: (e: any, n: FileNode) => void; trashCount: number; onUsage: () => void; usage: any }

export function Places({ at, go, menuFor, trashCount, onUsage, usage }: Props) {
  const tree = useTree(); const tags = useTags(); const [open, setOpen] = useState<Set<string>>(() => new Set(getSetting<string[]>('files.open', []))); const [over, setOver] = useState<string | null>(null);
  const keep = (s: Set<string>) => { setOpen(s); setSetting('files.open', [...s].slice(-200)); };
  const flip = (id: string) => { const s = new Set(open); if (s.has(id)) s.delete(id); else s.add(id); keep(s); };
  // Show where we are: unfold the folders above.
  const way = isFolder(at) ? trail(tree, at).slice(1, -1).map((n) => n.id).join() : '';
  useEffect(() => { const need = way.split(',').filter((x) => x && !open.has(x)); if (need.length) keep(new Set([...open, ...need])); }, [way]); // eslint-disable-line react-hooks/exhaustive-deps
  const zone = (key: string, may: (e: React.DragEvent) => boolean, drop: (e: React.DragEvent) => void) => ({
    className: over === key ? 'is-over' : undefined, onDragOver: (e: React.DragEvent) => { if (may(e)) { e.preventDefault(); if (over !== key) setOver(key); } else if (over === key) setOver(null); }, onDragLeave: () => setOver((o) => (o === key ? null : o)), onDrop: (e: React.DragEvent) => { e.preventDefault(); setOver(null); drop(e); },
  });
  const folderZone = (id: string) => zone(id, (e) => overFolder(e, id), (e) => { dropOn(e, id); });
  const ours = (e: React.DragEvent) => e.dataTransfer.types.includes(DRAG);
  const branch = (n: FileNode, depth: number): React.ReactNode => {
    const kids = tree.kids.get(n.id) || []; const isOpen = open.has(n.id); const z = folderZone(n.id);
    return <div key={n.id} role="none"><Twig n={n} depth={depth} kids={kids.length} open={isOpen} active={at === n.id} flip={() => flip(n.id)} go={() => go(n.id)} menu={(e) => menuFor(e, n)} zone={z} />{isOpen ? kids.map((k) => branch(k, depth + 1)) : null}</div>;
  };
  const top = tree.root ? tree.kids.get(tree.root.id) || [] : [];
  const rootZone = tree.root ? folderZone(tree.root.id) : {};
  const starZone = zone(':starred', ours, () => star(dragging(), true)); const trashZone = zone(':trash', ours, () => trash(dragging()));
  return (
    <Sidebar className="fi-places" footer={<button type="button" className="fi-usage" onClick={onUsage}><Icon name="drive" size={18} /><span>{usage ? <>{formatSize(usage.bytes + usage.trash.bytes + usage.versions.bytes)} used<small>{plural(usage.files, 'file')}</small></> : 'Storage'}</span></button>}>
      <SidebarItem icon="clock" active={at === ':recent'} onClick={() => go(':recent')}>Lately</SidebarItem>
      <SidebarItem icon="star" active={at === ':starred'} onClick={() => go(':starred')} {...starZone}>Starred</SidebarItem>
      <SidebarItem icon="trash" active={at === ':trash'} count={trashCount} onClick={() => go(':trash')} {...trashZone}>Trash</SidebarItem>
      <SidebarHeading>Folders</SidebarHeading>
      <SidebarItem icon="files" active={at === 'root'} onClick={() => go('root')} {...rootZone}>Cabinet</SidebarItem>
      <div role="tree" aria-label="Folders">{top.map((n) => branch(n, 0))}</div>
      {tags.length ? <SidebarHeading>Tags</SidebarHeading> : null}
      {tags.map((t) => <SidebarItem key={t.tag} icon="tag" tone={tagTone(t.tag)} active={tagOf(at)?.toLowerCase() === t.tag.toLowerCase()} count={t.count} onClick={() => go(`:tag:${t.tag}`)} {...zone(`:tag:${t.tag}`, ours, () => setTags(dragging(), (x) => [...x, t.tag]))}>{t.tag}</SidebarItem>)}
    </Sidebar>
  );
}
function Twig({ n, depth, kids, open, active, flip, go, menu, zone }: { n: FileNode; depth: number; kids: number; open: boolean; active: boolean; flip: () => void; go: () => void; menu: (e: any) => void; zone: any }) {
  const close = useCloseSide(); const { className, ...z } = zone;
  return <div className={cx('fi-twig', active && 'is-active', className)} role="treeitem" aria-expanded={kids ? open : undefined} aria-selected={active} style={{ paddingLeft: 6 + depth * 14 }} onContextMenu={menu} {...z}>
    {kids ? <button type="button" className="fi-fold" tabIndex={-1} aria-label={`${open ? 'Fold' : 'Unfold'} ${n.name}`} onClick={flip}><Icon name={open ? 'chevron-down' : 'chevron-right'} size={14} /></button> : <span className="fi-fold" />}
    <button type="button" className="fi-twig-main" title={n.name} onClick={() => { go(); close(); }} onKeyDown={(e) => { if ((e.key === 'ArrowRight' && !open) || (e.key === 'ArrowLeft' && open)) { e.preventDefault(); if (kids) flip(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { const all = [...e.currentTarget.closest('.fi-places')!.querySelectorAll<HTMLElement>('.rk-sideitem > button, .fi-twig-main')]; const i = all.indexOf(e.currentTarget); const to = all[i + (e.key === 'ArrowDown' ? 1 : -1)]; if (to) { e.preventDefault(); to.focus(); } } }}>
      <Icon name={active ? 'folder-open' : 'folder'} size={18} /><span>{n.name}</span></button>
  </div>;
}
/** How many things lie in the Trash and how much room everything takes, live. */
export function useStorage() {
  const [s, set] = useState<any>(null); const [n, setN] = useState(0);
  const load = () => { files.usage().then(set).catch(() => {}); files.trashed().then((l) => setN(l.length)).catch(() => {}); };
  useEffect(() => { load(); }, []); const [t] = useState<{ v: any }>({ v: 0 }); useEffect(() => () => clearTimeout(t.v), [t]);
  useLive('files', () => { clearTimeout(t.v); t.v = setTimeout(load, 400); }); useLive('resync', load);
  return { usage: s, trashCount: n };
}
export { openMenu, type MenuItems };
