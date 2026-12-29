import { useEffect, useMemo, useRef, useState } from 'react';
import { files, formatWhen, os, stem, useFilesByEnding, type AppProps, type FileNode } from '@rt/sdk';
import { Button, EmptyState, ErrorState, Icon, Loading, openMenu, SearchField } from '@rt/kit';
import { readLook } from './colours';
import { Editor } from './Editor';
import { miniature } from './export';
import { emptyBoard, parseBoard, serializeBoard, type Item } from './model';
import { TEMPLATES, type Template } from './templates';
import './style.css';

const dayName = () => new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
export async function createBoard(t: Template | null, folderId?: string): Promise<FileNode> {
  const folder = folderId || (await files.ensure('/Boards')).id;
  const node = await files.create(folder, `${t ? `${t.name}, ${dayName()}` : `Board of ${dayName()}`}.board`, serializeBoard({ ...emptyBoard(), items: t ? t.make() : [] }));
  // A blank board takes its name from the first words on it, until somebody names it.
  if (!t) await files.update(node.id, { meta: { ...node.meta, unnamed: true } }).catch(() => {});
  return node;
}

export default function Board({ win, args }: AppProps) {
  const fileId: string | null = win.state.home ? null : win.state.fileId ?? args.fileId ?? null;
  const [error, setError] = useState<unknown>(null);
  const making = useRef(false);
  const wantsNew = !fileId && !win.state.home && (args.new || args.template);
  const make = async (t: Template | null) => {
    if (making.current) return;
    making.current = true; setError(null);
    try { const n = await createBoard(t, args.folderId); win.setState({ fileId: n.id, home: false, cam: null }); } catch (e) { setError(e); os.fail(e, 'The board could not be made.'); } finally { making.current = false; }
  };
  useEffect(() => { if (wantsNew) make(TEMPLATES.find((t) => t.id === args.template) ?? null); }, [wantsNew]); // eslint-disable-line react-hooks/exhaustive-deps
  if (fileId) return <Editor key={fileId} win={win} fileId={fileId} onHome={() => win.setState({ home: true, fileId: null, cam: null })} />;
  if (wantsNew) return <div className="app-board">{error ? <ErrorState error={error} retry={() => make(null)} title="The board could not be made" /> : <Loading label="Getting a new board" />}</div>;
  return <Home onOpen={(id) => win.setState({ fileId: id, home: false, cam: null })} onMake={make} title={win.setTitle} />;
}

function Home({ onOpen, onMake, title }: { onOpen: (id: string) => void; onMake: (t: Template | null) => void; title: (t: string) => void }) {
  const { items, loading, error, reload } = useFilesByEnding(['.board']);
  const [q, setQ] = useState('');
  useEffect(() => { title('Board'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const list = useMemo(() => items.filter((n) => n.name.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => Number(b.starred) - Number(a.starred) || b.modifiedAt - a.modifiedAt), [items, q]);
  const menu = (e: React.MouseEvent, n: FileNode) => openMenu(e, [
    { label: 'Open', icon: 'board', run: () => onOpen(n.id) },
    { label: n.starred ? 'Take the star away' : 'Star', icon: 'star', run: () => { files.update(n.id, { starred: !n.starred }).catch((x) => os.fail(x)); } },
    { label: 'Rename', icon: 'pencil', run: async () => { const v = await os.prompt({ title: 'Rename the board', label: 'Name', value: stem(n.name), action: 'Rename' }); if (v?.trim()) files.update(n.id, { name: `${v.trim()}.board`, meta: { ...n.meta, unnamed: undefined } }).catch((x) => os.fail(x)); } },
    { label: 'Make a copy', icon: 'copy', run: () => { files.copy(n.id).catch((x) => os.fail(x)); } },
    { label: 'Show in Files', icon: 'folder', run: () => os.open('files', { folderId: n.parentId, selectId: n.id }) }, '-',
    { label: 'Move to Trash', icon: 'trash', danger: true, run: async () => { try { await files.trash(n.id); os.toast(`Moved ${stem(n.name)} to the Trash`, { action: { label: 'Undo', run: () => { files.restore(n.id).catch((x) => os.fail(x)); } } }); } catch (x) { os.fail(x); } } },
  ]);
  return (
    <div className="app-board app-board-home">
      <section aria-label="Start a board">
        <h2>Start a board</h2>
        <div className="app-board-starts">
          <button type="button" className="app-board-start is-blank" onClick={() => onMake(null)}><span className="app-board-start-pic"><Icon name="plus" size={28} /></span><b>New board</b><small>Empty, without end</small></button>
          {TEMPLATES.map((t) => <button key={t.id} type="button" className="app-board-start" onClick={() => onMake(t)}><Mini items={t.make} /><b>{t.name}</b><small>{t.hint}</small></button>)}
        </div>
      </section>
      <section aria-label="Your boards">
        <div className="app-board-homehead"><h2>Your boards</h2>{items.length > 6 ? <SearchField value={q} onChange={setQ} placeholder="Find a board" /> : null}</div>
        {error ? <ErrorState error={error} retry={reload} /> : loading && !items.length ? <Loading /> : !items.length ? <EmptyState icon="board" title="No boards yet" body="A board is a sheet without edges. Put notes on it, draw, connect things, and move them until they make sense." action={{ label: 'New board', icon: 'plus', run: () => onMake(null) }} />
          : !list.length ? <p className="app-board-none">No board has “{q}” in its name.</p>
            : <ul className="app-board-list">{list.map((n) => <li key={n.id}><button type="button" onClick={() => onOpen(n.id)} onContextMenu={(e) => menu(e, n)}><Mini file={n} /><span><b>{stem(n.name)}{n.starred ? <Icon name="star-filled" size={14} title="Starred" /> : null}</b><small>{formatWhen(n.modifiedAt)}</small></span></button><Button size="s" variant="quiet" icon="more" aria-label={`More for ${stem(n.name)}`} onClick={(e) => menu(e, n)} /></li>)}</ul>}
      </section>
    </div>
  );
}

/** A real little picture of what is on the board, drawn when it comes into view. */
function Mini({ items, file }: { items?: () => Item[]; file?: FileNode }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let list: Item[] | null = null, on = true, begun = false;
    const paint = () => { if (on && list && el.isConnected) miniature(el, list, readLook(el), { pad: 8 }); };
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting || begun) return;
      begun = true; io.disconnect();
      try { list = items ? items() : parseBoard(await files.readText(file!.id)).items; await document.fonts.ready; paint(); } catch { /* the name still says what it is */ }
    });
    io.observe(el);
    const mo = new MutationObserver(() => setTimeout(paint)); mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-light'] });
    return () => { on = false; io.disconnect(); mo.disconnect(); };
  }, [file?.id, file?.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  return <canvas ref={ref} className="app-board-mini" aria-hidden="true" />;
}
