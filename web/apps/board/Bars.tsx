// The bar over the selection and the strip of choices for the tool in hand.
import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { Button, ColourPicker, cx, Icon, IconButton, Menu, Popover, Segmented, Select, Slider, type MenuItems } from '@rt/kit';
import { colourName, LINE_INKS, MARKER_INKS, NOTE_FILLS, paint, SHAPE_FILLS } from './colours';
import { alignOf, shapeInto, valignOf } from './draw';
import type { Engine } from './engine';
import { hasFill, hasLine, straightBox, union, type Cap, type Dash, type Item, type Link, type ShapeKind, type TableItem } from './model';
import type { Sink } from './painter';

export const SHAPES: [ShapeKind, string][] = [['rect', 'Rectangle'], ['round', 'Pill'], ['ellipse', 'Ellipse'], ['diamond', 'Diamond'], ['triangle', 'Triangle'], ['hexagon', 'Hexagon'], ['slant', 'Slanted'], ['chevron', 'Step'], ['drum', 'Drum'], ['speech', 'Speech'], ['cloud', 'Cloud'], ['star', 'Star']];
class D implements Sink { d = ''; moveTo(x: number, y: number) { this.d += `M${x} ${y}`; } lineTo(x: number, y: number) { this.d += `L${x} ${y}`; } bezierCurveTo(...v: number[]) { this.d += `C${v.join(' ')}`; } quadraticCurveTo(...v: number[]) { this.d += `Q${v.join(' ')}`; } closePath() { this.d += 'Z'; } }
export function ShapeIcon({ kind, size = 20 }: { kind: ShapeKind; size?: number }) {
  const p = new D(), flat = ['rect', 'round', 'slant', 'chevron', 'speech', 'cloud'].includes(kind), h = flat ? 12 : 15, w = kind === 'drum' ? 12 : 16; shapeInto(p, kind, w, h);
  return <svg className="rk-icon" width={size} height={size} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinejoin="round" aria-hidden="true"><path transform={`translate(${(20 - w) / 2} ${(20 - h) / 2})`} d={p.d} /></svg>;
}
/** Buttons here must not take the focus away from words that are being typed. */
export const hold = (e: React.MouseEvent) => { if (!(e.target as HTMLElement).closest('input, textarea')) e.preventDefault(); };
const backToWords = (engine: Engine) => { if (engine.edit) requestAnimationFrame(() => engine.stage.querySelector('textarea')?.focus({ preventScroll: true })); };

export function Swatches({ engine, keys, value, onPick, label }: { engine: Engine; keys: string[]; value?: string; onPick: (k: string) => void; label: string }) {
  return (
    <div className="app-board-swatches" role="group" aria-label={label}>
      {keys.map((k) => <button key={k} type="button" title={colourName(k)} aria-label={colourName(k)} aria-pressed={k === value} className={cx(k === 'none' && 'is-none')} style={{ background: k === 'none' ? undefined : paint(k, engine.look) }} onMouseDown={hold} onClick={() => onPick(k)} />)}
      <Popover label="Own colour" align="end" onOpenChange={(o) => !o && backToWords(engine)} trigger={<button type="button" title="Own colour" aria-label="Own colour" aria-pressed={value?.[0] === '#'} className="is-own" style={value?.[0] === '#' ? { background: value } : undefined}>{value?.[0] === '#' ? null : <Icon name="palette" size={16} />}</button>}>
        <ColourPicker value={value?.[0] === '#' ? value : '#24418E'} swatches={[]} onChange={onPick} />
      </Popover>
    </div>
  );
}
function Pop({ engine, icon, label, children, width = 268 }: { engine: Engine; icon: ReactNode; label: string; children: ReactNode; width?: number }) {
  return (
    <Popover label={label} width={width} onOpenChange={(o) => !o && backToWords(engine)} className="app-board-pop" trigger={<button type="button" className="rk-button rk-iconbutton is-quiet" aria-label={label} title={label} onMouseDown={hold}>{icon}</button>}>
      {children}
    </Popover>
  );
}
const CAPS: { value: Cap; label: string }[] = [{ value: 'none', label: 'Nothing' }, { value: 'arrow', label: 'Arrow' }, { value: 'solid', label: 'Filled arrow' }, { value: 'dot', label: 'Dot' }, { value: 'bar', label: 'Bar' }, { value: 'many', label: 'Many' }];
const SIZES = [12, 14, 16, 18, 20, 24, 28, 34, 44, 60, 84, 120];

export function SelectionBar({ engine, more }: { engine: Engine; more: () => MenuItems }) {
  const ref = useRef<HTMLDivElement>(null);
  const pick = engine.picked(), show = pick.length > 0 && !engine.show && engine.tool === 'select';
  useLayoutEffect(() => {
    if (!show) return;
    return engine.onFrame(() => {
      const el = ref.current, list = engine.picked();
      if (!el || !list.length) return;
      const b = union(list.map((i) => (i.type === 'link' ? engine.way(i).box : straightBox(i))))!, a = engine.toScreen(b), w = el.offsetWidth, h = el.offsetHeight, bh = b.h * engine.cam.z, bw = b.w * engine.cam.z;
      const gap = list.length === 1 && list[0].type === 'link' ? 16 : 36;
      let y = a.y - h - gap;
      if (y < 6) y = a.y + bh + gap + h < engine.H - 64 ? a.y + bh + gap : 6;
      const x = Math.max(6, Math.min(engine.W - w - 6, a.x + bw / 2 - w / 2)), off = a.x > engine.W || a.y > engine.H || a.x + bw < 0 || a.y + bh < 0;
      el.style.transform = `translate(${Math.round(x)}px, ${Math.round(Math.min(y, engine.H - h - 64))}px)`; el.style.visibility = off || engine.busy ? 'hidden' : 'visible';
    });
  }, [engine, show, pick.length === 1 ? pick[0].type : pick.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!show) return null;
  const { look } = engine, one = pick.length === 1 ? pick[0] : null, locked = pick.every((i) => i.lock), fills = pick.filter(hasFill), lines = pick.filter(hasLine), words = pick.filter((i) => ['note', 'text', 'shape', 'link'].includes(i.type)) as any[], links = pick.filter((i) => i.type === 'link') as Link[];
  const set = (p: Record<string, any>, of: Item[] = pick) => { const ids = new Set(of.map((i) => i.id)); engine.style((i) => (ids.has(i.id) ? p : null)); };
  const fill = fills[0]?.fill, line = lines[0]?.line, w0 = words[0], notes = fills.length > 0 && fills.every((i) => i.type === 'note');
  return (
    <div ref={ref} className="app-board-bar app-board-selbar" role="toolbar" aria-label="The selection" onMouseDown={hold}>
      {locked ? <Button size="s" variant="quiet" icon="unlock" onClick={() => engine.lock(false)}>Unlock</Button> : <>
        {one?.type === 'shape' ? <Pop engine={engine} label="Shape" icon={<ShapeIcon kind={one.kind} />} width={196}><div className="app-board-shapes">{SHAPES.map(([k, n]) => <button key={k} type="button" title={n} aria-label={n} aria-pressed={one.kind === k} onClick={() => set({ kind: k })}><ShapeIcon kind={k} size={24} /></button>)}</div></Pop> : null}
        {fills.length ? <Pop engine={engine} label="Fill" icon={<i className={cx('app-board-dot', fill === 'none' && 'is-none')} style={fill === 'none' ? undefined : { background: paint(fill, look) }} />}>
          <Swatches engine={engine} label="Fill" value={fill} keys={notes ? NOTE_FILLS : SHAPE_FILLS} onPick={(k) => { set({ fill: k }, fills); if (notes) engine.setPref({ note: k }); else if (fills[0].type === 'shape') engine.setPref({ fill: k }); }} />
          <Slider label="Strength" min={10} max={100} step={5} value={Math.round((pick[0].o ?? 1) * 100)} format={(v) => `${v}%`} onChange={(v) => set({ o: v === 100 ? undefined : v / 100 })} />
        </Pop> : null}
        {lines.length ? <Pop engine={engine} label="Line" icon={<i className={cx('app-board-dot is-line', line === 'none' && 'is-none')} style={{ borderColor: line === 'none' ? undefined : paint(line, look) }} />}>
          <Swatches engine={engine} label="Colour of the line" value={line} keys={[...(lines.every((i) => i.type === 'shape') ? ['none'] : []), ...(lines.every((i) => i.type === 'ink' && i.hl) ? MARKER_INKS : LINE_INKS)]} onPick={(k) => set({ line: k }, lines)} />
          <Slider label="Width" min={1} max={lines.every((i) => i.type === 'ink') ? 40 : 14} step={0.5} value={lines[0].sw} onChange={(v) => set({ sw: v }, lines)} />
          {lines.some((i) => i.type !== 'ink') ? <Segmented<Dash> label="Kind of line" value={(lines[0] as any).dash ?? 'solid'} options={[{ value: 'solid', label: 'Solid' }, { value: 'dashed', label: 'Dashed' }, { value: 'dotted', label: 'Dotted' }]} onChange={(v) => set({ dash: v === 'solid' ? undefined : v }, lines.filter((i) => i.type !== 'ink'))} /> : null}
        </Pop> : null}
        {links.length && links.length === pick.length ? <Pop engine={engine} label="Way and ends" icon={<Icon name="connector" size={20} />}>
          <Segmented<Link['route']> label="Way" value={links[0].route} options={[{ value: 'curve', label: 'Curved' }, { value: 'elbow', label: 'Elbows' }, { value: 'straight', label: 'Straight' }]} onChange={(v) => { set({ route: v }); engine.setPref({ route: v }); }} />
          <Select<Cap> label="Start" value={links[0].capA} options={CAPS} onChange={(v) => set({ capA: v })} /><Select<Cap> label="End" value={links[0].capB} options={CAPS} onChange={(v) => set({ capB: v })} />
          <Button size="s" icon="sync" onClick={() => engine.style((i) => (i.type === 'link' ? { a: i.b, b: i.a } : null))}>Turn it round</Button>
        </Pop> : null}
        {words.length ? <>
          <IconButton icon="bold" label="Bold" keys="mod+b" active={!!w0.bold} onClick={() => set({ bold: w0.bold ? undefined : true }, words)} />
          <Pop engine={engine} label="Words" icon={<Icon name="text" size={20} />}>
            <div className="app-board-row">
              <IconButton icon="italic" label="Italic" active={!!w0.italic} onClick={() => set({ italic: w0.italic ? undefined : true }, words)} />
              {w0.type !== 'link' ? <><IconButton icon="underline" label="Underline" active={!!w0.under} onClick={() => set({ under: w0.under ? undefined : true }, words)} /><IconButton icon="strike" label="Strike through" active={!!w0.strike} onClick={() => set({ strike: w0.strike ? undefined : true }, words)} />
                <Segmented iconOnly label="Lines run" value={alignOf(w0)} options={[{ value: 'left', label: 'Left', icon: 'align-left' }, { value: 'center', label: 'Centre', icon: 'align-centre' }, { value: 'right', label: 'Right', icon: 'align-right' }]} onChange={(v) => set({ align: v }, words)} /></> : null}
            </div>
            <Select<number> label="Size" value={w0.size ?? 0} options={[...(w0.type === 'note' ? [{ value: 0, label: 'Fits the note' }] : w0.size ? [] : [{ value: 0, label: 'Normal' }]), ...[...new Set([...SIZES, ...(w0.size ? [Math.round(w0.size)] : [])])].sort((a, b) => a - b).map((s) => ({ value: s, label: String(s) }))]} onChange={(v) => set({ size: v || undefined }, words)} />
            {w0.type !== 'link' ? <>
              <Segmented label="Letters" value={w0.font ?? 'ui'} options={[{ value: 'ui', label: 'Plain' }, { value: 'slab', label: 'Slab' }, { value: 'mono', label: 'Mono' }]} onChange={(v) => set({ font: v === 'ui' ? undefined : v }, words)} />
              {w0.type !== 'text' ? <Segmented label="Place" value={valignOf(w0)} options={[{ value: 'top', label: 'Top' }, { value: 'middle', label: 'Middle' }, { value: 'bottom', label: 'Bottom' }]} onChange={(v) => set({ valign: v }, words)} /> : null}
              <Swatches engine={engine} label="Colour of the words" value={w0.ink ?? 'ink'} keys={LINE_INKS} onPick={(k) => set({ ink: k === 'ink' ? undefined : k }, words)} />
            </> : null}
          </Pop>
        </> : null}
        {one?.type === 'table' ? <><Button size="s" variant="quiet" icon="row-add" onClick={() => engine.change((put) => put(engine.tableWith(one, 'row', one.rows.length)))}>Row</Button><Button size="s" variant="quiet" icon="column-add" onClick={() => engine.change((put) => put(engine.tableWith(one, 'col', one.cols.length)))}>Column</Button><IconButton icon="heading-1" label="First row is a heading" active={one.head} onClick={() => engine.style((i) => (i.type === 'table' ? ({ head: !i.head } as Partial<TableItem>) : null))} /></> : null}
        {one?.type === 'image' ? <><IconButton icon="flip" label="Mirror" active={!!one.flip} onClick={() => set({ flip: one.flip ? undefined : true })} /><IconButton icon="rect" label="Round corners" active={(one.radius ?? 3) > 3} onClick={() => set({ radius: (one.radius ?? 3) > 3 ? undefined : 18 })} /></> : null}
        {one?.type === 'card' ? <Button size="s" variant="quiet" icon="arrow-up-right" onClick={() => engine.onOpenCard(one)}>Open</Button> : null}
        {one?.type === 'frame' ? <Button size="s" variant="quiet" icon="play" onClick={() => engine.startShow(engine.frames().findIndex((f) => f.id === one.id))}>Show from here</Button> : null}
        {pick.length > 1 ? <Menu trigger={<IconButton icon="align-middle" label="Line up" />} items={[
          { label: 'Left edges', icon: 'align-left', run: () => engine.align('left') }, { label: 'Centres', icon: 'align-centre', run: () => engine.align('center') }, { label: 'Right edges', icon: 'align-right', run: () => engine.align('right') }, '-',
          { label: 'Top edges', icon: 'align-top', run: () => engine.align('top') }, { label: 'Middles', icon: 'align-middle', run: () => engine.align('middle') }, { label: 'Bottom edges', icon: 'align-bottom', run: () => engine.align('bottom') }, '-',
          { label: 'Same gaps across', icon: 'columns', disabled: pick.length < 3, run: () => engine.spread('x') }, { label: 'Same gaps down', icon: 'rows', disabled: pick.length < 3, run: () => engine.spread('y') }, { label: 'Tidy into rows', icon: 'grid', run: () => engine.tidy() }]} /> : null}
        {pick.length > 1 ? (pick.every((i) => i.g?.length) ? <Button size="s" variant="quiet" onClick={() => engine.ungroup()}>Ungroup</Button> : <Button size="s" variant="quiet" onClick={() => engine.group()}>Group</Button>) : null}
      </>}
      {locked ? null : <IconButton icon="trash" label="Delete" keys="delete" onClick={() => { if (engine.edit) engine.stopEdit(); engine.remove(); }} />}
      <Menu align="end" trigger={<IconButton icon="more" label="More" />} items={more()} />
    </div>
  );
}

export function ToolOptions({ engine }: { engine: Engine }) {
  const { tool, prefs } = engine;
  const width = (key: 'penW' | 'markerW', list: number[], colour: string) => <span className="app-board-widths" role="radiogroup" aria-label="Width">{list.map((w) => <button key={w} type="button" role="radio" aria-checked={prefs[key] === w} aria-label={`Width ${w}`} title={`Width ${w}`} onMouseDown={hold} onClick={() => engine.setPref({ [key]: w })}><i style={{ width: Math.min(22, w * (key === 'penW' ? 1.1 : 0.55) + 3), height: Math.min(22, w * (key === 'penW' ? 1.1 : 0.55) + 3), background: paint(colour, engine.look) }} /></button>)}</span>;
  let body: ReactNode = null;
  if (tool === 'pen') body = <><Swatches engine={engine} label="Colour of the pen" keys={LINE_INKS} value={prefs.pen} onPick={(k) => engine.setPref({ pen: k })} />{width('penW', [2, 4, 7, 12], prefs.pen)}<Slider label="Steady hand" min={0} max={100} step={5} value={Math.round(prefs.steady * 100)} onChange={(v) => engine.setPref({ steady: v / 100 })} /><p>Hold still at the end of a stroke to get a clean shape</p></>;
  else if (tool === 'marker') body = <><Swatches engine={engine} label="Colour of the highlighter" keys={MARKER_INKS} value={prefs.marker} onPick={(k) => engine.setPref({ marker: k })} />{width('markerW', [10, 18, 28, 40], prefs.marker)}</>;
  else if (tool === 'eraser') body = <Segmented label="Eraser" value={prefs.erase} options={[{ value: 'whole', label: 'Whole strokes' }, { value: 'part', label: 'Only where I rub' }]} onChange={(v) => engine.setPref({ erase: v })} />;
  else if (tool === 'note') body = <><Swatches engine={engine} label="Colour of the note" keys={NOTE_FILLS} value={prefs.note} onPick={(k) => engine.setPref({ note: k })} /><p>Click where the note should go</p></>;
  else if (tool === 'shape') body = <><div className="app-board-shapes is-strip">{SHAPES.map(([k, n]) => <button key={k} type="button" title={n} aria-label={n} aria-pressed={prefs.shape === k} onMouseDown={hold} onClick={() => engine.setPref({ shape: k })}><ShapeIcon kind={k} /></button>)}</div><p>Click, or drag to its size</p></>;
  else if (tool === 'link') body = <><Segmented<Link['route']> label="Way" value={prefs.route} options={[{ value: 'curve', label: 'Curved' }, { value: 'elbow', label: 'Elbows' }, { value: 'straight', label: 'Straight' }]} onChange={(v) => engine.setPref({ route: v })} /><p>Drag from one thing to another</p></>;
  else if (tool === 'text') body = <p>Click and type, or drag for a column</p>;
  else if (tool === 'frame') body = <p>Drag around the things that belong together</p>;
  else if (tool === 'table') body = <p>Click for three by three, or drag for more</p>;
  return body ? <div className="app-board-bar app-board-options" role="toolbar" aria-label="Choices for this tool" onMouseDown={hold}>{body}</div> : null;
}
