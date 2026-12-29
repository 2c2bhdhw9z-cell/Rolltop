import { useMemo, useState } from 'react';
import { IconButton, Icon, TiesPanel, VersionsPanel, cx } from '@rt/kit';
import { formatSize, formatWhen, plural, stem, type FileNode } from '@rt/sdk';
import { countWords, nameOf, plainText, type Note, type Snap } from './book';
import type { Acts } from './Page';

/** Outline, links, facts, ties and earlier copies of one note. */
export default function Details({ s, node, note, acts, close }: { s: Snap; node: FileNode; note: Note | null; acts: Acts; close: () => void }) {
  const [copies, setCopies] = useState(false); const heads = note?.heads || []; const least = Math.min(6, ...heads.map((h) => h.level));
  const out = useMemo(() => { const m = new Map<string, { name: string; to: Note | null }>(); if (note) for (const l of note.links) { if (!l.target || (l.embed && /\.\w{2,5}$/.test(l.target))) continue; const to = s.resolve(l.target, note.path); const k = to?.id || l.target.toLowerCase(); if (!m.has(k) && to?.id !== note.id) m.set(k, { name: to ? nameOf(to) : l.target, to }); } return [...m.values()]; }, [s, note]);
  return <aside className="nt-details" aria-label="Details"><header><h2>Details</h2><IconButton icon="close" label="Close details" onClick={close} /></header>
    <section><h3>Outline</h3>{heads.length ? <ul className="nt-outline">{heads.map((h, i) => <li key={i}><button type="button" style={{ paddingLeft: 8 + (h.level - least) * 14 }} onClick={() => acts.open(node.id, { jump: { at: h.at } })}>{h.text}</button></li>)}</ul> : <p className="rk-hint">Headings show here. Start a line with # and a space.</p>}</section>
    {out.length ? <section><h3>Links to</h3><ul className="nt-outline">{out.map((l) => <li key={l.name}><button type="button" className={cx(!l.to && 'is-new')} onClick={(e) => acts.follow(l.to ? l.to.path : l.name, '', e.ctrlKey || e.metaKey)}>{l.name}{l.to ? null : <small>not made yet</small>}</button></li>)}</ul></section> : null}
    {note?.tags.length ? <section><h3>Tags</h3><p className="nt-tagline">{note.tags.map((t) => <button type="button" key={t} className="md-tag" onClick={() => acts.tag(t)}>#{t}</button>)}</p></section> : null}
    <TiesPanel subject={{ type: 'file', id: node.id, title: node.name, app: 'notes', args: { fileId: node.id } }} />
    <section><h3>Facts</h3><dl>{note ? <><dt>Length</dt><dd>{plural(countWords(plainText(note.text)), 'word')}, {plural(note.text.length, 'character')}</dd></> : null}<dt>Made</dt><dd>{formatWhen(node.createdAt)}</dd><dt>Changed</dt><dd>{formatWhen(node.modifiedAt)}</dd><dt>File</dt><dd>{node.path}, {formatSize(node.size)}</dd></dl></section>
    {copies ? <VersionsPanel fileId={node.id} /> : <button type="button" className="nt-more" onClick={() => setCopies(true)}><Icon name="history" size={18} />Show earlier copies of {stem(node.name)}</button>}
  </aside>;
}
