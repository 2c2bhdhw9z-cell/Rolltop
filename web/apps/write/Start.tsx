import { useRef, useState } from 'react';
import { ending, files, formatWhen, os, stem, useFilesByEnding, type FileNode, type Win } from '@rt/sdk';
import { Button, EmptyState, ErrorState, Icon, IconButton, List, Loading, SearchField, openMenu } from '@rt/kit';
import { TEMPLATES } from './templates';
import { createDoc } from './make';

/** A tiny sheet drawn from a line code: t title, s subtitle, h heading, l line, b block, r right, k tick, g gap. */
function Mini({ code }: { code: string }) {
  let y = 9; const bits = code.split(' ').filter(Boolean).map((c, i) => { const w = Number(c[1] || 0) * 7.2; const k = c[0]; if (k === 'g') { y += 5; return null; } const h = k === 't' ? 4 : k === 'h' ? 3 : 1.6; const at = y; y += h + 3; return <g key={i} className={`is-${k}`}>{k === 'k' ? <rect x="8" y={at - 0.8} width="3" height="3" fill="none" strokeWidth=".8" /> : null}<rect x={k === 'r' ? 52 - w : k === 'k' ? 14 : 8} y={at} width={w || 40} height={h} rx=".6" /></g>; });
  return <svg viewBox="0 0 60 84" aria-hidden="true">{code ? bits : <path d="M30 34v16M22 42h16" className="is-plus" />}</svg>;
}
export function Start({ win, onOpen }: { win: Win; onOpen: (id: string) => void }) {
  const { items, loading, error, reload } = useFilesByEnding(['.doc']); const [q, setQ] = useState(''); const [busy, setBusy] = useState(''); const input = useRef<HTMLInputElement>(null);
  const make = async (id: string) => { setBusy(id); try { onOpen((await createDoc(id)).id); } catch (e) { os.fail(e, 'The document could not be made.'); setBusy(''); } };
  const take = async (n: FileNode | null) => { if (!n) return; if (ending(n.name) === '.doc') return onOpen(n.id); setBusy('import'); try { onOpen((await (await import('./out')).importNode(n)).id); } catch (e: any) { os.toast(e.message || 'That file could not be read.', { tone: 'bad' }); setBusy(''); } };
  const upload = async (f?: File) => { if (!f) return; setBusy('import'); try { onOpen((await (await import('./out')).importBlob(f.name, f, (await files.ensure('/Documents')).id)).id); } catch (e: any) { os.toast(e.message || 'That file could not be read.', { tone: 'bad' }); setBusy(''); } };
  const shown = items.filter((n) => n.name.toLowerCase().includes(q.trim().toLowerCase()));
  const menu = (n: FileNode) => [
    { label: 'Open', icon: 'write', run: () => onOpen(n.id) }, { label: 'Open in a new window', icon: 'window', run: () => os.open('write', { fileId: n.id }) }, { label: 'Show in Files', icon: 'folder', run: () => os.open('files', { folderId: n.parentId, selectId: n.id }) }, '-' as const,
    { label: 'Rename', icon: 'pencil', run: async () => { const name = await os.prompt({ title: 'Rename the document', label: 'Name', value: stem(n.name), action: 'Rename' }); if (name?.trim()) files.update(n.id, { name: `${name.trim()}.doc`, meta: { ...n.meta, autoName: false } }).catch((e) => os.fail(e)); } },
    { label: 'Make a copy', icon: 'copy', run: () => { files.copy(n.id).catch((e) => os.fail(e)); } }, '-' as const,
    { label: 'Move to Trash', icon: 'trash', danger: true, run: async () => { try { await files.trash(n.id); os.toast(`${stem(n.name)} moved to the Trash`, { action: { label: 'Undo', run: () => { files.restore(n.id); } } }); } catch (e) { os.fail(e); } } },
  ];
  const wide = win.width > 620;
  return (
    <div className="wr-start">
      <section className="wr-models" aria-label="Start a document">
        <header><h2>Start with</h2><span className="rk-spacer" /><Button size="s" icon="folder-open" busy={busy === 'import'} onClick={async () => take(await os.pickFile({ title: 'Open a text', folder: (await files.ensure('/Documents')).id, endings: ['.doc', '.docx', '.md', '.txt', '.html', '.htm'] }))}>Open from the cabinet</Button><Button size="s" icon="upload" onClick={() => input.current?.click()}>{wide ? 'Bring in from this computer' : 'Bring in'}</Button>
          <input ref={input} type="file" hidden accept=".docx,.md,.txt,.html,.htm" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} /></header>
        <div className="wr-sheets">{TEMPLATES.map((t) => <button key={t.id} type="button" disabled={!!busy} onClick={() => make(t.id)} aria-label={`${t.label}: ${t.hint}`}><Mini code={t.lines} /><strong>{t.label}</strong><small>{t.hint}</small></button>)}</div>
      </section>
      <section className="wr-docs" aria-label="Your documents">
        <header><h2>Your documents</h2><span className="rk-spacer" />{items.length > 5 ? <SearchField value={q} onChange={setQ} placeholder="Find by name" /> : null}</header>
        {loading ? <Loading inline /> : error ? <ErrorState error={error} retry={reload} /> : !items.length ? <EmptyState icon="write" title="Nothing written yet" body="Take a sheet from above. It is saved as you type, and it names itself after its first line." action={<Button variant="primary" icon="plus" onClick={() => make('blank')}>New document</Button>} />
          : !shown.length ? <p className="wr-dim">No document is called that.</p>
            : <List items={shown} rowHeight={48} label="Documents" onOpen={(n: FileNode) => onOpen(n.id)} render={(n: FileNode) => (
              <div className="wr-docrow" onContextMenu={(e) => openMenu(e, menu(n))}><button type="button" onClick={() => onOpen(n.id)}><Icon name="file-text" /><span><strong>{stem(n.name)}</strong><small>{n.path.split('/').slice(0, -1).join('/') || '/'}</small></span><time>{formatWhen(n.modifiedAt)}</time></button><IconButton icon="more" label={`More for ${stem(n.name)}`} onClick={(e) => openMenu(e, menu(n))} /></div>)} />}
      </section>
    </div>
  );
}
