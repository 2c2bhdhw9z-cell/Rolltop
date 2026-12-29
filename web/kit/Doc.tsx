// The parts that know about files and ties.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, files, formatSize, formatTime, formatWhen, os, useLive, type FileNode, type FileVersion, type Ref, type Tie, type UseDocument } from '@rt/sdk';
import { Button, IconButton } from './Button';
import { ErrorState, Loading } from './Bits';
import { SearchField } from './Field';
import { fileIcon, Icon } from './icons';
import { Menu } from './Menu';
import { Dialog, Popover } from './Popover';
import { cx } from './util';

/* ---- "Saved 14:02" ---- */

export function SaveState({ doc, className }: { doc: Pick<UseDocument<any>, 'status' | 'error' | 'savedAt' | 'node' | 'saveNow' | 'resolve'>; className?: string }) {
  const { status, error, node } = doc;
  const at = doc.savedAt ?? node?.modifiedAt ?? null;
  let body: ReactNode;
  if (error?.code === 'gone' || node?.trashedAt) {
    body = <><Icon name="trash" size={16} /><span>In the Trash</span>{node ? <Button size="s" variant="quiet" onClick={() => { files.restore(node.id).catch((e) => os.fail(e)); }}>Put back</Button> : null}</>;
  } else if (status === 'conflict') {
    body = (
      <Menu
        align="end" trigger={<Button size="s" variant="quiet" icon="warning" iconAfter="chevron-down">Changed elsewhere</Button>}
        items={[
          { heading: 'This file was also saved somewhere else' },
          { label: 'Keep what is in this window', hint: 'The other one stays under earlier copies', icon: 'check', run: () => { doc.resolve('mine').catch((e) => os.fail(e)); } },
          { label: 'Take the other one', hint: 'What you typed here since then is replaced', icon: 'refresh', run: () => { doc.resolve('theirs').catch((e) => os.fail(e)); } },
        ]}
      />
    );
  } else if (status === 'error') {
    body = <><Icon name={error?.status === 0 ? 'cloud-off' : 'warning'} size={16} /><span>{error?.status === 0 ? 'Offline, not saved yet' : 'Not saved'}</span><Button size="s" variant="quiet" onClick={() => { doc.saveNow().catch((e) => os.fail(e)); }}>Try again</Button></>;
  } else {
    body = <span>{status === 'loading' ? 'Opening' : status === 'saving' ? 'Saving' : status === 'unsaved' ? 'Not saved yet' : at ? `Saved ${formatTime(at)}` : 'Saved'}</span>;
  }
  const bad = status === 'error' || status === 'conflict' || error?.code === 'gone';
  return <span className={cx('rk-savestate', bad && 'is-bad', className)} role="status" data-status={status} title={status === 'saved' && at ? `Saved ${formatWhen(at)}` : undefined}>{body}</span>;
}

/* ---- ties ---- */

const refIcon = (r: Ref) => (r.type === 'file' && r.args?.folderId && !r.args.selectId ? 'folder' : r.type === 'file' ? fileIcon({ name: r.title }) : r.type === 'folder' ? 'folder' : os.apps().find((a) => a.id === r.app)?.icon ?? 'link');
const openRef = async (r: Ref) => {
  try {
    if (r.type === 'file') os.openFile(await files.get(r.id));
    else if (r.app) os.open(r.app, r.args);
  } catch (e) { os.fail(e, 'That could not be opened.'); }
};
type Found = Ref & { detail?: string; icon?: string };

/** What `subject` is tied to, with a way to tie more and to untie. */
export function TiesPanel({ subject, title = 'Tied to', className }: { subject: Ref; title?: string; className?: string }) {
  const [ties, setTies] = useState<Tie[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const run = useRef(0);
  const { type, id } = subject;
  const load = useCallback(async () => {
    const my = ++run.current;
    try { const t = await os.ties.list({ type, id }); if (my === run.current) { setTies(t); setError(null); } } catch (e) { if (my === run.current) setError(e); }
  }, [type, id]);
  useEffect(() => { setTies(null); load(); return () => { run.current++; }; }, [load]);
  useLive('ties', load);
  const add = async (other: Found) => {
    try { await os.ties.add(subject, { type: other.type, id: other.id, title: other.title, app: other.app, args: other.args }); await load(); } catch (e) { os.fail(e, 'That could not be tied.'); }
  };
  const untie = async (t: Tie) => {
    setTies((all) => all && all.filter((x) => x.id !== t.id));
    try { await os.ties.remove(t.id); os.toast(`Untied from ${t.other.title}`, { action: { label: 'Undo', run: () => { add(t.other); } } }); } catch (e) { os.fail(e); load(); }
  };
  return (
    <section className={cx('rk-ties', className)} aria-label={title}>
      <header>
        <Icon name="string" size={18} /><h3>{title}</h3>
        <Popover align="end" width={300} label="Tie to something" trigger={<IconButton icon="plus" label="Tie to something" />}>
          {(close) => <TieFinder subject={subject} have={ties ?? []} onPick={(r) => { close(); add(r); }} />}
        </Popover>
      </header>
      {error && !ties ? <p className="rk-hint is-error">The ties did not load. <button type="button" className="rk-linkish" onClick={load}>Try again</button></p> : null}
      {ties?.length === 0 ? <p className="rk-hint">Nothing yet. Tie it to a file, a task, a day or a letter, and each will show the other.</p> : null}
      {ties?.length ? (
        <ul className="rk-ties-list">
          {ties.map((t) => (
            <li key={t.id}>
              <button type="button" className="rk-tie" onClick={() => openRef(t.other)}><Icon name={refIcon(t.other)} size={18} /><span>{t.other.title || 'Untitled'}</span></button>
              <IconButton icon="untie" size="s" label={`Untie ${t.other.title}`} onClick={() => untie(t)} />
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

function TieFinder({ subject, have, onPick }: { subject: Ref; have: Tie[]; onPick: (r: Found) => void }) {
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Found[] | null>(null);
  const [at, setAt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    const t = setTimeout(async () => {
      try {
        const text = q.trim();
        const list: Found[] = text
          ? ((await api.get(`search?q=${encodeURIComponent(text)}&limit=6`)).groups as { items: any[] }[]).flatMap((g) => g.items).filter((x) => x.id).map((x) => ({ type: x.type, id: x.id, title: x.title, app: x.app, args: x.args, detail: x.detail, icon: x.icon }))
          : (await files.recent(12)).map((n) => ({ type: 'file', id: n.id, title: n.name, app: os.appFor(n)?.id, args: { fileId: n.id }, detail: formatWhen(n.modifiedAt), icon: fileIcon(n) }));
        if (!on) return;
        setFound(list.filter((x) => !(x.type === subject.type && x.id === subject.id) && !have.some((t) => t.other.type === x.type && t.other.id === x.id)));
        setAt(0);
        setFailed(false);
      } catch { if (on) setFailed(true); }
    }, q ? 160 : 0);
    return () => { on = false; clearTimeout(t); };
  }, [q, subject.type, subject.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="rk-tiefinder">
      <SearchField
        value={q} onChange={setQ} placeholder="Find something to tie to" autoFocus onEnter={() => { if (found?.[at]) onPick(found[at]); }}
        onKeyDown={(e) => { if (found?.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); setAt((at + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length); } }}
      />
      {failed ? <p className="rk-hint is-error">The search did not work. Try again in a moment.</p> : null}
      {found && !found.length && !failed ? <p className="rk-hint">{q.trim() ? 'Nothing found.' : 'Type to find a file, a task, a letter and more.'}</p> : null}
      {found?.length ? (
        <div role="listbox" aria-label="Found">
          {!q.trim() ? <div className="rk-menu-heading">Lately used</div> : null}
          {found.map((r, i) => (
            <button key={`${r.type}:${r.id}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} className={cx('rk-menu-item', i === at && 'is-active')} onPointerMove={() => setAt(i)} onClick={() => onPick(r)}>
              <span className="rk-menu-icon"><Icon name={r.icon ?? refIcon(r)} size={18} /></span><span className="rk-menu-label">{r.title || 'Untitled'}{r.detail ? <small>{r.detail}</small> : null}</span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ---- earlier copies ---- */

const isText = (n: FileNode) => /^text\/|json|xml|javascript|markdown/.test(n.mime ?? '') || /\.(md|txt|csv|json|js|ts|css|html|xml|svg|sheet|slides|yml|yaml)$/i.test(n.name);

/** Every earlier copy of a file. Look at one, and bring it back; what is there now becomes a copy too. */
export function VersionsPanel({ fileId, onRestored, title = 'Earlier copies', className }: { fileId: string; onRestored?: (node: FileNode) => void; title?: string; className?: string }) {
  const [data, setData] = useState<{ current: FileNode; versions: FileVersion[] } | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [look, setLook] = useState<FileVersion | null>(null);
  const run = useRef(0);
  const load = useCallback(async () => {
    const my = ++run.current;
    try { const d = await files.versions(fileId); if (my === run.current) { setData(d); setError(null); } } catch (e) { if (my === run.current) setError(e); }
  }, [fileId]);
  useEffect(() => { setData(null); setLook(null); load(); return () => { run.current++; }; }, [load]);
  useLive('files', (m: any) => { if (m?.node?.id === fileId) load(); });
  const bring = async (v: FileVersion) => {
    setBusy(v.rev);
    try {
      const node = await files.restoreVersion(fileId, v.rev);
      setLook(null);
      os.toast(`Brought back the copy from ${formatWhen(v.savedAt)}`, { tone: 'good' });
      onRestored?.(node);
      await load();
    } catch (e) { os.fail(e, 'That copy could not be brought back.'); } finally { setBusy(null); }
  };
  const old = data?.versions.filter((v) => v.rev !== data.current.rev) ?? [];
  return (
    <section className={cx('rk-versions', className)} aria-label={title}>
      <header><Icon name="history" size={18} /><h3>{title}</h3></header>
      {error && !data ? <ErrorState error={error} retry={load} /> : !data ? <Loading inline /> : (
        <ul>
          <li className="is-now"><div><strong>Now</strong><small>{formatWhen(data.current.modifiedAt)}, {formatSize(data.current.size)}</small></div></li>
          {old.map((v) => (
            <li key={v.rev}>
              <div><strong>{formatWhen(v.savedAt)}</strong><small>{formatSize(v.size)}</small></div>
              <Button size="s" variant="quiet" onClick={() => setLook(v)}>Look</Button>
              <Button size="s" busy={busy === v.rev} onClick={() => bring(v)}>Bring back</Button>
            </li>
          ))}
        </ul>
      )}
      {data && !old.length ? <p className="rk-hint">No earlier copies yet. The desk keeps them as you work, a few minutes apart.</p> : null}
      <Dialog
        open={!!look} onClose={() => setLook(null)} width={640} title={look ? `Copy from ${formatWhen(look.savedAt)}` : ''}
        actions={look ? <><Button onClick={() => setLook(null)}>Close</Button><Button variant="primary" busy={busy === look.rev} onClick={() => bring(look)}>Bring this one back</Button></> : null}
      >
        {look && data ? <VersionView node={data.current} version={look} /> : null}
      </Dialog>
    </section>
  );
}

function VersionView({ node, version }: { node: FileNode; version: FileVersion }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const texty = isText(node), url = files.versionUrl(node.id, version.rev);
  useEffect(() => {
    if (!texty) return;
    let on = true;
    setText(null);
    files.versionText(node.id, version.rev).then((t) => on && setText(t), (e) => on && setError(e));
    return () => { on = false; };
  }, [node.id, version.rev, texty]);
  if (error) return <ErrorState error={error} />;
  if (node.mime?.startsWith('image/')) return <img className="rk-version-image" src={url} alt={`${node.name}, earlier copy`} />;
  if (!texty) return <p>There is no preview for this kind of file. It was {formatSize(version.size)}. You can bring it back; what is there now is kept as a copy.</p>;
  return text === null ? <Loading inline /> : <pre className="rk-version-text">{text.length > 200_000 ? `${text.slice(0, 200_000)}\n…` : text || '(empty)'}</pre>;
}
