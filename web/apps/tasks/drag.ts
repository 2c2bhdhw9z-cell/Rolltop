// Dragging tasks between rows, columns, days and the names in the sidebar. Mouse at once, fingers after a short hold.
import { useEffect, useRef, type RefObject } from 'react';
export interface DragEnd { ids: string[]; group?: string; before: string | null; depth: number; side?: string }
interface Options { ids: (id: string) => string[]; under: (ids: string[]) => string[]; label: (ids: string[]) => string; done: (d: DragEnd) => void }

export function useDrag(root: RefObject<HTMLElement | null>, o: Options) {
  const opt = useRef(o); opt.current = o;
  useEffect(() => {
    const el = root.current; if (!el) return;
    let from: { x: number; y: number; id: string; depth: number; touch: boolean } | null = null; let live = false; let hold = 0; let ids: string[] = []; let ghost: HTMLElement | null = null; let line: HTMLElement | null = null; let end: DragEnd | null = null; let at = { x: 0, y: 0 }; let frame = 0; let lit: Element | null = null;
    const light = (x: Element | null) => { if (lit !== x) { lit?.classList.remove('is-drop'); x?.classList.add('is-drop'); lit = x; } };
    const start = () => {
      if (!from) return; live = true; ids = opt.current.ids(from.id); const all = new Set([...ids, ...opt.current.under(ids)]); el.querySelectorAll<HTMLElement>('[data-task]').forEach((r) => { if (all.has(r.dataset.task!)) r.classList.add('is-moving'); });
      ghost = document.createElement('div'); ghost.className = 'app-tasks-ghost'; ghost.textContent = opt.current.label(ids); line = document.createElement('div'); line.className = 'app-tasks-line'; line.hidden = true; document.body.append(ghost, line); el.classList.add('is-dragging'); getSelection()?.removeAllRanges(); look(); frame = requestAnimationFrame(scroll);
    };
    const look = () => {
      if (!ghost || !line || !from) return; ghost.style.transform = `translate(${at.x + 12}px, ${at.y + 8}px)`; const hit = document.elementFromPoint(at.x, at.y); const side = hit?.closest<HTMLElement>('[data-side]'); const group = el.contains(hit) ? hit?.closest<HTMLElement>('[data-drop]') : null;
      end = null; line.hidden = true; if (side && el.contains(side)) { light(side); end = { ids, side: side.dataset.side!, before: null, depth: 0 }; return; } if (!group) { light(null); return; } light(group.hasAttribute('data-nest') ? null : group);
      const rows = [...group.querySelectorAll<HTMLElement>('[data-task]')].filter((r) => !r.classList.contains('is-moving')); let i = rows.findIndex((r) => { const b = r.getBoundingClientRect(); return at.y < b.top + b.height / 2; }); if (i < 0) i = rows.length;
      let depth = 0; if (group.hasAttribute('data-nest')) { const pd = i ? Number(rows[i - 1].dataset.depth) : -1; const nd = i < rows.length ? Number(rows[i].dataset.depth) : 0; const max = Math.min(pd + 1, 3); depth = Math.max(Math.min(nd, Math.max(max, 0)), Math.min(max, from.depth + Math.round((at.x - from.x) / 26))); depth = Math.max(0, depth); }
      const box = (group.querySelector('[data-rows]') ?? group).getBoundingClientRect(); const y = i < rows.length ? rows[i].getBoundingClientRect().top : rows.length ? rows[rows.length - 1].getBoundingClientRect().bottom : box.top + 1; const inset = group.hasAttribute('data-nest') ? 44 + depth * 24 : 4;
      line.hidden = false; line.style.cssText = `left:${box.left + inset}px;top:${y - 1}px;width:${Math.max(20, box.width - inset - 4)}px`; end = { ids, group: group.dataset.drop!, before: rows[i]?.dataset.task ?? null, depth };
    };
    const scroll = () => {
      if (!live) return; for (const s of document.elementsFromPoint(at.x, at.y)) { const box = s.closest<HTMLElement>('[data-scroll]'); if (!box || !el.contains(box)) continue; const b = box.getBoundingClientRect(); const by = (a: number, lo: number, hi: number) => (a < lo + 44 ? -Math.ceil((lo + 44 - a) / 4) : a > hi - 44 ? Math.ceil((a - hi + 44) / 4) : 0); const t = box.scrollTop; const l = box.scrollLeft; box.scrollTop += by(at.y, b.top, b.bottom); box.scrollLeft += by(at.x, b.left, b.right); if (t !== box.scrollTop || l !== box.scrollLeft) look(); break; }
      frame = requestAnimationFrame(scroll);
    };
    const stop = (drop: boolean) => {
      clearTimeout(hold); cancelAnimationFrame(frame); const was = live; const d = end; from = null; live = false; end = null; light(null); ghost?.remove(); line?.remove(); ghost = line = null; el.classList.remove('is-dragging'); el.querySelectorAll('.is-moving').forEach((r) => r.classList.remove('is-moving'));
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); window.removeEventListener('keydown', key, true);
      if (was) { const eat = (e: Event) => { e.stopPropagation(); e.preventDefault(); }; window.addEventListener('click', eat, { capture: true, once: true }); setTimeout(() => window.removeEventListener('click', eat, true), 60); if (drop && d) opt.current.done(d); }
    };
    const move = (e: PointerEvent) => { if (!from) return; at = { x: e.clientX, y: e.clientY }; const far = Math.hypot(e.clientX - from.x, e.clientY - from.y); if (!live) { if (from.touch) { if (far > 9) stop(false); return; } if (far < 6) return; start(); } else look(); };
    const up = () => stop(true); const cancel = () => stop(false); const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && live) { e.preventDefault(); e.stopPropagation(); stop(false); } };
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement; const row = t.closest<HTMLElement>('[data-task]'); if (!row || e.button || !e.isPrimary || t.closest('button, input, textarea, a, [data-nodrag]') || row.hasAttribute('data-fixed')) return;
      from = { x: e.clientX, y: e.clientY, id: row.dataset.task!, depth: Number(row.dataset.depth || 0), touch: e.pointerType !== 'mouse' }; at = { x: e.clientX, y: e.clientY }; if (from.touch) hold = window.setTimeout(start, 380);
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); window.addEventListener('keydown', key, true);
    };
    const touch = (e: TouchEvent) => { if (live) e.preventDefault(); }; el.addEventListener('pointerdown', down); el.addEventListener('touchmove', touch, { passive: false });
    return () => { stop(false); el.removeEventListener('pointerdown', down); el.removeEventListener('touchmove', touch); };
  }, [root]);
}
