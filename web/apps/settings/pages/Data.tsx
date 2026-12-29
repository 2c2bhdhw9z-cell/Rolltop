// Storage, export, closing the account, about.
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Button, Dialog, ErrorState, Icon, Loading, TextField, Toggle, openMenu } from '@rt/kit';
import { api, files, formatSize, formatWhen, os, plural, useLive, useMe, type FileNode } from '@rt/sdk';
import { leavePage } from '../../../sdk/core';
import { Group, Row } from '../parts';

type N = { files: number; bytes: number };
interface Room { kinds: Record<'documents' | 'pictures' | 'sound' | 'video' | 'other', N>; trash: N; copies: N; oldCopies: N; records: N; biggest: FileNode[] }
const PARTS: [string, string, string][] = [['documents', 'Documents', 'a'], ['pictures', 'Pictures', 'b'], ['sound', 'Sound', 'c'], ['video', 'Video', 'd'], ['other', 'Other files', 'e'], ['copies', 'Earlier copies', 'f'], ['trash', 'Trash', 'g']];

export function Storage() {
  const [r, setR] = useState<Room | null>(null); const [error, setError] = useState<any>(null); const [hot, setHot] = useState<string | null>(null);
  const load = useCallback(() => api.get('account/storage').then((x) => { setR(x); setError(null); }, setError), []); useEffect(() => { load(); }, []);
  useLive('files', () => { clearTimeout((load as any).t); (load as any).t = setTimeout(load, 500); });
  if (error && !r) return <ErrorState error={error} retry={load} />; if (!r) return <Loading />;
  const get = (k: string): N => (k === 'copies' ? r.copies : k === 'trash' ? r.trash : (r.kinds as any)[k]); const total = PARTS.reduce((s, [k]) => s + get(k).bytes, 0); const parts = PARTS.map(([k, name, c]) => ({ k, name, c, ...get(k) }));
  const empty = async () => { if (!(await os.confirm({ title: 'Empty the Trash?', body: `${plural(r.trash.files, 'file')} (${formatSize(r.trash.bytes)}) will be gone for good, with their earlier copies.`, action: 'Empty the Trash', danger: true }))) return; try { await api.del('files/trash'); os.toast('The Trash is empty.'); } catch (e) { os.fail(e); } load(); };
  const thin = async (days: number) => { const n = days ? r.oldCopies : r.copies; if (!(await os.confirm({ title: days ? 'Remove copies older than 30 days?' : 'Remove all earlier copies?', body: `${plural(n.files, 'copy', 'copies')} (${formatSize(n.bytes)}) will be gone for good. The files themselves stay as they are now.`, action: 'Remove copies', danger: true }))) return; try { const x = await api.post('account/copies/clear', { olderThanDays: days }); os.toast(`${plural(x.removed, 'copy', 'copies')} removed.`); } catch (e) { os.fail(e); } load(); };
  const toTrash = async (n: FileNode) => { try { await files.trash(n.id); os.toast(`“${n.name}” is in the Trash.`, { action: { label: 'Undo', run: () => { files.restore(n.id).then(load, os.fail); } } }); } catch (e) { os.fail(e); } load(); };
  const menu = (e: any, n: FileNode) => openMenu(e, [{ label: 'Open', icon: 'file', run: () => os.openFile(n) }, { label: 'Show in Files', icon: 'files', run: () => os.open('files', { folderId: n.parentId, selectId: n.id }) }, '-', { label: 'Move to Trash', icon: 'trash', danger: true, run: () => toTrash(n) }]);
  return <>
    <Group id="room" title={total ? `${formatSize(total)} on this desk` : 'Nothing stored yet'}>
      {total > 0 && <div className="set-bar" role="img" aria-label={parts.filter((p) => p.bytes).map((p) => `${p.name} ${formatSize(p.bytes)}`).join(', ')}>{parts.filter((p) => p.bytes).map((p) => <i key={p.k} data-c={p.c} className={hot && hot !== p.k ? 'is-dim' : ''} style={{ flexGrow: p.bytes / total }} onPointerEnter={() => setHot(p.k)} onPointerLeave={() => setHot(null)} title={`${p.name}: ${formatSize(p.bytes)}`} />)}</div>}
      <table className="set-room"><tbody>{parts.map((p) => <tr key={p.k} className={hot === p.k ? 'is-hot' : ''} onPointerEnter={() => setHot(p.k)} onPointerLeave={() => setHot(null)}><th scope="row"><i data-c={p.c} />{p.name}</th><td>{p.k === 'copies' ? plural(p.files, 'copy', 'copies') : plural(p.files, 'file')}</td><td>{formatSize(p.bytes)}</td></tr>)}</tbody></table>
      <p className="set-note">Tasks, events and what else the apps keep outside of files: {plural(r.records.files, 'entry', 'entries')}, {formatSize(r.records.bytes)}.</p>
    </Group>
    <Group title="Make room">
      <Row id="trash" title="Trash" hint={r.trash.files ? `${plural(r.trash.files, 'file')}, ${formatSize(r.trash.bytes)}.` : 'It is empty.'}><Button icon="trash" disabled={!r.trash.files} onClick={empty}>Empty the Trash</Button></Row>
      <Row id="copies" title="Earlier copies" hint={r.copies.files ? `Older than 30 days: ${plural(r.oldCopies.files, 'copy', 'copies')}, ${formatSize(r.oldCopies.bytes)}.` : 'Made while you work, so you can go back. There are none yet.'}><Button disabled={!r.oldCopies.files} onClick={() => thin(30)}>Remove old ones</Button><Button variant="quiet" disabled={!r.copies.files} onClick={() => thin(0)}>Remove all</Button></Row>
    </Group>
    <Group id="biggest" title="Biggest files">{r.biggest.length ? <ul className="set-plain set-big">{r.biggest.map((n) => <li key={n.id} onContextMenu={(e) => menu(e, n)}><Icon name={(os.appFor(n)?.icon || 'file') as any} size={18} /><button type="button" className="set-link" onClick={() => os.openFile(n)} title={n.path}><b>{n.name}</b><small>{n.path.split('/').slice(1, -1).join(' / ') || 'Cabinet'}, {formatWhen(n.modifiedAt)}</small></button><span className="set-count">{formatSize(n.size)}</span><Button size="s" variant="quiet" icon="more" aria-label={`More for ${n.name}`} onClick={(e) => menu(e, n)} /></li>)}</ul> : <p className="set-none">Files you save show up here, the biggest first.</p>}</Group>
  </>;
}

export function Take() {
  const me = useMe(); const [copies, setCopies] = useState(false); const [room, setRoom] = useState<Room | null>(null); const [ask, setAsk] = useState(false); useEffect(() => { api.get('account/storage').then(setRoom, () => {}); }, []);
  const live = room ? Object.values(room.kinds).reduce((s, k) => ({ files: s.files + k.files, bytes: s.bytes + k.bytes }), { files: 0, bytes: 0 }) : null; const size = live && room ? live.bytes + room.trash.bytes + (copies ? room.copies.bytes : 0) : 0;
  return <>
    <Group id="export" title="Download everything">
      <p className="set-note">One zip file with your cabinet in its folders, the Trash, and what the apps keep (tasks, events, letters, settings, daybook) as JSON, a text format other programs can read.</p>
      <Row title="With earlier copies" hint={room ? (room.copies.files ? `Adds ${plural(room.copies.files, 'copy', 'copies')}, ${formatSize(room.copies.bytes)}.` : 'There are none yet.') : ' '}><Toggle label="With earlier copies" hideLabel checked={copies} disabled={!room?.copies.files} onChange={setCopies} /></Row>
      <div className="set-buttons"><a className="rk-button is-primary set-download" href={`/api/account/export${copies ? '?copies=1' : ''}`} download onClick={() => os.toast('Packing your desk. The download starts in a moment.')}><Icon name="download" size={18} /><span>Download the zip</span></a>{live && <span className="set-count">{live.files ? `${plural(live.files, 'file')}, at most ${formatSize(size)}` : 'No files yet, only settings and entries'}</span>}</div>
    </Group>
    <Group id="delete" title="Delete the account">
      <p className="set-note">Removes {me.displayName}’s desk from this server: files, copies, entries, settings and every open session. Nobody can bring it back. Download everything first if you want to keep some of it.</p>
      <div className="set-buttons"><Button icon="trash" onClick={() => setAsk(true)} className="set-danger">Delete my account…</Button></div>
    </Group>
    {ask && <Delete files={live?.files || 0} onClose={() => setAsk(false)} />}
  </>;
}
function Delete({ files: n, onClose }: { files: number; onClose: () => void }) {
  const me = useMe(); const [pw, setPw] = useState(''); const [bad, setBad] = useState(''); const [busy, setBusy] = useState(false);
  const go = async () => { if (busy) return; if (!pw) { setBad('Type your password first.'); return; } setBusy(true); try { await api.post('account/delete', { password: pw }); leavePage(); } catch (e: any) { setBad(e.message); setPw(''); setBusy(false); } };
  return <Dialog open onClose={onClose} title="Delete this account for good?" width={420} onSubmit={go} actions={<><Button onClick={onClose}>Keep my account</Button><Button variant="danger" busy={busy} onClick={go}>Delete for good</Button></>}>
    <p className="set-dialog-text">{n ? `${plural(n, 'file')} and everything else ` : 'Everything '}<b>{me.username}</b> has here will be gone at once. This cannot be undone.</p><TextField label="Your password" type="password" autoComplete="current-password" autoFocus value={pw} onChange={(v) => { setPw(v); setBad(''); }} error={bad} />
  </Dialog>;
}

/** The little Markdown that CREDITS.md uses: headings, lists, links, bold, code, tables. */
function Md({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] => s.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|`[^`]+`|https?:\/\/[^\s)|]+)/g).map((p, i) => { const l = /^\[([^\]]+)\]\((https?:[^)]+)\)$/.exec(p); if (l) return <a key={i} href={l[2]} target="_blank" rel="noreferrer noopener">{l[1]}</a>; if (/^https?:/.test(p)) return <a key={i} href={p} target="_blank" rel="noreferrer noopener">{p.replace(/^https?:\/\//, '')}</a>; if (/^\*\*/.test(p)) return <b key={i}>{p.slice(2, -2)}</b>; if (/^`/.test(p)) return <code key={i}>{p.slice(1, -1)}</code>; return p; });
  const out: ReactNode[] = []; let list: string[] = []; let rows: string[][] = []; const flush = () => { if (list.length) out.push(<ul key={out.length}>{list.map((x, i) => <li key={i}>{inline(x)}</li>)}</ul>); if (rows.length) out.push(<div className="set-scroll" key={out.length}><table><tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => (i ? <td key={j}>{inline(c)}</td> : <th key={j}>{inline(c)}</th>))}</tr>)}</tbody></table></div>); list = []; rows = []; };
  for (const line of text.split('\n')) { const l = line.trimEnd(); const h = /^(#+)\s+(.*)/.exec(l); const b = /^\s*[-*]\s+(.*)/.exec(l); if (/^\|/.test(l)) { if (!/^\|[\s:|-]+$/.test(l)) rows.push(l.split('|').slice(1, -1).map((c) => c.trim())); continue; } if (b) { list.push(b[1]); continue; } flush(); if (h) { if (h[1].length > 1) out.push(<h3 key={out.length}>{inline(h[2])}</h3>); } else if (l) out.push(<p key={out.length}>{inline(l)}</p>); }
  flush(); return <div className="set-md">{out}</div>;
}
export function About() {
  const [a, setA] = useState<{ version: string; node: string; credits: string } | null>(null); const [error, setError] = useState<any>(null); const load = () => { api.get('about').then(setA, setError); }; useEffect(load, []); const n = os.apps().length; const has = (id: string) => os.apps().some((x) => x.id === id);
  if (error) return <ErrorState error={error} retry={load} />; if (!a) return <Loading />;
  return <>
    <Group><div className="set-about" data-set="version"><img src="/icon.svg" width="72" height="72" alt="" /><div><h2>Rolltop {a.version}</h2><p>A desk in the browser, with {plural(n, 'app')}. It runs on its own server (Node.js {a.node}); nothing you do here is sent anywhere else.</p><div className="set-buttons">{has('manual') && <Button icon="manual" onClick={() => os.open('manual')}>Open the manual</Button>}{has('monitor') && <Button icon="monitor" onClick={() => os.open('monitor')}>Look into the engine room</Button>}</div></div></div></Group>
    <Group id="credits" title="Credits">{a.credits ? <Md text={a.credits} /> : <p className="set-none">The list of outside work is in CREDITS.md next to the program.</p>}</Group>
  </>;
}
