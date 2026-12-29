import { useEffect, useRef, useState } from 'react';
import { Button, IconButton } from '@rt/kit';
import { formatSize, os, type FileNode } from '@rt/sdk';
import * as ops from './ops';
import { Preview } from './Preview';

/** Quick look: Space opens and closes it, the arrows go through the list. */
export function Look({ nodes, at, onMove, onClose, onOpen, onTrash }: { nodes: FileNode[]; at: FileNode; onMove: (n: FileNode) => void; onClose: () => void; onOpen: (n: FileNode) => void; onTrash: (n: FileNode) => void }) {
  const ref = useRef<HTMLDivElement>(null); const [id, setId] = useState(at.id); useEffect(() => setId(at.id), [at.id]); useEffect(() => { ref.current?.focus({ preventScroll: true }); }, []);
  const i = Math.max(0, nodes.findIndex((n) => n.id === id)); const node = nodes[i] || at; const step = (by: number) => { const n = nodes[i + by]; if (n) { setId(n.id); onMove(n); ref.current?.focus({ preventScroll: true }); } }; const app = node.kind === 'file' ? os.appFor(node) : null;
  const key = (e: React.KeyboardEvent) => {
    const t = e.target as HTMLElement; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); return; } if (t.matches('input,video')) return;
    if (e.key === ' ' && !t.matches('button')) { e.preventDefault(); onClose(); } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { if (e.key === 'ArrowDown' && t.closest('.fi-look-body')) return; e.preventDefault(); step(1); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { if (e.key === 'ArrowUp' && t.closest('.fi-look-body')) return; e.preventDefault(); step(-1); }
    else if (e.key === 'Enter' && !t.matches('button')) { e.preventDefault(); onClose(); onOpen(node); } else if (e.key === 'Delete' && !node.trashedAt) { e.preventDefault(); onTrash(node); }
  };
  return <div ref={ref} className="fi-look" role="dialog" aria-label={`Quick look at ${node.name}`} tabIndex={-1} onKeyDown={key}>
    <header><h3 title={node.name}>{node.name}</h3><small>{node.kind === 'file' ? formatSize(node.size) : ''}{nodes.length > 1 ? `${node.kind === 'file' ? ', ' : ''}${i + 1} of ${nodes.length}` : ''}</small><span className="fi-grow" />
      <IconButton icon="chevron-left" label="The one before" disabled={i === 0} onClick={() => step(-1)} /><IconButton icon="chevron-right" label="The next one" disabled={i >= nodes.length - 1} onClick={() => step(1)} />{node.trashedAt ? null : <IconButton icon="download" label="Download" onClick={() => ops.download([node])} />}
      {(app || node.kind === 'folder') && !node.trashedAt ? <Button size="s" variant="primary" onClick={() => { onClose(); onOpen(node); }}>{app ? `Open in ${app.name}` : 'Open'}</Button> : null}<IconButton icon="close" label="Close" onClick={onClose} /></header>
    <div className="fi-look-body"><Preview key={node.id} node={node} big onOpen={(n) => { onClose(); onOpen(n); }} /></div></div>;
}
