import { memo, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type Ref } from 'react';
import { Button, cx, IconButton, openMenu } from '@rt/kit';
import { os, plural } from '@rt/sdk';
import { insertAt, move, plainShow, removeAt, run, type Line, type TapeOptions } from './engine/tape.ts';
import type { Value } from './engine/evaluate.ts';
import { add as addNum, fromFloat, plainNum, parseNum } from './engine/num.ts';
import type { Spot, TapeDoc } from './useTape.ts';

export interface TapeHandle { insert(text: string, back?: number): void; enter(): void; clear(): void; rub(): void; focus(): void; undo(): void; redo(): void; addLine(text: string): void }
const EXAMPLES: [string, string][] = [['1200 + 19%', 'percent the way people mean it'], ['3 ft in cm', 'units in words'], ['days until 24 Dec', 'days and times'], ['rent = 850', 'a name you can use in other lines'], ['total', 'adds up the lines above']];

/** What was typed, coloured. It lies under the text field and gives the line its height. */
const Mirror = memo(function Mirror({ line, live }: { line: Line; live: boolean }) {
  const t = line.text; if (!t) return <span className="tape-mirror">{'\u200b'}</span>;
  if (line.kind === 'heading' || line.kind === 'note' || line.kind === 'blank' || line.kind === 'rate') return <span className={`tape-mirror is-${line.kind}`}>{t}{'\u200b'}</span>;
  const out: any[] = []; let at = 0; const put = (s: number, e: number, cls: string, scrub = false) => { if (s > at) out.push(t.slice(at, s)); out.push(<span key={s} className={cls} data-s={scrub ? s : undefined} data-e={scrub ? e : undefined}>{t.slice(s, e)}</span>); at = e; };
  if (line.label) put(line.label[0], line.label[1], line.name && t.slice(0, line.label[1]).includes('=') ? 'is-name' : 'is-label');
  for (const k of line.toks) { if (k.s < at) continue; const c = k.t === 'num' ? 'is-num' : k.t === 'ref' ? 'is-ref' : k.t === 'name' ? 'is-name' : k.t === 'comment' ? 'is-comment' : k.t === 'op' ? 'is-op' : k.t === 'date' || k.t === 'time' ? 'is-day' : 'is-word'; put(k.s, k.e, c, k.t === 'num' && !k.base && !live); }
  if (at < t.length) out.push(t.slice(at)); return <span className="tape-mirror">{out}{'\u200b'}</span>;
});

interface RowProps { line: Line; n: number; active: boolean; entry: boolean; selected: boolean; settled: boolean; agg: boolean; h: any }
const Row = memo(function Row({ line, n, active, entry, selected, settled, agg, h }: RowProps) {
  const neg = line.show.startsWith('−'); const wrong = line.error && (!active || settled);
  return (
    <li className={cx('tape-line', `is-${line.kind}`, active && 'is-active', selected && 'is-selected', agg && 'is-total', wrong && 'is-wrong')} data-line={n} onContextMenu={(e) => h.current.menu(e, n - 1)}>
      <button type="button" className="tape-no" tabIndex={-1} aria-label={`Select line ${n}`} onMouseDown={(e) => e.preventDefault()} onClick={(e) => h.current.pick(n - 1, e.shiftKey)}>{line.kind === 'calc' || active ? n : ''}</button>
      <div className="tape-text" onPointerDown={(e) => h.current.scrub(e, n - 1)}>
        {line.chainShow ? <span className="tape-from" title="Goes on from the line above">{line.chainShow}</span> : null}
        <div className="tape-box"><Mirror line={line} live={active} />
          <textarea aria-label={`Line ${n}`} aria-invalid={!!wrong || undefined} rows={1} spellCheck={false} autoCapitalize="off" autoComplete="off" value={line.text} placeholder={entry && n === 1 ? 'Type a calculation' : undefined} enterKeyHint="next"
            onChange={(e) => h.current.type(n - 1, e.target.value, e.target.selectionStart)} onKeyDown={(e) => h.current.key(e, n - 1)} onFocus={(e) => h.current.focused(n - 1, e.target)} onBlur={() => h.current.blurred(n - 1)} onSelect={(e) => h.current.caret(e.currentTarget.selectionStart)} onPaste={(e) => h.current.paste(e, n - 1)} /></div>
      </div>
      {wrong ? <span className="tape-error" role="status">{line.error}</span> : line.show ? <button type="button" className={cx('tape-result', neg && 'is-minus', line.kind === 'rate' && 'is-rate')} tabIndex={-1} aria-label={`Result of line ${n}: ${line.show}`} title={line.kind === 'calc' ? 'Click to use it in the line you are writing' : undefined} onMouseDown={(e) => e.preventDefault()} onClick={() => h.current.use(n - 1)}>{line.show}</button> : <span className="tape-result" />}
    </li>
  );
});

export function Tape({ tape, options, focused, onLive, ref }: { tape: TapeDoc; options: TapeOptions; focused: boolean; onLive: (l: Line | null) => void; ref: Ref<TapeHandle> }) {
  const src = tape.lines ?? ['']; const all = useMemo(() => (src.length && !src[src.length - 1].trim() ? src : [...src, '']), [src]); const day = new Date().toDateString();
  const [minute, setMinute] = useState(0); useEffect(() => { if (!src.some((l) => /\b(now|until|ago|since)\b/i.test(l))) return; const t = setInterval(() => setMinute((m) => m + 1), 30000); return () => clearInterval(t); }, [src]);
  const lines = useMemo(() => run(all, options), [all, options, day, minute]);
  const [active, setActive] = useState(-1); const spot = useRef<Spot>({ line: all.length - 1, caret: 0 }); const want = useRef<Spot | null>(null); const list = useRef<HTMLOListElement>(null); const [sel, setSel] = useState<[number, number] | null>(null); const [settled, setSettled] = useState(false); const quiet = useRef<any>(0);
  const box = (i: number) => list.current?.children[i]?.querySelector('textarea') as HTMLTextAreaElement | null;
  const [, bump] = useState(0); const goTo = (line: number, caret = 1e6) => { want.current = { line, caret }; bump((n) => n + 1); };
  useLayoutEffect(() => { const w = want.current; if (!w) return; const b = box(Math.max(0, Math.min(w.line, all.length - 1))); if (!b) return; want.current = null; b.focus({ preventScroll: true }); const c = Math.min(w.caret, b.value.length); b.setSelectionRange(c, c); spot.current = { line: Math.min(w.line, all.length - 1), caret: c }; b.closest('li')!.scrollIntoView({ block: 'nearest' }); });
  // Ready to type when the window opens, once.
  const began = useRef(false); useEffect(() => { if (began.current || !focused || tape.loading) return; began.current = true; const el = list.current?.closest('.rt-window'); if (el && document.activeElement && document.activeElement !== document.body && document.activeElement !== el && !el.contains(document.activeElement)) return; const b = box(all.length - 1); b?.focus({ preventScroll: true }); b?.closest('li')?.scrollIntoView({ block: 'nearest' }); }, [focused, tape.loading]);
  const live = lines[active >= 0 ? active : -1] ?? [...lines].reverse().find((l) => l.kind === 'calc') ?? null; useEffect(() => { onLive(live); }, [live]);
  const settle = () => { setSettled(false); clearTimeout(quiet.current); quiet.current = setTimeout(() => setSettled(true), 900); }; useEffect(() => () => clearTimeout(quiet.current), []);

  const put = (l: string[], tag = '') => tape.set(l, { ...spot.current }, tag);
  const type = (i: number, text: string, caret: number) => { const was = { ...spot.current }; const l = [...all]; l[i] = text.replace(/\n/g, ' '); tape.set(l, was, `type${i}`); spot.current = { line: i, caret }; settle(); };
  const here = () => Math.min(spot.current.line, all.length - 1);
  const insert = (text: string, back = 0) => { const i = here(); const b = box(i); const t = all[i]; const from = b && document.activeElement === b ? b.selectionStart : Math.min(spot.current.caret, t.length); const to = b && document.activeElement === b ? b.selectionEnd : from; const l = [...all]; l[i] = t.slice(0, from) + text + t.slice(to); put(l, `type${i}`); goTo(i, from + text.length - back); settle(); };
  const next = (i: number) => { if (i >= all.length - 1) { if (all[i].trim() || (i > 0 && all[i - 1].trim())) put([...all, '']); } goTo(i + 1); };
  const removeLines = (at: number[]) => { const l = removeAt(all, at); put(l.length ? l : ['']); setSel(null); goTo(Math.max(0, Math.min(at[0], l.length - 1))); };
  const dup = (i: number) => { put(insertAt(all, i + 1, [all[i]])); goTo(i + 1); };
  const shift = (i: number, by: number) => { const to = i + by; if (to < 0 || to >= all.length - (all[all.length - 1].trim() ? 0 : 1) || !all[i].trim()) return; put(move(all, i, to)); goTo(to, spot.current.caret); };
  const undo = () => { const at = tape.undo({ ...spot.current }); if (at) goTo(at.line, at.caret); }; const redo = () => { const at = tape.redo({ ...spot.current }); if (at) goTo(at.line, at.caret); };
  const refer = (i: number, word?: string) => { const s = lines[i]; const into = here(); if (into === i) return; insert(word ?? (s.name ?? `#${i + 1}`)); };
  const [a, b] = sel ? [Math.min(...sel), Math.max(...sel)] : [-1, -1]; const chosen = sel ? Array.from({ length: b - a + 1 }, (_, k) => a + k) : [];
  const copyLines = (at: number[]) => { const w = Math.max(...at.map((i) => all[i].length)); os.copy(at.map((i) => (lines[i].value ? `${all[i].padEnd(w)}   ${plainShow(lines[i].value!, options)}` : all[i])).join('\n'), 'Tape'); os.toast(`${plural(at.length, 'line')} copied`); };

  const h = useRef<any>(null);
  h.current = {
    type, caret: (c: number) => { spot.current = { line: active >= 0 ? active : spot.current.line, caret: c }; },
    focused: (i: number, el: HTMLTextAreaElement) => { setActive(i); setSel(null); setSettled(true); spot.current = { line: i, caret: el.selectionStart }; },
    blurred: (i: number) => { setActive((x) => (x === i ? -1 : x)); },
    pick: (i: number, more: boolean) => { if (i >= all.length - (all[all.length - 1].trim() ? 0 : 1)) return; setSel((s) => (more && s ? [s[0], i] : s && s[0] === i && s[1] === i ? null : [i, i])); (document.activeElement as HTMLElement)?.blur?.(); list.current?.focus({ preventScroll: true }); },
    use: (i: number) => { const s = lines[i]; if (!s.value) return; if (here() === i || (active < 0 && all[here()].trim())) { os.copy(plainShow(s.value, options)); os.toast(`Copied ${s.show}`); } else refer(i); },
    paste: (e: React.ClipboardEvent, i: number) => { const t = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n+$/, ''); if (!t.includes('\n')) return; e.preventDefault(); const p = t.split('\n').map((x) => x.replace(/\t/g, ' ').trimEnd()); const cur = all[i]; const l = cur.trim() ? insertAt(all, i + 1, p) : insertAt(removeAt(all, [i]), i, p); put(l); goTo((cur.trim() ? i + 1 : i) + p.length - 1); },
    key: (e: React.KeyboardEvent<HTMLTextAreaElement>, i: number) => {
      const el = e.currentTarget; const mod = e.ctrlKey || e.metaKey; const k = e.key; if (e.nativeEvent.isComposing) return; const stop = () => { e.preventDefault(); e.stopPropagation(); };
      if (k === 'Enter') { stop(); if (e.shiftKey || mod) { put(insertAt(all, i + 1, [''])); goTo(i + 1); } else next(i); return; }
      if (mod && k.toLowerCase() === 'z') { stop(); (e.shiftKey ? redo : undo)(); return; } if (mod && k.toLowerCase() === 'y') { stop(); redo(); return; } if (mod && !e.shiftKey && k.toLowerCase() === 'd') { stop(); if (all[i].trim()) dup(i); return; }
      if (e.altKey && (k === 'ArrowUp' || k === 'ArrowDown')) { stop(); shift(i, k === 'ArrowUp' ? -1 : 1); return; } if (mod || e.altKey) return;
      if (k === 'ArrowUp' || k === 'ArrowDown') { if (el.offsetHeight > 44 && el.selectionStart > 0 && el.selectionStart < el.value.length) return; const to = i + (k === 'ArrowUp' ? -1 : 1); if (to < 0 || to >= all.length) return; stop(); const x = box(to)!; x.focus(); const c = Math.min(el.selectionStart, x.value.length); x.setSelectionRange(c, c); spot.current = { line: to, caret: c }; return; }
      if (k === 'Backspace' && !el.value && i > 0) { stop(); if (i === all.length - 1) { if (src.length === all.length && all.length > 1) put(all.slice(0, -1)); goTo(i - 1); } else { put(removeAt(all, [i])); goTo(i - 1); } return; } if (k === 'Delete' && !el.value && i < all.length - 1) { stop(); put(removeAt(all, [i])); goTo(i, 0); return; }
      if (/^[-+*/^]$/.test(k) && !el.value && i > 0 && lines[i - 1].show) { stop(); type(i, `${k} `, 2); goTo(i, 2); } // goes on from the line above
    },
    // Drag a number sideways to change it; a plain click puts the caret there.
    scrub: (e: React.PointerEvent, i: number) => {
      const t = e.target as HTMLElement; const s = t.dataset?.s; if (s === undefined || e.button !== 0) return; e.preventDefault(); const from = +s, to = +t.dataset.e!; const x0 = e.clientX; const orig = all[i]; const was = orig.slice(from, to); const comma = options.decimal === ',';
      const raw = comma ? was.replace(/[.\s']/g, '').replace(',', '.') : was.replace(/[,\s']/g, ''); if (!/^\d*\.?\d*$/.test(raw)) return; const places = raw.split('.')[1]?.length || 0; const step = places ? 10 ** -places : Math.max(1, 10 ** (Math.floor(Math.log10(Math.max(1, +raw))) - 1)); let moved = false; const start = spot.current; const base = parseNum(raw || '0'); const pointer = e.pointerId; t.closest('.tape-text')!.setPointerCapture(pointer); const host = t.closest('.tape-text') as HTMLElement;
      const mv = (v: PointerEvent) => { const d = Math.round((v.clientX - x0) / 6); if (!moved && Math.abs(v.clientX - x0) < 4) return; if (!moved) { moved = true; host.classList.add('is-scrubbing'); } const k = fromFloat(d * (v.shiftKey ? step / 10 : step)); let n = addNum(base, k); if (Number(plainNum(n)) < 0) n = fromFloat(0); let txt = plainNum(n); if (places) txt = Number(txt).toFixed(places); if (comma) txt = txt.replace('.', ','); const l = [...tape.linesRef.current]; l[i] = orig.slice(0, from) + txt + orig.slice(to); tape.set(l, start, `scrub${x0}`); };
      const up = (v: PointerEvent) => { host.removeEventListener('pointermove', mv); host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up); host.classList.remove('is-scrubbing'); if (!moved && v.type === 'pointerup') { const f = (v.clientX - t.getBoundingClientRect().left) / Math.max(1, t.offsetWidth); const c = from + Math.round(f * (to - from)); const b = box(i); b?.focus(); b?.setSelectionRange(c, c); spot.current = { line: i, caret: c }; } };
      host.addEventListener('pointermove', mv); host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
    },
    menu: (e: React.MouseEvent, i: number) => {
      const s = lines[i]; const many = chosen.length > 1 && chosen.includes(i); const v = s.value; e.preventDefault(); const as = (label: string, w: string) => ({ label, run: () => { const l = [...all]; const cm = l[i].indexOf('//'); const body = (cm >= 0 ? l[i].slice(0, cm) : l[i]).trimEnd(); l[i] = `${body} ${w}${cm >= 0 ? ` ${l[i].slice(cm)}` : ''}`; put(l); } }); const num = v?.k === 'num' && !v.u && !v.pct;
      openMenu(e, many ? [{ label: `Copy ${chosen.length} lines`, icon: 'copy', run: () => copyLines(chosen) }, { label: `Delete ${chosen.length} lines`, icon: 'trash', danger: true, run: () => removeLines(chosen) }] : [
        !!v && { label: 'Copy result', icon: 'copy', run: () => { os.copy(plainShow(v, options)); os.toast(`Copied ${s.show}`); } }, { label: 'Copy line', icon: 'copy', disabled: !all[i].trim(), run: () => copyLines([i]) },
        !!v && here() !== i && { label: `Use in line ${here() + 1}`, icon: 'link', run: () => refer(i) }, !!v && !s.name && { label: 'Give it a name', icon: 'tag', run: async () => { const n = await os.prompt({ title: 'Name this result', label: 'Name', placeholder: 'rent', action: 'Name it', check: (t) => (/^[\p{L}_][\p{L}\p{N}_ ]*$/u.test(t) ? null : 'Use letters, numbers and spaces, starting with a letter.') }); if (!n) return; const l = [...tape.linesRef.current]; const chain = lines[i].chain; l[i] = `${n} = ${chain ? `#${i} ` : ''}${(s.label ? l[i].slice(s.from) : l[i]).trim()}`; put(l); } },
        !!num && { label: 'Show as', icon: 'number-list', items: [as('Fraction', 'as fraction'), as('Percent', 'in %'), as('Powers of ten', 'in scientific'), as('Hexadecimal', 'in hex'), as('Binary', 'in binary')] }, '-',
        { label: 'Insert line above', icon: 'row-add', run: () => { put(insertAt(all, i, [''])); goTo(i); } }, { label: 'Duplicate', icon: 'copy', keys: 'mod+d', disabled: !all[i].trim(), run: () => dup(i) }, { label: 'Move up', icon: 'arrow-up', keys: 'alt+up', disabled: i === 0, run: () => shift(i, -1) }, { label: 'Move down', icon: 'arrow-down', keys: 'alt+down', disabled: i >= all.length - 2, run: () => shift(i, 1) }, '-', { label: 'Delete line', icon: 'trash', danger: true, run: () => removeLines([i]) }]);
    },
  };
  useImperativeHandle(ref, () => ({ insert, enter: () => next(here()), clear: () => { const i = here(); if (all[i]) { const l = [...all]; l[i] = ''; put(l); } goTo(i); }, rub: () => { const i = here(); const c = Math.min(spot.current.caret, all[i].length); const el = box(i); const f = el && el === document.activeElement && el.selectionEnd > el.selectionStart ? el.selectionStart : c - 1; const to = el && el === document.activeElement ? el.selectionEnd : c; if (f < 0) { goTo(i, 0); return; } const l = [...all]; l[i] = all[i].slice(0, f) + all[i].slice(to); put(l, `type${i}`); goTo(i, f); }, focus: () => { goTo(here(), spot.current.caret); }, undo, redo, addLine: (text) => { const l = [...all]; if (l[l.length - 1].trim()) l.push(text); else l[l.length - 1] = text; put([...l, '']); goTo(l.length); } }));

  const empty = all.every((l) => !l.trim()); const isAgg = (l: Line) => l.kind === 'calc' && /^\s*(?:[^:=]*[:=])?\s*(total|sum|subtotal)\b(?!\s*\()/i.test(l.text);
  const nums = chosen.map((i) => lines[i].value).filter((v): v is Extract<Value, { k: 'num' }> => v?.k === 'num'); const sums = chosen.length > 1 && nums.length > 1 ? run([...chosen.filter((i) => lines[i].value?.k === 'num').map((i) => plainShow(lines[i].value!, options)), 'total', 'average'], options).slice(-2) : null;
  return (
    <div className="tape-scroll" onMouseDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).classList.contains('tape-paper')) { e.preventDefault(); goTo(all.length - 1); } }}>
      <div className="tape-paper">
        <ol ref={list} tabIndex={-1} aria-label="Tape" onKeyDown={(e) => { if (!sel || (e.target as HTMLElement).tagName === 'TEXTAREA') return; if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); removeLines(chosen); } else if (e.key === 'Escape') { e.stopPropagation(); setSel(null); } else if ((e.ctrlKey || e.metaKey) && e.key === 'c') { e.preventDefault(); copyLines(chosen); } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); } }}>
          {lines.map((l, i) => <Row key={i} line={l} n={i + 1} active={active === i} entry={i === lines.length - 1} selected={i >= a && i <= b} settled={settled} agg={isAgg(l)} h={h} />)}
        </ol>
        {empty ? <div className="tape-start"><p>Every line stays on the paper. Change a number later and the rest follows. Try one:</p>{EXAMPLES.map(([t, w]) => <button key={t} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { put([t, '']); goTo(1); }}><b>{t}</b><span>{w}</span></button>)}</div> : null}
      </div>
      {sel ? <div className="tape-picked" role="toolbar" aria-label="Selected lines"><span>{sums ? <>Sum <b>{sums[0].show || '–'}</b> Average <b>{sums[1].show || '–'}</b></> : plural(chosen.length, 'line')}</span><Button size="s" icon="copy" onClick={() => copyLines(chosen)}>Copy</Button><Button size="s" icon="trash" onClick={() => removeLines(chosen)}>Delete</Button><IconButton size="s" icon="close" label="Clear the selection" onClick={() => setSel(null)} /></div> : null}
    </div>
  );
}

