import { useEffect, useRef, useState } from 'react';
import { ending, files, os, type AppProps } from '@rt/sdk';
import { Loading } from '@rt/kit';
import { Editor } from './Editor';
import { Start } from './Start';
import { createDoc } from './make';
import './style.css';

export default function Write({ win, args }: AppProps) {
  const fileId = win.state.fileId as string | undefined; const [busy, setBusy] = useState(!fileId && !!(args.new || args.fileId)); const began = useRef(false);
  const open = (id: string | null) => win.setState({ fileId: id, at: null, top: 0 });
  useEffect(() => {
    if (fileId || began.current) return; began.current = true; if (!args.new && !args.fileId) return;
    (async () => {
      try {
        if (args.fileId) { const node = await files.get(args.fileId); if (ending(node.name) === '.doc') open(node.id); else { const { importNode } = await import('./out'); open((await importNode(node)).id); } }
        else open((await createDoc(args.template || 'blank', args.folderId)).id);
      } catch (e) { os.fail(e, 'That document could not be opened.'); } finally { setBusy(false); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!fileId) win.setTitle('Write'); }, [fileId]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="app-write">{fileId ? <Editor key={fileId} win={win} fileId={fileId} onHome={() => open(null)} /> : busy ? <Loading label="Opening the document" /> : <Start win={win} onOpen={open} />}</div>;
}
