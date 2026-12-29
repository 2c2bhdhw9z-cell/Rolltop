// The open tape: a file in /Tapes. A new tape becomes a file with the first thing written on it, not before.
import { useCallback, useEffect, useRef, useState } from 'react';
import { files, getSetting, os, setSetting, useDocument, type AppProps } from '@rt/sdk';
import { fromText, toText } from './engine/tape.ts';

export interface Spot { line: number; caret: number }
interface Step { lines: string[]; at: Spot }
const tapeName = () => `Tape ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}.tape`;

export function useTape({ win, args }: AppProps) {
  const [fileId, setFile] = useState<string | null>(() => args.fileId || (args.new ? null : win.state.fileId || getSetting<string | null>('calculator.last', null)));
  const [draft, setDraft] = useState<string[]>(['']); const latest = useRef(draft); const adopt = useRef(false); const making = useRef<Promise<void> | null>(null); const timer = useRef<any>(0); const run = useRef(0);
  const doc = useDocument<string[]>(fileId, { parse: fromText, serialize: toText, win });
  const past = useRef<Step[]>([]); const next = useRef<Step[]>([]); const last = useRef({ tag: '', at: 0 }); const [, tick] = useState(0);
  const onDraft = !fileId || adopt.current; const lines = onDraft ? draft : doc.value;
  const linesRef = useRef<string[]>(['']); linesRef.current = lines ?? [''];

  const open = useCallback((id: string | null) => { run.current++; clearTimeout(timer.current); adopt.current = false; making.current = null; past.current = []; next.current = []; latest.current = ['']; setDraft(['']); setFile(id); win.setState({ fileId: id }); if (id) setSetting('calculator.last', id); }, [win]);
  const seen = useRef(args); useEffect(() => { if (args === seen.current) return; seen.current = args; if (args.fileId) open(args.fileId); else if (args.new) open(null); }, [args]);
  // The tape of last time may be gone: then start a clean one, unless it was asked for by name.
  useEffect(() => { if (fileId && !onDraft && doc.error && doc.value === undefined && !args.fileId) open(null); }, [doc.error, doc.value]);
  useEffect(() => { if (fileId && doc.value !== undefined && !adopt.current) { win.setState({ fileId }); setSetting('calculator.last', fileId); } }, [fileId, doc.value !== undefined]);

  const make = useCallback(() => {
    clearTimeout(timer.current); if (making.current) return making.current; if (!latest.current.some((l) => l.trim())) return Promise.resolve(); const mine = run.current;
    return (making.current = (async () => { try { const folder = await files.ensure('/Tapes'); const node = await files.create(folder.id, tapeName(), toText(latest.current), { onConflict: 'rename' }); if (mine !== run.current) return; adopt.current = true; setFile(node.id); win.setState({ fileId: node.id }); setSetting('calculator.last', node.id); } catch (e) { making.current = null; os.fail(e, 'The tape could not be saved.'); } })());
  }, [win]);
  useEffect(() => { if (adopt.current && doc.value !== undefined) { adopt.current = false; doc.set(latest.current); tick((n) => n + 1); } }, [doc.value]);
  useEffect(() => win.onBeforeClose(async () => { if (!fileId) await make(); return true; }), [win, fileId, make]);
  useEffect(() => { past.current = []; next.current = []; tick((n) => n + 1); }, [doc.external]);

  const put = (l: string[]) => { if (l === linesRef.current) return; linesRef.current = l; if (!fileId || adopt.current) { latest.current = l; setDraft(l); if (!fileId) { clearTimeout(timer.current); timer.current = setTimeout(make, 500); } } else doc.set(l); };
  /** `tag` joins quick changes of the same kind into one step back. */
  const set = (l: string[], at: Spot, tag = '') => { const t = Date.now(); if (!(tag && last.current.tag === tag && t - last.current.at < 1200)) past.current = [...past.current, { lines: linesRef.current, at }].slice(-300); last.current = { tag, at: t }; next.current = []; put(l); tick((n) => n + 1); };
  const go = (from: typeof past, to: typeof past, at: Spot): Spot | null => { const s = from.current[from.current.length - 1]; if (!s) return null; from.current = from.current.slice(0, -1); to.current = [...to.current, { lines: linesRef.current, at }]; last.current = { tag: '', at: 0 }; put(s.lines); tick((n) => n + 1); return s.at; };
  return { doc, fileId, lines, linesRef, set, open, draft: onDraft, loading: !!fileId && !onDraft && doc.value === undefined && !doc.error, undo: (at: Spot) => go(past, next, at), redo: (at: Spot) => go(next, past, at), canUndo: past.current.length > 0, canRedo: next.current.length > 0 };
}
export type TapeDoc = ReturnType<typeof useTape>;
