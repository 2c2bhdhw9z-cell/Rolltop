import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Dialog, ErrorState, IconButton, Loading, Menu, Popover, SaveState, Segmented, Select, Spacer, TiesPanel, Toolbar, ToolbarGroup, VersionsPanel } from '@rt/kit';
import { files, formatWhen, os, stem, useFolder, useKeys, useSetting, type AppProps, type FileNode } from '@rt/sdk';
import { DEFAULTS, plainShow, run, type Line, type TapeOptions } from './engine/tape.ts';
import { useTape } from './useTape.ts';
import { Tape, type TapeHandle } from './Tape.tsx';
import { Machine } from './Pads.tsx';
import { Graph } from './Graph.tsx';
import { Bits, type BitsState } from './Bits.tsx';
import './style.css';

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
function printTape(title: string, lines: Line[]) {
  const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; f.setAttribute('aria-hidden', 'true');
  f.srcdoc = `<!doctype html><title>${esc(title)}</title><style>body{font:12pt/1.5 system-ui,sans-serif;color:#000;margin:0}h1{font-size:15pt;margin:0 0 4pt}p{margin:0 0 12pt;color:#444;font-size:10pt}table{width:100%;max-width:130mm;border-collapse:collapse;font-variant-numeric:tabular-nums}td{padding:2pt 0;vertical-align:top}td:first-child{width:9mm;color:#666;font-size:9pt}td:last-child{text-align:right;padding-left:8mm;font-weight:600}tr.h td{font-weight:700;padding-top:8pt}tr.t td{border-top:1px solid #000}tr.e td:last-child{font-weight:400;font-style:italic}</style><h1>${esc(title)}</h1><p>${esc(new Date().toLocaleString())}</p><table>${lines.map((l, i) => `<tr class="${l.kind === 'heading' ? 'h' : /^\s*(total|sum|subtotal)\b/i.test(l.text) ? 't' : l.error ? 'e' : ''}"><td>${l.kind === 'calc' ? i + 1 : ''}</td><td>${esc(l.kind === 'heading' ? l.text.replace(/^\s*#+\s*/, '') : l.text) || '&nbsp;'}</td><td>${esc(l.error ?? (l.kind === 'rate' ? '' : l.show))}</td></tr>`).join('')}</table>`;
  f.onload = () => { const w = f.contentWindow!; w.onafterprint = () => f.remove(); w.focus(); w.print(); setTimeout(() => f.remove(), 60000); }; document.body.append(f);
}

export default function Calculator(props: AppProps) {
  const { win } = props; const tape = useTape(props); const { doc } = tape; const hand = useRef<TapeHandle>(null); const [live, setLive] = useState<Line | null>(null); const [details, setDetails] = useState(false);
  const [saved, save] = useSetting<Partial<TapeOptions>>('calculator.style', {}); const options = useMemo<TapeOptions>(() => ({ ...DEFAULTS, dayFirst: !/^en-US/.test(navigator.language), ...saved }), [saved]); const setOptions = (o: Partial<TapeOptions>) => save({ ...saved, ...o });
  const view: 'tape' | 'graph' | 'bits' = win.state.view ?? 'tape'; const setView = (v: string) => win.setState({ view: v }); const [bits, setBits] = useSetting<BitsState>('calculator.bits', { v: '0', size: 32, signed: true, expr: '' });
  const folder = useFolder('/Tapes'); const tapes = folder.items.filter((n) => n.kind === 'file' && n.name.endsWith('.tape')).sort((a, b) => b.modifiedAt - a.modifiedAt); const title = doc.node ? stem(doc.node.name) : 'New tape';
  useEffect(() => { win.setTitle(view === 'tape' && doc.node ? title : 'Calculator'); }, [view, title, !!doc.node]);
  const lines = () => run((tape.lines ?? []).slice(0, (tape.lines ?? []).findLastIndex((l) => !!l.trim()) + 1), options);
  const print = () => { const l = lines(); if (!l.length) { os.toast('The tape is still empty.'); return; } printTape(title, l); };
  const rename = async () => { if (!doc.node) return; const n = await os.prompt({ title: 'Rename tape', label: 'Name', value: stem(doc.node.name), action: 'Rename', check: (t) => (t.includes('/') ? 'A name cannot contain a slash.' : null) }); if (n) try { await doc.rename(`${n.trim()}.tape`); } catch (e) { os.fail(e, 'The tape could not be renamed.'); } };
  const csv = async () => { const q = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s); const to = await os.pickSave({ title: 'Save as CSV', name: `${title}.csv`, ending: '.csv', folder: '/Tapes' }); if (!to) return; try { await files.create(to.parentId, to.name, `Line,Calculation,Result\n${lines().map((l, i) => [String(i + 1), q(l.text), q(l.value ? plainShow(l.value, options) : '')].join(',')).join('\n')}\n`, { onConflict: 'replace' }); os.toast(`Saved ${to.name}`); } catch (e) { os.fail(e, 'The file could not be saved.'); } };
  const bin = async (n: FileNode) => { await doc.saveNow(); try { await files.trash(n.id); tape.open(null); os.toast('Tape moved to the Trash', { action: { label: 'Undo', run: () => files.restore(n.id).then(() => tape.open(n.id)) } }); } catch (e) { os.fail(e, 'The tape could not be moved.'); } };
  const fresh = () => { tape.open(null); setView('tape'); setTimeout(() => hand.current?.focus(), 60); };
  const pick = async () => { const n = await os.pickFile({ title: 'Open a tape', endings: ['.tape'], folder: '/Tapes' }); if (n) { tape.open(n.id); setView('tape'); } };
  useKeys(win, { 'mod+p': print, 'mod+s': () => { doc.saveNow(); }, 'mod+z': () => hand.current?.undo(), 'mod+shift+z': () => hand.current?.redo(), 'mod+y': () => hand.current?.redo(), 'alt+n': fresh });
  const toTape = (t: string) => { setView('tape'); setTimeout(() => hand.current?.addLine(t), 40); };
  return (
    <div className="app-calculator">
      <Toolbar label="Calculator">
        <Segmented label="View" value={view} onChange={setView} options={[{ value: 'tape', label: 'Tape' }, { value: 'graph', label: 'Graph' }, { value: 'bits', label: 'Bits' }]} />
        {view === 'tape' ? <><Menu trigger={<Button variant="quiet" iconAfter="chevron-down" className="calc-title">{title}</Button>} label="Tapes" items={() => [{ label: 'New tape', icon: 'plus', keys: 'alt+n', run: fresh }, { label: 'Rename', icon: 'edit', disabled: !doc.node, run: rename }, { label: 'Ties and earlier copies', icon: 'history', disabled: !doc.node, run: () => setDetails(true) }, { label: 'Save as CSV', icon: 'file-sheet', run: csv }, { label: 'Move to Trash', icon: 'trash', danger: true, disabled: !doc.node, run: () => bin(doc.node!) }, ...(tapes.length ? ['-' as const, { heading: 'Tapes' }, ...tapes.slice(0, 10).map((n) => ({ label: stem(n.name), hint: formatWhen(n.modifiedAt), checked: n.id === tape.fileId, run: () => tape.open(n.id) })), { label: 'Open another', icon: 'folder-open', run: pick }] : [])]} />
          <Spacer />{doc.node ? <SaveState doc={doc} /> : null}<ToolbarGroup><IconButton icon="undo" label="Undo" keys="mod+z" disabled={!tape.canUndo} onMouseDown={(e) => e.preventDefault()} onClick={() => hand.current?.undo()} /><IconButton icon="redo" label="Redo" keys="mod+shift+z" disabled={!tape.canRedo} onMouseDown={(e) => e.preventDefault()} onClick={() => hand.current?.redo()} /><IconButton icon="print" label="Print the tape" keys="mod+p" onClick={print} /></ToolbarGroup>
          <Popover label="How numbers look" align="end" width={270} trigger={<IconButton icon="sliders" label="How numbers look" />}><div className="calc-style"><Select label="Decimals" value={String(options.places)} onChange={(v) => setOptions({ places: v === 'null' ? null : +v })} options={[{ value: 'null', label: 'As many as needed' }, ...[0, 1, 2, 3, 4, 6].map((n) => ({ value: String(n), label: n === 0 ? 'None' : `Always ${n}` }))]} /><Select label="Decimal mark and thousands" value={`${options.decimal}${options.group}`} onChange={(v) => setOptions({ decimal: v[0] as any, group: v.slice(1) as any })} options={[{ value: '.comma', label: '1,234.5' }, { value: '.space', label: '1 234.5' }, { value: '.none', label: '1234.5' }, { value: ',comma', label: '1.234,5' }, { value: ',space', label: '1 234,5' }]} /><Segmented label="Angles" value={options.rad ? 'rad' : 'deg'} onChange={(v) => setOptions({ rad: v === 'rad' })} options={[{ value: 'deg', label: 'Degrees' }, { value: 'rad', label: 'Radians' }]} /></div></Popover></> : <Spacer />}
      </Toolbar>
      {view === 'graph' ? <Graph win={win} /> : view === 'bits' ? <Bits state={bits} set={(p) => setBits({ ...bits, ...p })} onTape={toTape} /> : (
        <div className="calc-desk">{doc.error && doc.value === undefined && !tape.draft ? <ErrorState error={doc.error} title="This tape did not open" retry={doc.reload} /> : tape.loading ? <Loading label="Opening the tape" /> : <Tape ref={hand} tape={tape} options={options} focused={win.focused} onLive={setLive} />}<Machine tape={() => hand.current} options={options} live={live} setOptions={setOptions} /></div>)}
      <Dialog open={details && !!doc.node} onClose={() => setDetails(false)} title={title} width={420}>{doc.node ? <><TiesPanel subject={{ type: 'file', id: doc.node.id, title: doc.node.name, app: 'calculator', args: { fileId: doc.node.id } }} /><VersionsPanel fileId={doc.node.id} onRestored={() => { doc.reload(); setDetails(false); }} /></> : null}</Dialog>
    </div>
  );
}
