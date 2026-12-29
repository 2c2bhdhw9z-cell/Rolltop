// The keyboard, for the cell editor and the formula bar alike.
import type { KeyboardEvent } from 'react';
import { MAX_COLS, MAX_ROWS, rect } from '../engine/core';
import type { Ctl } from '../ctl';

export function handleKey(ctl: Ctl, e: KeyboardEvent<HTMLElement>, from: 'cell' | 'bar', openList: () => boolean) {
  if (e.nativeEvent.isComposing || e.key === 'Process' || e.defaultPrevented) return; const k = e.key, sh = e.shiftKey, alt = e.altKey, mod = (e.ctrlKey || e.metaKey) && !alt; const stop = () => { e.preventDefault(); e.stopPropagation(); }; const low = k.length === 1 ? k.toLowerCase() : k;
  const arrows: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }; const a = arrows[k]; const ed = ctl.edit; const pen = from === 'bar' ? () => ctl.focusPen() : () => {};
  if (alt && !e.ctrlKey && !e.metaKey && (k === '=' || e.code === 'Equal')) { stop(); if (!ed) ctl.autoSum(); return; }
  if (ed) {
    const offers = ctl.offers();
    if (offers.length) { if (k === 'Tab') { stop(); ctl.accept(); return; } if (k === 'ArrowDown' || k === 'ArrowUp') { stop(); const n = offers.length; ctl.edit = { ...ed, list: (ed.list + (k === 'ArrowDown' ? 1 : n - 1)) % n, quiet: false }; (ctl.edit as any).chose = true; ctl.tell(); return; } if (k === 'Enter' && (ed as any).chose) { stop(); ctl.accept(); return; } if (k === 'Escape') { stop(); ctl.edit = { ...ed, quiet: true }; ctl.tell(); return; } }
    if (k === 'Escape') { stop(); ctl.cancel(); pen(); return; }
    if (k === 'Enter') { stop(); if (alt || (mod && sh)) { const t = e.currentTarget as HTMLTextAreaElement; const p = t.selectionStart, q = t.selectionEnd; ctl.setText(ed.text.slice(0, p) + '\n' + ed.text.slice(q), p + 1); return; } if (mod) { if (ctl.commit(0, 0, ctl.many)) pen(); return; } if (ctl.commit(sh ? -1 : 1, 0)) pen(); return; }
    if (k === 'Tab') { stop(); if (ctl.commit(0, sh ? -1 : 1)) pen(); return; }
    if (k === 'F4') { stop(); ctl.f4(); return; } if (k === 'F2') { stop(); ctl.edit = { ...ed, mode: ed.mode === 'enter' ? 'edit' : 'enter', pick: null }; ctl.tell(); return; }
    if (a && !alt) {
      if (ed.pick || (ed.mode === 'enter' && from === 'cell' && ctl.canPick())) { stop(); const p = ed.pick, s = ctl.sheet; const [r, c] = p && p.sid === ctl.sid ? (sh ? p.b : p.a.every((v, i) => v === p.b[i]) ? p.a : p.b) : [ctl.r, ctl.c]; const [y, x] = mod ? ctl.edge(r, c, a[0], a[1]) : ctl.next(r, c, a[0], a[1]); void s; ctl.pick(y, x, { extend: sh && !!p }); return; }
      if (ed.mode === 'enter' && from === 'cell' && !mod && !sh) { stop(); ctl.commit(); ctl.move(a[0], a[1]); return; }
    }
    if (mod && low === 'z' && ed.text === ed.was) { stop(); ctl.edit = null; ctl.undo(); return; } if (mod && ['b', 'i', 'u'].includes(low)) { stop(); return; }
    e.stopPropagation(); return;
  }
  if (ctl.chart) { if (k === 'Delete' || k === 'Backspace') { stop(); ctl.dropChart(ctl.chart); return; } if (k === 'Escape') { stop(); ctl.chart = null; ctl.panel = null; ctl.tell(); return; } if (a) { stop(); const c = ctl.sheet.charts.find((x) => x.id === ctl.chart); if (c) ctl.setChart(c.id, { x: Math.max(0, c.x + a[1] * (sh ? 1 : 12)), y: Math.max(0, c.y + a[0] * (sh ? 1 : 12)) }, 'nudge'); return; } if (k === 'Enter') { stop(); ctl.panel = { kind: 'chart', id: ctl.chart }; ctl.tell(); return; } }
  const s = ctl.sheet;
  if (a) { if (alt && k === 'ArrowDown') { stop(); openList(); return; } if (alt) return; stop(); ctl.tabFrom = null; ctl.move(a[0], a[1], { extend: sh, jump: mod }); return; }
  switch (k) {
    case 'Enter': stop(); if (sh) ctl.step(-1, 0); else ctl.step(1, 0); return; case 'Tab': stop(); ctl.step(0, sh ? -1 : 1); return; case 'F2': stop(); ctl.start(null, 'edit'); return; case 'F9': stop(); ctl.calc.refresh(); ctl.tell(); return;
    case 'Delete': case 'Backspace': stop(); ctl.clear(); return; case 'Escape': if (ctl.ants) { stop(); ctl.ants = null; ctl.tell(); } else if (ctl.note || ctl.find?.open || ctl.panel) { stop(); if (ctl.note) ctl.note = null; else if (ctl.find?.open) ctl.find = { ...ctl.find, open: false }; else ctl.panel = null; ctl.tell(); } return;
    case 'Home': stop(); if (mod) ctl.at(s.fr, s.fc, { extend: sh }); else ctl.at(sh ? ctl.ar : ctl.r, mod ? 0 : s.fc && ctl.c > s.fc ? s.fc : 0, { extend: sh }); return; case 'End': { stop(); const u = ctl.calc.extentOf(s.id); if (mod) ctl.at(Math.max(0, u.r2), Math.max(0, u.c2), { extend: sh }); else { let c = u.c2; while (c > 0 && ctl.value(ctl.r, c) === null) c--; ctl.at(sh ? ctl.ar : ctl.r, Math.max(0, c), { extend: sh }); } return; }
    case 'PageDown': case 'PageUp': { stop(); const d = k === 'PageDown' ? 1 : -1; if (mod) { const l = ctl.book.sheets.filter((x) => !x.hidden), i = l.findIndex((x) => x.id === ctl.sid) + d; if (l[i]) ctl.show(l[i].id); return; } ctl.at((sh ? ctl.ar : ctl.r) + d * ctl.pageRows, sh ? ctl.ac : ctl.c, { extend: sh }); return; }
    case ' ': if (mod || sh) { stop(); const b = ctl.sel; if (mod) ctl.select({ r1: 0, r2: s.rows - 1, c1: b.c1, c2: b.c2 }, { r: ctl.r, c: ctl.c, still: true }); else ctl.select({ c1: 0, c2: s.cols - 1, r1: b.r1, r2: b.r2 }, { r: ctl.r, c: ctl.c, still: true }); return; } if (toggleChecks(ctl)) stop(); return;
  }
  if (!mod) return; const run = (f: () => void) => { stop(); f(); };
  switch (low) {
    case 'z': return run(() => (sh ? ctl.redo() : ctl.undo())); case 'y': return run(() => ctl.redo()); case 'b': return run(() => ctl.toggle('b')); case 'i': return run(() => ctl.toggle('i')); case 'u': return run(() => ctl.toggle('u')); case '5': if (!sh) return run(() => ctl.toggle('st')); return;
    case 'a': return run(() => { const t = ctl.table().on; const cur = ctl.sel; const one = t.r1 === cur.r1 && t.r2 === cur.r2 && t.c1 === cur.c1 && t.c2 === cur.c2; if (!one && ctl.value(ctl.r, ctl.c) !== null && !ctl.many) ctl.select(t, { r: ctl.r, c: ctl.c, still: true }); else ctl.select(rect(0, 0, s.rows - 1, s.cols - 1), { r: ctl.r, c: ctl.c, still: true }); });
    case 'd': return run(() => ctl.fillFrom('d')); case 'r': if (sh) return; return run(() => ctl.fillFrom('r')); case 'f': case 'h': return run(() => { ctl.find = { ...(ctl.find ?? { text: '', swap: '' }), open: true, focus: (ctl.find?.focus ?? 0) + 1 }; ctl.tell(); }); case 's': return run(() => { ctl.doc.saveNow(); });
    case ';': case ':': return run(() => ctl.stamp(sh)); case '1': case '!': if (sh) return run(() => ctl.looks({ nf: '#,##0.00' })); return run(() => { ctl.dialog = 'format'; ctl.tell(); });
  }
}
export function toggleChecks(ctl: Ctl): boolean { const s = ctl.sheet; const b = ctl.tight(ctl.sel); const isCheck = (r: number, c: number) => s.valid.some((q) => q.kind === 'check' && r >= q.on.r1 && r <= q.on.r2 && c >= q.on.c1 && c <= q.on.c2); if (!isCheck(ctl.r, ctl.c)) return false; const v = ctl.value(ctl.r, ctl.c) !== true; const l: { r: number; c: number; v: boolean }[] = []; for (let r = b.r1; r <= b.r2; r++) for (let c = b.c1; c <= b.c2; c++) if (isCheck(r, c)) l.push({ r, c, v }); ctl.put(l); return true; }
export { MAX_COLS, MAX_ROWS };
