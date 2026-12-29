import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, cx, ErrorState, Icon, IconButton, Loading, Slider } from '@rt/kit';
import { api, ending, files, formatSize, formatSpan, os, plural, type FileNode } from '@rt/sdk';
import { kindName, sortNodes } from './lib';
import { NodeIcon } from './Pane';
import type { Pdf } from './pdf';

const LIMIT = 200_000;
type Way = 'picture' | 'sound' | 'video' | 'pdf' | 'zip' | 'markdown' | 'table' | 'text' | 'font' | 'folder' | 'none';
const OWN = /\.(doc|sheet|slides|board|tune|vector|paint)$/i;
export function wayOf(n: FileNode): Way {
  const m = n.mime || ''; const e = ending(n.name); if (n.kind === 'folder') return 'folder'; if (!n.size) return 'text';
  if (m.startsWith('image/')) return 'picture'; if (m.startsWith('audio/')) return 'sound'; if (m.startsWith('video/')) return 'video'; if (e === '.pdf') return 'pdf'; if (e === '.zip') return 'zip'; if (e === '.md') return 'markdown'; if (e === '.csv' || e === '.tsv') return 'table';
  if (/^\.(ttf|otf|woff2?)$/.test(e)) return 'font'; if (OWN.test(n.name)) return 'none'; return /^text\/|json|xml|javascript|rtf/.test(m) || /^\.(log|ini|cfg|conf|toml|env|sql|c|h|cpp|java|go|rs|rb|php|lua|tex|srt|vtt)$/.test(e) ? 'text' : 'none';
}

/** Shows what is in a file without opening an app. `big` is the quick look. */
export function Preview({ node, big, onOpen }: { node: FileNode; big?: boolean; onOpen?: (n: FileNode) => void }) {
  const way = wayOf(node); const url = files.url(node.id, { rev: node.rev }); const [bad, setBad] = useState(false); useEffect(() => setBad(false), [url]);
  const plain = <Plain node={node} big={big} onOpen={onOpen} />; if (bad) return plain;
  if (way === 'picture') return <Picture url={url} node={node} big={big} onBad={() => setBad(true)} />;
  if (way === 'video') return <video className="fi-film" key={url} src={url} controls preload="metadata" onError={() => setBad(true)} />;
  if (way === 'sound') return <Sound key={url} url={url} node={node} onBad={() => setBad(true)} />;
  if (way === 'pdf') return <PdfView key={url} url={url} big={big} />;
  if (way === 'zip') return <ZipView key={url} node={node} />;
  if (way === 'font') return <FontView key={url} url={url} node={node} onBad={() => setBad(true)} />;
  if (way === 'folder') return <FolderView key={node.id} node={node} big={big} onOpen={onOpen} />;
  if (way === 'none') return plain;
  return <TextView key={url} url={url} way={way} node={node} big={big} />;
}
function Plain({ node, big, onOpen }: { node: FileNode; big?: boolean; onOpen?: (n: FileNode) => void }) {
  const app = node.kind === 'file' && !node.trashedAt ? os.appFor(node) : null;
  return <div className="fi-plain"><NodeIcon node={node} size={big ? 120 : 76} />{big ? <><p>{app ? `${kindName(node)}, ${formatSize(node.size)}` : 'There is no preview for this kind of file.'}</p>{app && onOpen ? <Button variant="primary" icon={app.icon} onClick={() => onOpen(node)}>Open in {app.name}</Button> : null}</> : null}</div>;
}
function Picture({ url, node, big, onBad }: { url: string; node: FileNode; big?: boolean; onBad: () => void }) {
  const [full, setFull] = useState(false); const [dim, setDim] = useState(''); useEffect(() => { setFull(false); setDim(''); }, [url]);
  return <div className={cx('fi-pic', full && 'is-full')}><img src={url} alt={node.name} draggable={false} onError={onBad} onLoad={(e) => setDim(`${e.currentTarget.naturalWidth} × ${e.currentTarget.naturalHeight}`)} onClick={big ? () => setFull(!full) : undefined} />{big && dim ? <span className="fi-dim">{dim}</span> : null}</div>;
}
function Sound({ url, node, onBad }: { url: string; node: FileNode; onBad: () => void }) {
  const a = useRef<HTMLAudioElement>(null); const [on, setOn] = useState(false); const [t, setT] = useState(0); const [len, setLen] = useState(0);
  return <div className="fi-sound"><NodeIcon node={node} size={56} /><audio ref={a} src={url} preload="metadata" onLoadedMetadata={(e) => setLen(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onDurationChange={(e) => setLen(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)} onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setOn(true)} onPause={() => setOn(false)} onError={onBad} />
    <div className="fi-play"><IconButton icon={on ? 'pause' : 'play'} variant="primary" label={on ? 'Pause' : 'Play'} onClick={() => { if (on) a.current!.pause(); else a.current!.play().catch(onBad); }} /><Slider label="Position" hideLabel value={Math.min(t, len || 0)} min={0} max={len || 1} step={0.1} format={formatSpan} onChange={(v) => { a.current!.currentTime = v; setT(v); }} /><span>{formatSpan(t)} / {formatSpan(len)}</span></div></div>;
}
function PdfView({ url, big }: { url: string; big?: boolean }) {
  const [doc, setDoc] = useState<Pdf | null>(null); const [error, setError] = useState<any>(null);
  useEffect(() => { let on = true; let d: Pdf | null = null; import('./pdf').then((m) => m.openPdf(url)).then((x) => { d = x; if (on) setDoc(x); else x.close(); }, (e) => { if (on) setError(e); }); return () => { on = false; d?.close(); }; }, [url]);
  if (error) return <ErrorState title="No preview" error={error} />; if (!doc) return <Loading inline />;
  return <div className="fi-pdf">{Array.from({ length: big ? Math.min(doc.pages, 200) : 1 }, (_, i) => <PdfPage key={i} doc={doc} n={i + 1} />)}{big ? null : <small>{plural(doc.pages, 'page')}</small>}</div>;
}
function PdfPage({ doc, n }: { doc: Pdf; n: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = ref.current!; const o = new IntersectionObserver((e) => { if (!e.some((x) => x.isIntersecting)) return; o.disconnect(); doc.draw(n, c, c.clientWidth || 240).then(() => { c.style.aspectRatio = `${c.width} / ${c.height}`; }).catch(() => {}); }, { rootMargin: '600px' }); o.observe(c); return () => o.disconnect(); }, [doc, n]);
  return <canvas ref={ref} aria-label={`Page ${n}`} role="img" style={{ aspectRatio: `1 / ${doc.ratio}` }} />;
}
function ZipView({ node }: { node: FileNode }) {
  const [list, setList] = useState<{ name: string; size: number; folder: boolean }[] | null>(null); const [error, setError] = useState<any>(null);
  useEffect(() => { let on = true; api.get(`files/item/${encodeURIComponent(node.id)}/entries`).then((r) => on && setList(r.entries), (e) => on && setError(e)); return () => { on = false; }; }, [node.id, node.rev]);
  if (error) return <ErrorState title="No preview" error={error} />; if (!list) return <Loading inline />; const only = list.filter((e) => !e.folder);
  return <div className="fi-zip"><p>{plural(only.length, 'file')} inside, {formatSize(only.reduce((n, e) => n + e.size, 0))} when unpacked</p><ul>{only.slice(0, 400).map((e, i) => { const at = e.name.lastIndexOf('/'); return <li key={i}><Icon name="file" size={16} /><span>{at > 0 ? <small>{e.name.slice(0, at + 1)}</small> : null}{e.name.slice(at + 1)}</span><em>{formatSize(e.size)}</em></li>; })}</ul>{only.length > 400 ? <p>And {only.length - 400} more.</p> : null}</div>;
}
function FontView({ url, node, onBad }: { url: string; node: FileNode; onBad: () => void }) {
  const [name, setName] = useState('');
  useEffect(() => { const f = new FontFace(`fi-${node.id}`, `url(${url})`); let on = true; f.load().then(() => { if (!on) return; document.fonts.add(f); setName(f.family); }, () => on && onBad()); return () => { on = false; document.fonts.delete(f); }; }, [url]); // eslint-disable-line react-hooks/exhaustive-deps
  return name ? <div className="fi-font" style={{ fontFamily: `"${name}"` }}><p>Aa Bb Cc</p><p>The desk keeps what you put on it.</p><p>0123456789 &amp; ? !</p></div> : <Loading inline />;
}
function FolderView({ node, big, onOpen }: { node: FileNode; big?: boolean; onOpen?: (n: FileNode) => void }) {
  const [items, setItems] = useState<FileNode[] | null>(null); useEffect(() => { let on = true; if (big && !node.trashedAt) files.list(node.id).then((r) => on && setItems(sortNodes(r.items, { key: 'name', dir: 'asc' })), () => on && setItems([])); return () => { on = false; }; }, [node.id, big]);
  if (!big || node.trashedAt) return <Plain node={node} />; if (!items) return <Loading inline />;
  return <div className="fi-zip"><p>{items.length ? plural(items.length, 'item') : 'This folder is empty.'}</p><ul>{items.slice(0, 200).map((n) => <li key={n.id}><button type="button" onClick={() => onOpen?.(n)}><NodeIcon node={n} size={18} /><span>{n.name}</span><em>{n.kind === 'folder' ? plural(n.count || 0, 'item') : formatSize(n.size)}</em></button></li>)}</ul></div>;
}
function TextView({ url, way, node, big }: { url: string; way: Way; node: FileNode; big?: boolean }) {
  const [text, setText] = useState<string | null>(null); const [error, setError] = useState<any>(null); const [html, setHtml] = useState<string | null>(null);
  useEffect(() => { let on = true; if (!node.size) { setText(''); return; } fetch(url, { headers: node.size > LIMIT ? { Range: `bytes=0-${LIMIT - 1}` } : {} }).then((r) => { if (!r.ok) throw new Error('That file could not be read.'); return r.text(); }).then((t) => on && setText(t), (e) => on && setError(e)); return () => { on = false; }; }, [url, node.size]);
  // Raw HTML in the text stays text, and links and pictures from elsewhere are not followed on their own.
  useEffect(() => { if (way !== 'markdown' || text === null) return; let on = true; import('markdown-it').then((m) => { const md = new m.default({ html: false, linkify: true, breaks: true }); md.renderer.rules.image = (t, i) => `<em class="fi-md-pic">Picture: ${md.utils.escapeHtml(t[i].content || String(t[i].attrGet('src') || ''))}</em>`; md.renderer.rules.link_open = (t, i, o, _e, s) => { t[i].attrSet('target', '_blank'); t[i].attrSet('rel', 'noopener noreferrer'); return s.renderToken(t, i, o); }; if (on) setHtml(md.render(text)); }).catch(() => {}); return () => { on = false; }; }, [text, way]);
  const table = useMemo(() => (way === 'table' && text !== null ? rows(text, ending(node.name) === '.tsv' ? '\t' : null, big ? 500 : 12) : null), [way, text, big, node.name]);
  if (error) return <ErrorState title="No preview" error={error} />; if (text === null) return <Loading inline />; if (!text.trim()) return <p className="fi-hint">This file is empty.</p>;
  const more = node.size > LIMIT ? <p className="fi-hint">Only the beginning is shown.</p> : null;
  if (table) return <div className="fi-table"><table><thead><tr>{table[0]?.map((c, i) => <th key={i}>{c}</th>)}</tr></thead><tbody>{table.slice(1).map((r, i) => <tr key={i}>{r.map((c, k) => <td key={k} className={/^-?[\d.,]+%?$/.test(c) ? 'is-num' : undefined}>{c}</td>)}</tr>)}</tbody></table>{more}</div>;
  if (way === 'markdown' && html !== null) return <div className="fi-md"><div dangerouslySetInnerHTML={{ __html: html }} />{more}</div>;
  return <><pre className={cx('fi-text', /^text\/(plain|markdown)/.test(node.mime || '') && 'is-prose')}>{big ? text : text.slice(0, 3000)}</pre>{more}</>;
}
function rows(text: string, sep: string | null, most: number) {
  const first = text.slice(0, text.indexOf('\n') < 0 ? text.length : text.indexOf('\n')); const s = sep || [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0]; const out: string[][] = [[]]; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i++) { const c = text[i]; if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; } else if (c === '"' && !cell) quoted = true; else if (c === s) { out[out.length - 1].push(cell); cell = ''; } else if (c === '\n') { out[out.length - 1].push(cell); cell = ''; if (out.length > most) return out; out.push([]); } else if (c !== '\r') cell += c; }
  if (cell || out[out.length - 1].length) out[out.length - 1].push(cell); return out.filter((r) => r.length > 1 || r[0]);
}
