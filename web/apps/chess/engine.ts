// The worker around the engine. One question at a time; to stop it, the page ends the worker.
import { choose, forget, replay, think } from './search';
type Ask = { id: number; do: 'play' | 'look'; fen: string; moves: string[]; level?: number; ms?: number; depth?: number; lines?: number };
self.onmessage = (e: MessageEvent<Ask>) => {
  const a = e.data; const send = (m: any) => (self as any).postMessage({ id: a.id, ...m });
  try {
    const { p, before } = replay(a.fen, a.moves); if (!p.anyMove()) return send({ done: true });
    if (a.do === 'play') { if (a.moves.length < 2) forget(); send({ done: true, choice: choose(p, before, a.level ?? 0, a.ms) }); }
    else { let last = 0; const r = think(p, before, { depth: a.depth, ms: a.ms, lines: a.lines, onInfo: (i) => { const t = performance.now(); if (i.depth > 3 && t - last > 90) { last = t; send({ info: i }); } } }); send({ info: r, done: true }); }
  } catch (x: any) { send({ error: String(x?.message || x), done: true }); }
};
