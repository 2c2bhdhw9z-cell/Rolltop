import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Avatar, Button, cx, Icon, Menu, openMenu, type MenuItems } from '@rt/kit';
import { formatDate, formatSize, formatTime, plural, useMe, useNow } from '@rt/sdk';
import { toDom } from './letter';
import { enclosureIcon, fileUrl, isPicture, leaves, nameList, openEnclosure, saveEnclosure, when, type Enclosure, type Letter } from './model';

/** The text, drawn from its own parts: nothing in a letter can run or load anything. */
export function LetterText({ body }: { body: string }) {
  const box = useRef<HTMLDivElement>(null); useLayoutEffect(() => { box.current?.replaceChildren(toDom(body)); }, [body]);
  return <div className="post-text" ref={box} />;
}
/** Where and when it was sent: a stamp in the colour of the sender. */
function Postmark({ t, tone }: { t: number; tone: string }) {
  const d = new Date(t); const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(d);
  return <svg className="post-mark" viewBox="0 0 118 64" aria-hidden="true" style={{ color: `var(--tone-${tone})` }}><g fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="86" cy="32" r="28" /><circle cx="86" cy="32" r="23.5" strokeWidth=".8" /><path d="M2 20c7-5 12 5 19 0s12 5 19 0 11 3 17 1M2 29c7-5 12 5 19 0s12 5 19 0 10 3 16 1M2 38c7-5 12 5 19 0s12 5 19 0 10 3 16 1M2 47c7-5 12 5 19 0s12 5 19 0 12 4 20 1" /></g><g fill="currentColor" textAnchor="middle"><text x="86" y="29" fontSize="11.5" fontWeight="650">{day}</text><text x="86" y="42" fontSize="10.5">{formatTime(d)}</text></g></svg>;
}
export function Held({ l, onBack, onNow }: { l: Letter; onBack: () => void; onNow: () => void }) {
  useNow(1000); const s = Math.max(0, Math.ceil(((l.sendAt ?? 0) - Date.now()) / 1000));
  return <div className="post-held" role="status"><Icon name={l.scheduled ? 'clock' : 'hourglass'} size={18} /><span>{l.scheduled ? `Leaves ${leaves(l.sendAt!)}` : s ? `Leaves in ${plural(s, 'second')}` : 'Leaving now'}</span><Button size="s" onClick={onBack} icon="undo">Take back</Button>{l.scheduled ? <Button size="s" variant="quiet" onClick={onNow}>Send now</Button> : null}</div>;
}
function Enclosures({ files }: { files: Enclosure[] }) {
  const [big, setBig] = useState<string | null>(null); const items = (f: Enclosure): MenuItems => [{ label: 'Save and open', icon: 'folder-open', run: () => openEnclosure(f) }, { label: 'Save in Downloads', icon: 'drive', run: () => saveEnclosure(f) }, { label: 'Download to this computer', icon: 'download', run: () => { const a = document.createElement('a'); a.href = fileUrl(f.id, true); a.download = f.name; a.click(); } }];
  const pics = files.filter(isPicture);
  return <div className="post-enclosures" aria-label="Enclosed" role="group">
    <ul className="post-enc">{files.map((f) => <li key={f.id} onContextMenu={(e) => openMenu(e, items(f))}><Menu items={items(f)} trigger={<button type="button" className="post-enc-open"><Icon name={enclosureIcon(f)} size={18} /><span title={f.name}>{f.name}</span><small>{formatSize(f.size)}</small><Icon name="chevron-down" size={14} /></button>} /></li>)}</ul>
    {pics.length ? <div className="post-pics">{pics.map((f) => <button key={f.id} type="button" className={cx(big === f.id && 'is-big')} aria-label={big === f.id ? `Show ${f.name} small` : `Show ${f.name} large`} onClick={() => setBig(big === f.id ? null : f.id)} onContextMenu={(e) => openMenu(e, items(f))}><img src={fileUrl(f.id)} alt={f.name} loading="lazy" /></button>)}</div> : null}
  </div>;
}
export function Sheet({ l, folded, onFold, menu, onBack, onNow }: { l: Letter; folded: boolean; onFold: () => void; menu: () => MenuItems; onBack: () => void; onNow: () => void }) {
  const me = useMe(); const [all, setAll] = useState(false); const t = l.sentAt ?? l.at; const cc = l.cc.length ? `, copy to ${nameList(l.cc, me.id)}` : ''; const bcc = l.bcc?.length ? `, blind copy to ${nameList(l.bcc, me.id)}` : ''; const line = `to ${nameList(l.to, me.id) || 'nobody'}${cc}${bcc}${l.blind ? ' (you got a blind copy)' : ''}`;
  if (folded) return <button type="button" className="post-sheet post-folded" onClick={onFold} aria-expanded={false}><Avatar user={l.from} size={24} /><b>{l.from.id === me.id ? 'Me' : l.from.displayName}</b><span>{l.preview || 'No text'}</span>{l.files.length ? <Icon name="paperclip" size={14} title="Has files" /> : null}<time>{when(t)}</time></button>;
  return <article className={cx('post-sheet', !l.read && l.side === 'in' && 'is-new')} aria-label={`Letter from ${l.from.displayName}`} onContextMenu={(e) => { if ((e.target as HTMLElement).closest('a, img') || getSelection()?.toString()) return; openMenu(e, menu()); }}>
    <header><button type="button" className="post-from" onClick={onFold} title="Fold this letter"><Avatar user={l.from} size={36} /></button>
      <div className="post-who"><b>{l.from.id === me.id ? 'Me' : l.from.displayName}</b><button type="button" className={cx('post-toline', all && 'is-all')} onClick={() => setAll(!all)} title={line}>{line}</button><time className="post-date" dateTime={new Date(t).toISOString()}>{formatDate(t)}, {formatTime(t)}</time></div>
      {l.state === 'sent' ? <Postmark t={t} tone={l.from.colour} /> : null}</header>
    {l.state === 'held' ? <Held l={l} onBack={onBack} onNow={onNow} /> : null}
    <LetterText body={l.body} />
    {l.files.length ? <Enclosures files={l.files} /> : null}
  </article>;
}
/** Prints letters on plain paper, without the desk around them. */
export function printLetters(subject: string, list: Letter[]) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0'; f.title = 'Print'; document.body.append(f); const d = f.contentDocument!; const el = (tag: string, text?: string) => { const x = d.createElement(tag); if (text !== undefined) x.textContent = text; return x; };
  const st = el('style', 'body{font:12pt/1.5 Georgia,serif;margin:16mm;color:#000}h1{font-size:18pt;margin:0 0 6mm}section+section{border-top:1px solid #999;margin-top:8mm;padding-top:6mm}dl{font-size:10pt;margin:0 0 5mm;display:grid;grid-template-columns:auto 1fr;gap:0 4mm}dt{color:#444}dd{margin:0}blockquote{margin:0 0 0 4mm;padding-left:4mm;border-left:2px solid #999}pre{white-space:pre-wrap;font-size:10pt}a{color:#000}'); d.head.append(st); d.title = subject; d.body.append(el('h1', subject));
  for (const l of list) { const s = el('section'); const dl = el('dl'); for (const [k, v] of [['From', l.from.displayName], ['To', l.to.map((p) => p.displayName).join(', ')], ['Copy', l.cc.map((p) => p.displayName).join(', ')], ['Date', `${formatDate(l.sentAt ?? l.at)}, ${formatTime(l.sentAt ?? l.at)}`], ['Enclosed', l.files.map((x) => x.name).join(', ')]]) if (v) dl.append(el('dt', k), el('dd', v)); s.append(dl, d.importNode(toDom(l.body), true)); d.body.append(s); }
  f.contentWindow!.focus(); f.contentWindow!.print(); setTimeout(() => f.remove(), 60000);
}
