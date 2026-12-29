// The text box that lies exactly over the words being typed. It is never made anew while somebody types in it.
import { useLayoutEffect, useRef } from 'react';
import { inkOn, paint } from './colours';
import { alignOf, cellFont, CELL, valignOf, wordsAt, wordsColour, wordsLaid } from './draw';
import { cellBox, type Edit, type Engine } from './engine';
import { mid, turn, type Pt } from './model';
import { cssFont, fontOf, lay, LH, type Font } from './text';

export function Typing({ engine }: { engine: Engine }) {
  const e = engine.edit;
  return e ? <Box key={`${e.id} ${e.cell?.join() ?? ''}`} engine={engine} edit={e} /> : null;
}
function Box({ engine, edit }: { engine: Engine; edit: Edit }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const put = () => {
    const el = ref.current, it = engine.get(edit.id);
    if (!el || !it || engine.edit?.id !== edit.id) return;
    const { look, cam } = engine;
    let x = 0, y = 0, w = 0, h = 0, font: Font, align = alignOf(it), ink = wordsColour(it, look), wrap = true, back = 'transparent', k = cam.z, r = it.r ?? 0;
    let at: Pt;
    if (it.type === 'table') {
      const [row, col] = edit.cell!, b = cellBox(it, row, col), c = it.cells[row]?.[col];
      if (!c) return;
      font = cellFont(it, row, col); x = b.x + CELL.x; y = b.y + CELL.y; w = b.w - 2 * CELL.x; h = b.h - 2 * CELL.y; align = c.align ?? 'left';
      const fill = c.fill && c.fill !== 'none' ? c.fill : it.head && row === 0 ? (it.fill === 'none' ? 'p-grey' : it.fill) : 'none'; ink = inkOn(fill, undefined, look);
    } else if (it.type === 'frame') { font = fontOf({ font: 'slab' }, 14); k = 1; w = Math.max(120, Math.min(360, it.w * cam.z)); h = 24; ink = look.ink; wrap = false; back = look.paper; r = 0; }
    else if (it.type === 'link') { const l = lay(it.text || ' ', fontOf(it, it.size ?? 14), 220), way = engine.way(it); font = l.font; w = Math.max(90, l.w + 12); h = l.h; at = engine.toScreen({ x: way.mid.x - w / 2, y: way.mid.y - h / 2 }); back = look.paper; ink = it.line === 'ink' ? look.ink : paint(it.line, look); style(at, 0); return; }
    else { const l = wordsLaid(it)!, a = wordsAt(it, l.h), auto = it.type === 'text' && it.auto; font = l.font; x = a.x; y = a.y; w = auto ? Math.max(a.w, 14) + 6 : a.w; h = Math.max(l.h, valignOf(it) === 'top' ? 0 : l.h); wrap = !auto; if (auto && align !== 'left') x -= align === 'center' ? 3 : 6; }
    at = it.type === 'frame' ? { x: engine.toScreen(it).x - 3, y: engine.toScreen(it).y - 27 } : engine.toScreen(turn({ x: it.x + x, y: it.y + y }, mid(it), r));
    style(at, r);
    function style(p: Pt, turnBy: number) {
      const s = el!.style;
      s.transform = `translate(${p.x}px, ${p.y}px) rotate(${turnBy}deg) scale(${k})`; s.width = `${w + 0.5}px`; s.height = `${h + 2}px`; s.font = cssFont(font); s.lineHeight = `${it!.type === 'frame' ? 24 : font.size * LH}px`;
      s.textAlign = align; s.color = ink; s.caretColor = ink; s.whiteSpace = wrap ? 'pre-wrap' : 'pre'; s.background = back;
      s.textDecoration = 'under' in it! || 'strike' in it! ? [(it as any).under && 'underline', (it as any).strike && 'line-through'].filter(Boolean).join(' ') || 'none' : 'none';
      el!.scrollTop = 0; el!.scrollLeft = 0;
    }
  };
  useLayoutEffect(() => {
    const el = ref.current!;
    el.value = engine.typedText();
    const off = engine.onFrame(put);
    el.focus({ preventScroll: true });
    if (edit.all) el.select(); else el.setSelectionRange(el.value.length, el.value.length);
    return off;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const it = engine.get(edit.id), type = it?.type;
  return (
    <textarea
      ref={ref} className="app-board-typing" spellCheck={false} aria-label={type === 'frame' ? 'Name of the frame' : type === 'table' ? 'Words in the cell' : type === 'link' ? 'Words on the connector' : `Words on the ${type}`}
      onInput={(e) => { engine.typed(e.currentTarget.value); put(); }}
      onKeyDown={(e) => {
        const mod = e.ctrlKey || e.metaKey;
        if (e.nativeEvent.isComposing) return;
        const done = () => { e.preventDefault(); e.stopPropagation(); };
        if (e.key === 'Escape' || (e.key === 'Enter' && mod)) { done(); engine.stopEdit(); engine.stage.focus({ preventScroll: true }); }
        else if (e.key === 'Tab') { done(); if (type === 'table') engine.moveCell(0, e.shiftKey ? -1 : 1); else if (it && (type === 'note' || type === 'shape')) engine.beside(engine.get(edit.id)!, 'e', type === 'shape'); else { engine.stopEdit(); engine.stage.focus({ preventScroll: true }); } }
        else if (e.key === 'Enter' && !e.shiftKey && (type === 'table' || type === 'frame' || type === 'link')) { done(); if (type === 'table') engine.moveCell(1, 0); else { engine.stopEdit(); engine.stage.focus({ preventScroll: true }); } }
        else if (mod && !e.altKey && 'biu'.includes(e.key.toLowerCase()) && type !== 'frame' && type !== 'table') { done(); const f = ({ b: 'bold', i: 'italic', u: 'under' } as const)[e.key.toLowerCase() as 'b']; engine.style((x: any) => ({ [f]: x[f] ? undefined : true })); }
      }}
    />
  );
}
