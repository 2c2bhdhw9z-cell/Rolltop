import { Component, lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { Button, Icon, openMenu } from '@rt/kit';
import type { AppProps, Win } from '@rt/sdk';
import * as D from './state';
import type { Place, WinState } from './state';

const loaded = new Map<string, ComponentType<AppProps>>();
const appComponent = (id: string) => { let c = loaded.get(id); if (!c) loaded.set(id, (c = lazy(D.appById.get(id)!.load))); return c!; };
class Guard extends Component<{ name: string; onClose: () => void; children: any }, { error: any; n: number }> {
  state = { error: null as any, n: 0 }; static getDerivedStateFromError(error: any) { return { error }; } componentDidCatch(e: any) { console.error(`${this.props.name} stopped:`, e); }
  render() { return this.state.error ? <div className="rt-crash"><Icon name="warning" size={28} /><h2>{this.props.name} stopped</h2><p>The rest of the desk is fine. What was saved is safe.</p><p className="rt-crash-why">{String(this.state.error?.message || this.state.error).slice(0, 200)}</p><div><Button variant="primary" onClick={() => this.setState({ error: null, n: this.state.n + 1 })}>Open it again</Button> <Button onClick={this.props.onClose}>Close the window</Button></div></div> : <div key={this.state.n} className="rt-window-app">{this.props.children}</div>; }
}
const Body = memo(function Body({ app, win, args }: { app: string; win: Win; args: any }) { const C = appComponent(app); return <Suspense fallback={<div className="rt-window-wait" role="status" aria-label="Opening" />}><C win={win} args={args} /></Suspense>; });

export const Window = memo(function Window({ w, focused, visible, order }: { w: WinState; focused: boolean; visible: boolean; order: number }) {
  const m = D.appById.get(w.app)!; const body = useRef<HTMLDivElement>(null); const root = useRef<HTMLElement>(null); const [size, setSize] = useState({ width: w.w, height: w.h - 36 }); const [ghost, setGhost] = useState<Place | null>(null); const [moving, setMoving] = useState(false);
  const cur = useRef(w); cur.current = w;
  useEffect(() => { const o = new ResizeObserver(([e]) => { const r = e.contentRect; if (r.width && r.height) setSize((p) => (Math.abs(p.width - r.width) < 1 && Math.abs(p.height - r.height) < 1 ? p : { width: Math.round(r.width), height: Math.round(r.height) })); }); o.observe(body.current!); return () => o.disconnect(); }, []);
  useEffect(() => { if (focused && visible && !root.current?.contains(document.activeElement)) root.current?.focus({ preventScroll: true }); }, [focused, visible]);
  const id = w.id;
  const win: Win = useMemo(() => ({ id, appId: w.app, focused, width: size.width, height: size.height, state: w.state, setState: (p) => { const c = D.get().wins.find((x) => x.id === id); if (c && Object.keys(p).some((k) => JSON.stringify(c.state[k]) !== JSON.stringify(p[k]))) D.patch(id, { state: { ...c.state, ...p } }); }, setTitle: (t) => { const c = D.get().wins.find((x) => x.id === id); if (c && c.title !== t) D.patch(id, { title: String(t || m.name).slice(0, 200) }); }, setBadge: (n) => D.setBadge(w.app, id, n), close: () => { D.close(id); }, onBeforeClose: (fn) => { let s = D.closers.get(id); if (!s) D.closers.set(id, (s = new Set())); s.add(fn); return () => { s!.delete(fn); }; } }), [id, focused, size, w.state]);
  const r = D.rectFor(w.place, w); const narrow = D.surface.narrow;

  const drag = (e: React.PointerEvent) => {
    if (e.button !== 0 || narrow || (e.target as HTMLElement).closest('button')) return; D.focus(id); const start = { x: e.clientX, y: e.clientY }; const el = e.currentTarget as HTMLElement; const surf = root.current!.parentElement!.getBoundingClientRect(); let origin = { x: r.x, y: r.y }; let live = false; let where: Place | null = null; let over: string | null = null; el.setPointerCapture(e.pointerId);
    const move = (v: PointerEvent) => {
      const dx = v.clientX - start.x; const dy = v.clientY - start.y; if (!live) { if (Math.hypot(dx, dy) < 4) return; live = true; setMoving(true); if (cur.current.place !== 'free') { const part = (start.x - surf.left - r.x) / r.w; const fw = Math.min(cur.current.w, D.surface.w); origin = { x: start.x - surf.left - part * fw, y: r.y }; D.patch(id, { place: 'free', x: origin.x, y: origin.y }); } }
      D.patch(id, { x: Math.round(origin.x + dx), y: Math.round(Math.max(0, origin.y + dy)) });
      const px = v.clientX - surf.left; const py = v.clientY - surf.top; const W = surf.width; const H = surf.height; const L = px < 14; const R = px > W - 14; where = L || R ? (py < H * 0.2 ? (L ? 'tl' : 'tr') : py > H * 0.8 && py <= H ? (L ? 'bl' : 'br') : L ? 'left' : 'right') : py < 6 ? 'full' : null; setGhost(where);
      const d = document.elementsFromPoint(v.clientX, v.clientY).find((x) => (x as HTMLElement).dataset?.drawer) as HTMLElement | undefined; over = d?.dataset.drawer || null; document.querySelectorAll('.rt-drawer.is-over').forEach((x) => x !== d && x.classList.remove('is-over')); if (d && over !== cur.current.drawer) d.classList.add('is-over');
    };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); setMoving(false); setGhost(null); document.querySelectorAll('.rt-drawer.is-over').forEach((x) => x.classList.remove('is-over')); if (!live) return; if (over && over !== cur.current.drawer) { D.patch(id, { x: origin.x, y: origin.y }); D.sendToDrawer(id, over); } else if (where) D.patch(id, { place: where, x: origin.x, y: origin.y }); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const resize = (dir: string) => (e: React.PointerEvent) => {
    if (e.button !== 0) return; e.stopPropagation(); e.preventDefault(); D.focus(id); const s = { x: e.clientX, y: e.clientY }; const el = e.currentTarget as HTMLElement; el.setPointerCapture(e.pointerId); const b = r; const mw = m.size.minW || 300; const mh = m.size.minH || 220; setMoving(true);
    const move = (v: PointerEvent) => { const dx = v.clientX - s.x; const dy = v.clientY - s.y; let { x, y, w: ww, h } = b; if (dir.includes('e')) ww = Math.max(mw, b.w + dx); if (dir.includes('s')) h = Math.max(mh, b.h + dy); if (dir.includes('w')) { ww = Math.max(mw, b.w - dx); x = b.x + b.w - ww; } if (dir.includes('n')) { h = Math.max(mh, Math.min(b.y + b.h, b.h - dy)); y = b.y + b.h - h; } D.patch(id, { x, y, w: Math.min(ww, D.surface.w), h: Math.min(h, D.surface.h), place: 'free' }); };
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); setMoving(false); };
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  const full = w.place === 'full'; const toggleFull = () => { D.focus(id); D.patch(id, { place: full ? 'free' : 'full' }); };
  const menu = (e: React.MouseEvent) => { e.preventDefault(); D.focus(id); const d = D.get(); openMenu(e, [
    { label: 'Tuck away', icon: 'tuck', keys: 'mod+alt+down', run: () => D.tuck(id) }, { label: full ? 'Back to its size' : 'Fill the desk', icon: full ? 'minimise' : 'maximise', keys: 'mod+alt+up', run: toggleFull }, '-',
    { label: 'Left half', icon: 'split-left', keys: 'mod+alt+left', run: () => D.patch(id, { place: 'left' }) }, { label: 'Right half', icon: 'split-right', keys: 'mod+alt+right', run: () => D.patch(id, { place: 'right' }) }, '-',
    { label: 'Move to drawer', icon: 'drawer', items: [...d.drawers.filter((x) => x.id !== w.drawer).map((x) => ({ label: x.name, run: () => D.sendToDrawer(id, x.id) })), { label: 'New drawer', icon: 'plus', run: () => { const n = D.addDrawer(); D.sendToDrawer(id, n.id); D.focus(id); } }] },
    ...(m.single ? [] : [{ label: `Another ${m.name} window`, icon: 'plus', run: () => D.open(w.app) }]), '-', { label: 'Close', icon: 'close', keys: 'mod+alt+w', run: () => { D.close(id); } }] as any); };
  return <>
    <section ref={root} role="dialog" aria-label={w.title} tabIndex={-1} data-app={w.app} data-win={id} className={`rt-window${focused ? ' is-focused' : ''}${moving ? ' is-moving' : ''}${full || narrow ? ' is-full' : ''}`} style={{ '--tone': `var(--tone-${m.tone})`, '--on-tone': `var(--on-tone-${m.tone}, #fff)`, transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h, zIndex: order, display: visible ? undefined : 'none' } as any} onPointerDownCapture={() => D.focus(id)}>
      <header className="rt-window-head" onPointerDown={drag} onDoubleClick={(e) => { if (!(e.target as HTMLElement).closest('button') && !narrow) toggleFull(); }} onContextMenu={menu}>
        <div className="rt-window-tab"><Icon name={m.icon as any} size={16} /><h2>{w.title}</h2></div>
        <div className="rt-window-tools">
          <button type="button" aria-label="Tuck away" title="Tuck away into its pigeonhole" onClick={() => D.tuck(id)}><Icon name="tuck" size={16} /></button>
          {!narrow && <button type="button" aria-label={full ? 'Back to its size' : 'Fill the desk'} title={full ? 'Back to its size' : 'Fill the desk'} onClick={toggleFull} onContextMenu={menu}><Icon name={full ? 'minimise' : 'maximise'} size={16} /></button>}
          <button type="button" aria-label="Close" title="Close" onClick={() => { D.close(id); }}><Icon name="close" size={16} /></button>
        </div>
      </header>
      <div className="rt-window-body" ref={body}><Guard name={m.name} onClose={() => { D.closers.delete(id); D.close(id); }}><Body app={w.app} win={win} args={w.args} /></Guard></div>
      {!narrow && w.place !== 'full' && ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => <div key={d} className={`rt-grip rt-grip-${d}`} onPointerDown={resize(d)} />)}
    </section>
    {ghost && <Ghost place={ghost} z={order} />}
  </>;
});
function Ghost({ place, z }: { place: Place; z: number }) { const r = D.rectFor(place, { x: 0, y: 0, w: 0, h: 0 }); return <div className="rt-ghost" style={{ transform: `translate(${r.x}px, ${r.y}px)`, width: r.w, height: r.h, zIndex: z - 1 }} />; }
