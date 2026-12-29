// Toasts, questions and the file picker, used by every app through `os`.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Icon, EmptyState } from '@rt/kit';
import { files, type FileNode } from '@rt/sdk';
import { provideDesk as provide } from '../sdk/desk';
import { formatSize, formatWhen } from '../sdk/format';
import * as D from './state';

type Toast = { id: number; text: string; action?: { label: string; run: () => void }; tone?: string; ms: number };
let toasts: Toast[] = []; let asks: any[] = []; let n = 0; const subs = new Set<() => void>(); const tell = () => subs.forEach((f) => f());
const useBits = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => toasts, () => toasts); const useAsks = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => asks);
const drop = (id: number) => { toasts = toasts.filter((t) => t.id !== id); tell(); };
const ask = (kind: string, o: any) => new Promise<any>((done) => { const a = { id: ++n, kind, o, done: (v: any) => { asks = asks.filter((x) => x !== a); tell(); done(v); } }; asks = [...asks, a]; tell(); });
provide({
  open: (a, args) => { if (!D.open(a, args)) toast('That app is not on this desk.', { tone: 'bad' }); }, toast,
  confirm: (o) => ask('confirm', o).then(Boolean), prompt: (o) => ask('prompt', o), choose: (o) => ask('choose', o), pickFile: (o = {}) => ask('pick', o), pickSave: (o) => ask('save', o),
  apps: D.allApps, appFor: (f) => D.appsFor(f)[0] || null, appsFor: D.appsFor,
});
export function toast(text: string, o: any = {}) { const t = { id: ++n, text, ms: o.action ? 8000 : 4200, ...o }; toasts = [...toasts.filter((x) => x.text !== text), t].slice(-4); tell(); }
function ToastView({ t }: { t: Toast }) { const [hold, setHold] = useState(false); useEffect(() => { if (hold) return; const i = setTimeout(() => drop(t.id), t.ms); return () => clearTimeout(i); }, [hold]); return <div className={`rt-toast is-${t.tone || 'plain'}`} role={t.tone === 'bad' ? 'alert' : 'status'} onPointerEnter={() => setHold(true)} onPointerLeave={() => setHold(false)}><span>{t.text}</span>{t.action && <button type="button" onClick={() => { drop(t.id); t.action!.run(); }}>{t.action.label}</button>}<button type="button" className="rt-toast-x" aria-label="Dismiss" onClick={() => drop(t.id)}><Icon name="close" size={14} /></button></div>; }

export function Services() { const list = useBits(); const qs = useAsks(); const a = qs[qs.length - 1]; return <><div className="rt-toasts">{list.map((t) => <ToastView key={t.id} t={t} />)}</div>{a && <Veil key={a.id} onClose={() => a.done(null)}>{a.kind === 'confirm' ? <Confirm a={a} /> : a.kind === 'prompt' ? <Prompt a={a} /> : a.kind === 'choose' ? <Choose a={a} /> : <Picker a={a} />}</Veil>}</>; }
export function Veil({ children, onClose, className = '' }: any) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { const back = document.activeElement as HTMLElement | null; if (!box.current?.contains(document.activeElement)) (box.current?.querySelector('[data-auto], input, button.rk-button') as HTMLElement)?.focus(); return () => { if (back?.isConnected) back.focus({ preventScroll: true }); }; }, []);
  const key = (e: React.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } if (e.key === 'Tab') { const f = [...box.current!.querySelectorAll<HTMLElement>('button,input,select,textarea,[tabindex="0"]')].filter((x) => !x.hasAttribute('disabled') && x.offsetParent); if (!f.length) return; const i = f.indexOf(document.activeElement as HTMLElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } } };
  return <div className="rt-veil" onKeyDown={key} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}><div ref={box} role="dialog" aria-modal="true" className={`rt-ask ${className}`}>{children}</div></div>;
}
const Confirm = ({ a }: any) => <><h2>{a.o.title}</h2>{a.o.body && <div className="rt-ask-body">{a.o.body}</div>}<footer><Button onClick={() => a.done(false)}>{a.o.cancel || 'Cancel'}</Button><Button data-auto variant={a.o.danger ? 'danger' : 'primary'} onClick={() => a.done(true)} autoFocus>{a.o.action || 'OK'}</Button></footer></>;
function Prompt({ a }: any) {
  const o = a.o; const [v, set] = useState(o.value || ''); const [msg, setMsg] = useState(''); const i = useRef<HTMLInputElement>(null);
  useEffect(() => { i.current?.focus(); const dot = (o.value || '').lastIndexOf('.'); if (o.select === 'stem' && dot > 0) i.current?.setSelectionRange(0, dot); else i.current?.select(); }, []);
  const go = (e: any) => { e.preventDefault(); const t = v.trim(); if (!t) { setMsg('Type something first.'); return; } const bad = o.check?.(t); if (bad) { setMsg(bad); return; } a.done(t); };
  return <form onSubmit={go}><h2>{o.title}</h2><label className="rt-field">{o.label && <span>{o.label}</span>}<input ref={i} value={v} placeholder={o.placeholder} aria-label={o.label || o.title} onChange={(e) => { set(e.target.value); setMsg(''); }} /></label>{msg && <p className="rt-wrong" role="alert">{msg}</p>}<footer><Button type="button" onClick={() => a.done(null)}>Cancel</Button><Button type="submit" variant="primary">{o.action || 'OK'}</Button></footer></form>;
}
const Choose = ({ a }: any) => <><h2>{a.o.title}</h2>{a.o.body && <div className="rt-ask-body">{a.o.body}</div>}<div className="rt-choices">{a.o.options.map((x: any, i: number) => <button type="button" key={i} data-auto={i ? undefined : true} className={x.danger ? 'is-danger' : ''} onClick={() => a.done(x.value)}>{x.icon && <Icon name={x.icon} />}<span><b>{x.label}</b>{x.hint && <small>{x.hint}</small>}</span></button>)}</div><footer><Button onClick={() => a.done(null)}>Cancel</Button></footer></>;

const ICON = (n: FileNode) => (n.kind === 'folder' ? 'folder' : D.appsFor(n)[0]?.icon || (n.mime?.startsWith('image/') ? 'file-image' : n.mime?.startsWith('audio/') ? 'file-audio' : 'file'));
function Picker({ a }: any) {
  const o = a.o; const saving = a.kind === 'save'; const [folder, setFolder] = useState<FileNode | null>(null); const [items, setItems] = useState<FileNode[] | null>(null); const [trail, setTrail] = useState<FileNode[]>([]); const [sel, setSel] = useState<FileNode | null>(null); const [name, setName] = useState(o.name || ''); const [msg, setMsg] = useState(''); const [all, setAll] = useState(false); const [q, setQ] = useState('');
  const ends: string[] = (o.endings || []).map((e: string) => e.toLowerCase()); const fits = (n: FileNode) => n.kind === 'folder' || (o.kind !== 'folder' && !saving && (!ends.length || all || ends.some((e) => n.name.toLowerCase().endsWith(e)))) || (saving && o.ending && n.name.toLowerCase().endsWith(o.ending));
  const go = async (ref: string, tr?: FileNode[]) => { setMsg(''); try { const r = await files.list(ref); setFolder(r.folder); setItems(r.items); setSel(null); setQ(''); if (tr) setTrail(tr); else { const out: FileNode[] = []; let p = ''; for (const part of r.folder.path.split('/').filter(Boolean)) { p += `/${part}`; const n = await files.byPath(p); if (n) out.push(n); } setTrail(out); } } catch { if (ref !== 'root') go('root', []); else setMsg('Your files could not be read. Try again.'); } };
  useEffect(() => { go(o.folder || 'root'); }, []);
  const enter = (n: FileNode) => go(n.id, [...trail, n]);
  const pick = (n: FileNode) => (n.kind === 'folder' ? enter(n) : saving ? setName(n.name) : a.done(n));
  const ok = async () => {
    if (saving) { let nm = name.trim(); if (!nm) { setMsg('Give it a name.'); return; } if (nm.includes('/')) { setMsg('A name cannot contain a slash.'); return; } if (o.ending && !nm.toLowerCase().endsWith(o.ending)) nm += o.ending; const there = items?.find((i) => i.name.toLowerCase() === nm.toLowerCase()); if (there?.kind === 'folder') { setMsg('There is a folder with this name.'); return; } if (there && !(await ask('confirm', { title: `Replace “${nm}”?`, body: 'The content it has now is kept as an earlier copy.', action: 'Replace' }))) return; a.done({ parentId: folder!.id, name: nm }); return; }
    if (o.kind === 'folder') { a.done(sel || folder); return; } if (sel) pick(sel);
  };
  const mk = async () => { const nm = await ask('prompt', { title: 'New folder', label: 'Name', value: 'New folder', action: 'Create folder' }); if (nm) try { enter(await files.mkdir(folder!.id, nm)); } catch (e: any) { setMsg(e.message); } };
  const shown = (items || []).filter(fits).filter((n) => n.name.toLowerCase().includes(q.toLowerCase()));
  return <div className="rt-picker"><h2>{o.title || (saving ? 'Save as' : o.kind === 'folder' ? 'Choose a folder' : 'Choose a file')}</h2>
    <div className="rt-picker-bar"><nav aria-label="Where you are"><button type="button" onClick={() => go('root', [])}>Cabinet</button>{trail.map((t, i) => <span key={t.id}><Icon name="chevron-right" size={12} /><button type="button" onClick={() => go(t.id, trail.slice(0, i + 1))}>{t.name}</button></span>)}</nav><input aria-label="Filter this folder" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} /><Button size="s" icon="folder" onClick={mk}>New folder</Button></div>
    <div className="rt-picker-list" role="listbox" aria-label="Files">{items && !shown.length ? <EmptyState icon="folder-open" title={q ? 'Nothing matches' : 'Nothing to choose here'} body={ends.length && !saving ? `Looking for ${ends.join(', ')}` : undefined} /> : shown.map((n) => <button type="button" role="option" aria-selected={sel?.id === n.id} key={n.id} className={sel?.id === n.id ? 'is-on' : ''} onClick={() => { setSel(n); if (saving && n.kind === 'file') setName(n.name); }} onDoubleClick={() => pick(n)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pick(n); } const s = e.currentTarget; if (e.key === 'ArrowDown') { e.preventDefault(); (s.nextElementSibling as HTMLElement)?.focus(); } if (e.key === 'ArrowUp') { e.preventDefault(); (s.previousElementSibling as HTMLElement)?.focus(); } }}><Icon name={ICON(n) as any} size={18} /><span>{n.name}</span><small>{n.kind === 'folder' ? '' : formatSize(n.size)}</small><small>{formatWhen(n.modifiedAt)}</small></button>)}</div>
    {saving && <label className="rt-field"><span>Name</span><input data-auto value={name} onChange={(e) => { setName(e.target.value); setMsg(''); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }} /></label>}
    {msg && <p className="rt-wrong" role="alert">{msg}</p>}
    <footer>{!saving && ends.length > 0 && <label className="rt-check"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show all files</label>}<span style={{ flex: 1 }} /><Button onClick={() => a.done(null)}>Cancel</Button><Button variant="primary" onClick={ok} disabled={!folder || (!saving && o.kind !== 'folder' && !sel)}>{o.action || (saving ? 'Save here' : sel?.kind === 'folder' && o.kind !== 'folder' ? 'Open folder' : 'Choose')}</Button></footer></div>;
}
