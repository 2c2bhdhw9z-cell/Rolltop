import { useEffect, useRef, useState } from 'react';
import { cx, Icon, openMenu, tipProps } from '@rt/kit';
import { files, type FileNode } from '@rt/sdk';
import { getTree, isFolder, tagOf, trail, useTree, type At } from './lib';
import { dropOn, overFolder } from './ops';

export const placeName = (at: At, t = getTree()): string => (at === ':recent' ? 'Lately' : at === ':starred' ? 'Starred' : at === ':trash' ? 'Trash' : tagOf(at) !== null ? tagOf(at)! : at === 'root' ? 'Cabinet' : t.byId.get(at)?.name || 'Folder');
const ICONS: Record<string, string> = { ':recent': 'clock', ':starred': 'star', ':trash': 'trash' };
interface Props { at: At; go: (at: At) => void; goTo: (n: FileNode) => void; typing: boolean; setTyping: (v: boolean) => void }

/** Where we are. Click a folder to go there, drop something on it, or click the free space and type a path. */
export function Crumbs({ at, go, goTo, typing, setTyping }: Props) {
  const tree = useTree(); const [over, setOver] = useState<string | null>(null); const ref = useRef<HTMLDivElement>(null);
  const way = isFolder(at) ? trail(tree, at) : [];
  useEffect(() => { const e = ref.current; if (e) e.scrollLeft = e.scrollWidth; }, [at, way.length, typing]);
  if (typing) return <PathField at={at} way={way} goTo={goTo} close={() => setTyping(false)} />;
  if (!isFolder(at)) return <div className="fi-crumbs" onClick={(e) => { if (e.target === e.currentTarget) setTyping(true); }}><span className="fi-crumb is-here"><Icon name={ICONS[at] || 'tag'} size={18} />{placeName(at, tree)}</span></div>;
  return (
    <div ref={ref} className="fi-crumbs" role="navigation" aria-label="Where you are" onClick={(e) => { if (e.target === e.currentTarget) setTyping(true); }}>
      {way.map((n, i) => { const last = i === way.length - 1; return <span key={n.id} className="fi-step">
        {i ? <button type="button" className="fi-chev" aria-label={`Folders in ${way[i - 1].name || 'Cabinet'}`} onClick={(e) => { const kids = tree.kids.get(way[i - 1].id) || []; openMenu(e, kids.map((k) => ({ label: k.name, icon: 'folder', checked: k.id === n.id, run: () => go(k.id) }))); }}><Icon name="chevron-right" size={14} /></button> : null}
        <button type="button" className={cx('fi-crumb', last && 'is-here', over === n.id && 'is-over')} aria-current={last ? 'location' : undefined} onClick={() => (last ? setTyping(true) : go(i ? n.id : 'root'))} {...(last ? tipProps('Type a path', 'mod+l') : {})}
          onDragOver={(e) => { if (overFolder(e, n.id)) setOver(n.id); }} onDragLeave={() => setOver(null)} onDrop={(e) => { setOver(null); dropOn(e, n.id); }}>{i ? n.name : 'Cabinet'}</button></span>; })}
    </div>
  );
}
function PathField({ at, way, goTo, close }: { at: At; way: FileNode[]; goTo: (n: FileNode) => void; close: () => void }) {
  const start = isFolder(at) && way.length > 1 ? `/${way.slice(1).map((n) => n.name).join('/')}/` : '/'; const [v, set] = useState(start); const [wrong, setWrong] = useState(''); const [hints, setHints] = useState<FileNode[]>([]); const [sel, setSel] = useState(-1); const ref = useRef<HTMLInputElement>(null); const run = useRef(0);
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  useEffect(() => {
    const my = ++run.current; const cut = v.lastIndexOf('/'); const dir = v.slice(0, cut + 1) || '/'; const part = v.slice(cut + 1).toLowerCase();
    const t = setTimeout(async () => { try { const n = await files.byPath(dir); if (!n || n.kind !== 'folder') { if (my === run.current) setHints([]); return; } const l = (await files.list(n.id)).items.filter((x) => x.name.toLowerCase().startsWith(part)).slice(0, 8); if (my === run.current) { setHints(l); setSel(-1); } } catch { if (my === run.current) setHints([]); } }, 90);
    return () => clearTimeout(t);
  }, [v]);
  const take = (n: FileNode) => { if (n.kind === 'folder') { set(`${n.path}/`); setWrong(''); ref.current?.focus(); } else { goTo(n); close(); } };
  const enter = async () => { if (sel >= 0 && hints[sel]) { goTo(hints[sel]); close(); return; } try { const n = await files.byPath(v.trim() || '/'); if (n) { goTo(n); close(); } else setWrong(`There is nothing at ${v.trim()}`); } catch (e: any) { setWrong(e.message); } };
  return <div className="fi-path" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) close(); }}>
    <input ref={ref} aria-label="Path" value={v} spellCheck={false} autoComplete="off" aria-invalid={!!wrong} onChange={(e) => { set(e.target.value); setWrong(''); }} onKeyDown={(e) => {
      if (e.key === 'Enter') { e.preventDefault(); enter(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'ArrowDown' && hints.length) { e.preventDefault(); setSel((sel + 1) % hints.length); } else if (e.key === 'ArrowUp' && hints.length) { e.preventDefault(); setSel((sel + hints.length) % hints.length); }
      else if (e.key === 'Tab' && !e.shiftKey && hints.length) { e.preventDefault(); take(hints[Math.max(0, sel)]); } }} />
    {wrong || hints.length ? <div className="fi-hints" role="listbox" aria-label="Goes on with">{wrong ? <p role="alert">{wrong}</p> : null}{hints.map((h, i) => <button key={h.id} type="button" role="option" aria-selected={i === sel} tabIndex={-1} className={cx(i === sel && 'is-on')} onMouseDown={(e) => e.preventDefault()} onClick={() => take(h)}><Icon name={h.kind === 'folder' ? 'folder' : 'file'} size={16} />{h.name}</button>)}</div> : null}
  </div>;
}
