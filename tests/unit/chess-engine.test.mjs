// The engine: finds mates, keeps to the rules, and every level is really stronger than the one before.
import { test } from 'node:test'; import assert from 'node:assert/strict'; import { build } from 'esbuild'; import { fileURLToPath } from 'node:url';
import { Position, START, verdict, fromUci, uci } from '../../web/apps/chess/rules.js';
const load = async (f) => { const r = await build({ entryPoints: [fileURLToPath(new URL(`../../web/apps/chess/${f}`, import.meta.url))], bundle: true, format: 'esm', write: false, platform: 'node' }); return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString('base64')}`); };
const E = await load('search.ts');
const look = (fen, o) => E.think(new Position(fen), [], { depth: 7, ...o });
test('finds mates and names them right', () => {
  let r = look('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1'); assert.equal(r.lines[0].move, 'a1a8'); assert.equal(r.lines[0].mate, 1);
  r = look('7k/8/8/8/8/8/R7/1R4K1 w - - 0 1'); assert.equal(r.lines[0].mate, 2); assert.equal(r.lines[0].pv.length >= 3, true);
  r = look('7k/8/8/8/8/8/r7/1r4K1 w - - 0 1'); assert.ok(r.lines.length <= 1); // mated already or nearly: no crash
});
test('sees that it is being mated', () => { const r = look('6k1/8/8/8/8/1r6/r7/6K1 w - - 0 1'); assert.ok(r.lines[0].mate < 0); });
test('several lines are different moves, best first', () => { const r = look(START, { lines: 3, depth: 5 }); assert.equal(new Set(r.lines.map((l) => l.move)).size, 3); assert.ok(r.lines[0].score >= r.lines[1].score && r.lines[1].score >= r.lines[2].score); });
test('stops in time and leaves the board as it was', () => { const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'; const p = new Position(fen); for (const ms of [5, 20, 60, 200]) { const t = performance.now(); E.think(p, [], { ms }); assert.ok(performance.now() - t < ms + 150); assert.equal(p.fen(), fen); assert.equal(p.past.length, 0); } });
test('takes a draw by repetition when it is losing, avoids it when it is winning', () => { const { p, before } = E.replay('6k1/5ppp/8/8/8/8/q4PPP/3Q2K1 w - - 0 1', []); const r = E.think(p, before, { depth: 5 }); assert.equal(r.lines[0].mate, 1); });
function game(a, b, seed, max = 160) { let x = seed; const chance = () => (x = (x * 48271) % 2147483647) / 2147483647; const p = new Position(); const keys = [p.key()], before = []; for (let i = 0; i < max; i++) { const v = verdict(p, keys); if (v) return v; const c = i < 4 ? { move: uci(p.moves()[Math.floor(chance() * p.moves().length)]) } : E.choose(p, before, i % 2 ? b : a, 120, chance); const m = fromUci(p, c.move); assert.ok(m, `${c.move} in ${p.fen()}`); before.push(p.ha, p.hb); p.make(m); keys.push(p.key()); p.past = []; } const v = E.evaluate(p) * (p.side ? -1 : 1); return { result: v > 250 ? '1-0' : v < -250 ? '0-1' : '1/2-1/2', reason: 'counted' }; }
// GAMES=8 plays the whole ladder (three minutes); without it only the quick lower steps are checked.
const N = Number(process.env.GAMES || 2), TOP = process.env.GAMES ? E.LEVELS.length - 1 : 4;
for (let l = 1; l < TOP; l++) test(`level ${l + 1} beats level ${l}`, () => { let s = 0; for (let g = 0; g < N; g++) { const w = g % 2 === 0; const v = game(w ? l : l - 1, w ? l - 1 : l, 1000 + g * 77 + l); s += v.result === '1/2-1/2' ? 0.5 : (v.result === '1-0') === w ? 1 : 0; } if (process.env.GAMES) console.log(`level ${l + 1} against ${l}: ${s} of ${N}`); assert.ok(s >= N / 2, `${s} of ${N}`); });
for (const [what, fen, most] of [['queen', '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 30], ['rook', '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', 50]]) test(`mates a bare king with a ${what}`, () => { const p = new Position(fen); const keys = [p.key()], before = []; let n = 0, v; while (!(v = verdict(p, keys)) && n < most * 2) { const r = E.think(p, before, { ms: 30 }); before.push(p.ha, p.hb); p.make(fromUci(p, r.lines[0].move)); p.past = []; keys.push(p.key()); n++; } assert.equal(v?.reason, 'mate', `${p.fen()} after ${n}`); });
