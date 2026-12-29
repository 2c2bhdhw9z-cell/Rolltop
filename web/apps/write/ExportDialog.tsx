import { useState } from 'react';
import type { Node as PMNode } from 'prosemirror-model';
import { files, os } from '@rt/sdk';
import { Button, Dialog } from '@rt/kit';
const KINDS = [{ id: 'docx', label: 'Word', hint: 'For Word, Pages, LibreOffice and Google Docs' }, { id: 'html', label: 'Web page', hint: 'One file with everything in it' }, { id: 'md', label: 'Markdown', hint: 'For Notes and other text programs' }, { id: 'txt', label: 'Plain text', hint: 'Only the words' }] as const;
export function ExportDialog({ open, onClose, doc, name, folderId }: { open: boolean; onClose: () => void; doc: PMNode; name: string; folderId: string }) {
  const [kind, setKind] = useState<(typeof KINDS)[number]['id']>('docx'); const [busy, setBusy] = useState('');
  const make = async () => { const out = await import('./out'); return kind === 'docx' ? (await import('./docx')).toDocx(await out.selfContained(doc), name) : new Blob([kind === 'html' ? out.toHtml(await out.selfContained(doc), name) : kind === 'md' ? out.toMarkdown(doc) : out.toPlain(doc)], { type: 'text/plain' }); };
  const go = async (where: string) => { setBusy(where); try { const b = await make(); if (where === 'down') { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `${name}.${kind}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); } else { const n = await files.create(folderId, `${name}.${kind}`, b); os.toast(`${n.name} is in the cabinet`, { action: { label: 'Show', run: () => os.open('files', { folderId: n.parentId, selectId: n.id }) } }); } onClose(); } catch (e) { os.fail(e, 'The export did not work.'); } finally { setBusy(''); } };
  return <Dialog open={open} onClose={onClose} title="Export" width={440} actions={<><Button busy={busy === 'cabinet'} icon="folder" onClick={() => go('cabinet')}>Put in the cabinet</Button><Button variant="primary" busy={busy === 'down'} icon="download" onClick={() => go('down')}>Download</Button></>}>
    <div className="app-write wr-kinds" role="radiogroup" aria-label="Kind of file">{KINDS.map((k) => <button key={k.id} type="button" role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)}><strong>{k.label} <i>.{k.id}</i></strong><small>{k.hint}</small></button>)}</div></Dialog>;
}
