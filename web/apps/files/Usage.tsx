import { Button, Dialog, Loading } from '@rt/kit';
import { formatSize, plural, type FileNode } from '@rt/sdk';
import { NodeIcon } from './Pane';

const TONE: Record<string, string> = { Documents: 'ink', Pictures: 'plum', Sound: 'rust', Video: 'rose', Other: 'brass' };
/** What takes the room: by kind, the Trash, earlier copies, and the largest files. */
export function Usage({ open, usage, onClose, goTo, emptyTrash, trashCount }: { open: boolean; usage: any; onClose: () => void; goTo: (n: FileNode) => void; emptyTrash: () => void; trashCount: number }) {
  const parts = usage ? [...usage.kinds.map((k: any) => ({ label: k.kind, bytes: k.bytes, note: plural(k.files, 'file'), tone: TONE[k.kind] || 'ink' })), { label: 'Earlier copies', bytes: usage.versions.bytes, note: plural(usage.versions.files, 'copy', 'copies'), tone: 'teal' }, { label: 'Trash', bytes: usage.trash.bytes, note: plural(usage.trash.files, 'file'), tone: 'moss' }].filter((x) => x.bytes > 0) : []; const all = parts.reduce((n, x) => n + x.bytes, 0);
  return <Dialog open={open} onClose={onClose} title="What takes the room" width={460} actions={<><Button icon="trash" disabled={!trashCount} onClick={emptyTrash}>Empty the Trash</Button><Button variant="primary" onClick={onClose}>Done</Button></>}>
    {!usage ? <Loading inline /> : !all ? <p>Nothing takes any room yet.</p> : <div className="fi-room"><p><strong>{formatSize(all)}</strong> in all</p><div className="fi-room-bar" aria-hidden="true">{parts.map((x) => <i key={x.label} style={{ flexGrow: x.bytes, background: `var(--tone-${x.tone})` }} />)}</div>
      <ul>{parts.map((x) => <li key={x.label}><i style={{ background: `var(--tone-${x.tone})` }} /><span>{x.label}</span><small>{x.note}</small><b>{formatSize(x.bytes)}</b></li>)}</ul>
      {usage.largest?.length ? <><h4>Largest files</h4><ul>{usage.largest.map((n: FileNode) => <li key={n.id}><button type="button" onClick={() => goTo(n)}><NodeIcon node={n} size={18} /><span>{n.name}</span><b>{formatSize(n.size)}</b></button></li>)}</ul></> : null}</div>}
  </Dialog>;
}
