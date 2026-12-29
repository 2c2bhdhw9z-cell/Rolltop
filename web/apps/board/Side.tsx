import { useEffect, useRef, useState } from 'react';
import { os, plural, type FileNode } from '@rt/sdk';
import { Button, EmptyState, IconButton, openMenu, Tabs, TiesPanel, VersionsPanel } from '@rt/kit';
import type { Engine } from './engine';
import { miniature } from './export';
import { inBox, mid, straightBox, type Frame } from './model';

export function Side({ engine, node, tab, onTab, onClose, onRestored, present, narrow }: { engine: Engine; node: FileNode | null; tab: string; onTab: (t: string) => void; onClose: () => void; onRestored: () => void; present: () => void; narrow: boolean }) {
  const frames = engine.frames(), [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState<number | null>(null);
  const move = (id: string, to: number) => { const l = frames.filter((f) => f.id !== id), f = frames.find((x) => x.id === id); if (!f) return; l.splice(to > frames.indexOf(f) ? to - 1 : to, 0, f); engine.change((put) => l.forEach((x, i) => { if (x.n !== i + 1) put({ ...x, n: i + 1 }); })); };
  const kinds = [...engine.items.values()].reduce<Record<string, number>>((a, i) => { a[i.type] = (a[i.type] ?? 0) + 1; return a; }, {});
  const say: [string, string, string?][] = [['note', 'note'], ['text', 'text'], ['shape', 'shape'], ['link', 'connector'], ['ink', 'stroke'], ['image', 'picture'], ['table', 'table'], ['frame', 'frame'], ['card', 'file card']];
  return (
    <aside className={`app-board-side${narrow ? ' is-over' : ''}`} aria-label="Frames and details">
      <Tabs value={tab} onChange={onTab} tabs={[{ id: 'frames', label: 'Frames', count: frames.length }, { id: 'details', label: 'Details' }]} after={<IconButton icon="close" size="s" label="Close" onClick={onClose} />} />
      {tab === 'frames' ? (!frames.length ? <EmptyState icon="crop" title="No frames" body="A frame holds a part of the board together. The show goes from frame to frame, in the order of this list." action={{ label: 'Draw a frame', icon: 'crop', run: () => { engine.setTool('frame'); if (narrow) onClose(); } }} /> : <>
        <ol className="app-board-frames" onDragOver={(e) => { if (drag) e.preventDefault(); }}>
          {frames.map((f, i) => (
            <li key={f.id} draggable className={over === i && drag ? 'is-target' : undefined} onDragStart={(e) => { setDrag(f.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-board-frame', f.id); }} onDragEnd={() => { setDrag(null); setOver(null); }}
              onDragOver={() => setOver(i)} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (drag) { const r = e.currentTarget.getBoundingClientRect(); move(drag, e.clientY > r.top + r.height / 2 ? i + 1 : i); } setDrag(null); setOver(null); }}
              onContextMenu={(e) => openMenu(e, [{ label: 'Show from here', icon: 'play', run: () => engine.startShow(i) }, { label: 'Earlier in the show', icon: 'arrow-up', disabled: i === 0, run: () => move(f.id, i - 1) }, { label: 'Later in the show', icon: 'arrow-down', disabled: i === frames.length - 1, run: () => move(f.id, i + 2) }])}>
              <button type="button" onClick={() => { engine.goTo(engine.boxOf(f)); engine.select([f.id]); if (narrow) onClose(); }}><Thumb engine={engine} f={f} /><span>{i + 1}. {f.title || 'Without a name'}</span></button>
              <span className="app-board-updown"><IconButton size="s" icon="arrow-up" label={`${f.title}: earlier in the show`} disabled={i === 0} onClick={() => move(f.id, i - 1)} /><IconButton size="s" icon="arrow-down" label={`${f.title}: later in the show`} disabled={i === frames.length - 1} onClick={() => move(f.id, i + 2)} /></span>
            </li>
          ))}
        </ol>
        <div className="app-board-sidefoot"><Button icon="play" variant="primary" wide onClick={present}>Show {plural(frames.length, 'frame')}</Button></div></>)
        : <div className="app-board-details">
          <p>{engine.items.size ? say.filter(([k]) => kinds[k]).map(([k, n]) => plural(kinds[k], n)).join(', ') : 'Nothing on this board yet'}</p>
          {node ? <><TiesPanel subject={{ type: 'file', id: node.id, title: node.name, app: 'board', args: { fileId: node.id } }} /><VersionsPanel fileId={node.id} onRestored={onRestored} /><Button size="s" icon="folder" onClick={() => os.open('files', { folderId: node.parentId, selectId: node.id })}>Show in Files</Button></> : null}
        </div>}
    </aside>
  );
}

function Thumb({ engine, f }: { engine: Engine; f: Frame }) {
  const ref = useRef<HTMLCanvasElement>(null), v = engine.sent;
  useEffect(() => {
    const t = setTimeout(() => { if (!ref.current) return; const pics = new Map(); const items = [...engine.items.values()].filter((i) => i.id === f.id || i.type === 'link' || inBox(mid(i), f)); const ids = new Set(items.map((i) => i.id)); const list = items.filter((i) => i.type !== 'link' || ((!i.a.id || ids.has(i.a.id)) && (!i.b.id || ids.has(i.b.id)))); for (const i of list) if (i.type === 'image') { const p = engine.picture(i); if (typeof p !== 'string') pics.set(i.file, p); } miniature(ref.current, list, engine.look, { box: straightBox(f), bare: true, pad: 3, pics }); }, 250);
    return () => clearTimeout(t);
  }, [engine, f, v, engine.look]);
  return <canvas ref={ref} aria-hidden="true" />;
}
