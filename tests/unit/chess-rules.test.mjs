// The rules, proven by counting: the numbers of positions after n half moves are known for these test positions.
import { test } from 'node:test'; import assert from 'node:assert/strict';
import { Position, START, perft, san, fromSan, fromUci, uci, verdict, insufficient, canWin, problem } from '../../web/apps/chess/rules.js';
const deep = process.env.DEEP === '1';
const counts = [
  ['start', START, [20, 400, 8902, 197281, 4865609]],
  ['castling, pins, en passant (Kiwipete)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603]],
  ['en passant that uncovers the king', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['promotion with check', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
  ['a quiet middle game', 'r4rk1/1pp1qppp/p1np1n2/2b1p1B1/2B1P1b1/P1NP1N2/1PP1QPPP/R4RK1 w - - 0 10', [46, 2079, 89890, 3894594]],
];
for (const [what, fen, want] of counts) test(`perft: ${what}`, () => { const p = new Position(fen); const h = [p.ha, p.hb]; want.forEach((n, i) => { if (n > 1e6 && !deep) return; assert.equal(perft(p, i + 1), n, `depth ${i + 1}`); }); assert.equal(p.fen(), new Position(fen).fen()); assert.deepEqual([p.ha, p.hb], h); });

test('the running hash is the same as one made from scratch', () => { const p = new Position(counts[1][1]); let x = 7; for (let i = 0; i < 300; i++) { const l = p.moves(); if (!l.length || p.half > 90) break; x = (x * 48271) % 2147483647; p.make(l[x % l.length]); const q = new Position(p.fen()); assert.equal(q.ha, p.ha, p.fen()); assert.equal(q.hb, p.hb); assert.equal(q.fen(), p.fen()); } });
const play = (moves, fen) => { const p = new Position(fen); const keys = [p.key()]; for (const t of moves.split(' ')) { const m = fromSan(p, t); assert.ok(m, `${t} in ${p.fen()}`); p.make(m); keys.push(p.key()); } return [p, keys]; };
test('fool’s mate', () => { const [p, k] = play('f3 e5 g4 Qh4'); assert.deepEqual(verdict(p, k), { result: '0-1', reason: 'mate' }); });
test('stalemate', () => assert.deepEqual(verdict(new Position('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')), { result: '1/2-1/2', reason: 'stalemate' }));
test('the third time the same position is a draw, the second is not', () => { let [p, k] = play('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1'); assert.equal(verdict(p, k), null); [p, k] = play('Nf3 Nf6 Ng1 Ng8 Nf3 Nf6 Ng1 Ng8'); assert.equal(verdict(p, k).reason, 'repetition'); });
test('lost castling rights make a different position', () => { const [p, k] = play('Ke2 Ke7 Ke1 Ke8 Ke2 Ke7 Ke1 Ke8', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'); assert.equal(verdict(p, k), null); });
test('en passant only counts when it can be done', () => { assert.equal(new Position('4k3/8/8/8/4P3/8/8/4K3 b - e3 0 1').fen().split(' ')[3], '-'); const pinned = new Position('8/8/8/8/k2pP2R/8/8/4K3 b - e3 0 1'); assert.equal(pinned.key().split(' ')[3], '-'); assert.ok(!pinned.moves().some((m) => uci(m) === 'd4e3')); });
test('fifty moves', () => { const p = new Position('6k1/8/8/8/8/8/4R3/4K3 w - - 99 80'); assert.equal(verdict(p), null); p.make(fromSan(p, 'Rd2')); assert.equal(verdict(p).reason, 'fifty'); });
test('mate on the hundredth half move still wins', () => { const p = new Position('6k1/5ppp/8/8/8/8/8/R3K3 w - - 99 80'); p.make(fromSan(p, 'Ra8')); assert.equal(verdict(p).reason, 'mate'); });
test('not enough pieces to mate', () => {
  for (const f of ['4k3/8/8/8/8/8/8/4K3', '4k3/8/8/8/8/8/8/3NK3', '4k3/8/8/8/8/8/8/3BK3', '2b1k3/8/8/8/8/8/8/3BK3']) assert.equal(insufficient(new Position(`${f} w - - 0 1`)), true, f);
  for (const f of ['3bk3/8/8/8/8/8/8/3BK3', '3nk3/8/8/8/8/8/8/3NK3', '4k3/8/8/8/8/8/P7/4K3', '4k3/8/8/8/8/8/8/2NNK3', '4k3/8/8/8/8/8/8/3RK3']) assert.equal(insufficient(new Position(`${f} w - - 0 1`)), false, f);
  assert.equal(canWin(new Position('4k3/8/8/8/8/8/8/Q3K3 w - - 0 1'), 1), false); assert.equal(canWin(new Position('4k3/p7/8/8/8/8/8/N3K3 w - - 0 1'), 0), true); assert.equal(canWin(new Position('4k3/8/8/8/8/8/8/N3K3 w - - 0 1'), 0), false);
});
test('castling: not out of, through or into check, and not after the rook was taken', () => {
  const can = (fen) => new Position(fen).moves().map(uci).filter((u) => u === 'e1g1' || u === 'e1c1'); const r = 'R3K2R w KQ - 0 1';
  assert.deepEqual(can(`4k3/8/8/8/8/8/8/${r}`), ['e1g1', 'e1c1']); assert.deepEqual(can(`4kr2/8/8/8/8/8/8/${r}`), ['e1c1']); assert.deepEqual(can(`1k2r3/8/8/8/8/8/8/${r}`), []); assert.deepEqual(can(`1r2k3/8/8/8/8/8/8/${r}`), ['e1g1', 'e1c1']); assert.deepEqual(can(`4k1r1/8/8/8/8/8/8/${r}`), ['e1c1']);
  const [p] = play('Bxh1', '4k3/1b6/8/8/8/8/8/R3K2R b KQ - 0 1'); assert.equal(p.fen().split(' ')[2], 'Q');
});
test('names of moves', () => {
  const s = (fen, u) => { const p = new Position(fen); return san(p, fromUci(p, u)); };
  assert.equal(s('4k3/8/8/8/8/8/8/R4RK1 w - - 0 1', 'a1d1'), 'Rad1'); assert.equal(s('R7/4k3/8/8/8/8/8/R5K1 w - - 0 1', 'a1a4'), 'R1a4'); assert.equal(s('4k3/P7/8/8/8/8/8/6K1 w - - 0 1', 'a7a8q'), 'a8=Q+'); assert.equal(s('6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1', 'a1a8'), 'Ra8#');
  assert.equal(s('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 'e5d6'), 'exd6'); assert.equal(s('8/k7/8/8/1Q5Q/8/8/K6Q w - - 0 1', 'h4e1'), 'Qh4e1');
  for (const c of counts) { const p = new Position(c[1]); for (const m of p.moves()) assert.equal(fromSan(p, san(p, m)), m, san(p, m)); }
});
test('reads what people type', () => { const p = new Position(); for (const [t, u] of [['e4', 'e2e4'], ['nf3', 'g1f3'], ['Nf3', 'g1f3'], ['e2e4', 'e2e4'], ['e2-e4', 'e2e4'], ['Ng1f3', 'g1f3']]) assert.equal(uci(fromSan(p, t)), u); assert.equal(fromSan(p, 'e5'), 0); assert.equal(fromSan(p, ''), 0); const b = new Position('4k3/8/8/8/3p4/2P5/1B6/4K3 w - - 0 1'); assert.equal(uci(fromSan(b, 'cxd4')), 'c3d4'); assert.equal(fromSan(b, 'bxd4'), 0); });
test('impossible positions are refused in words', () => { for (const f of ['', 'x', '8/8/8/8/8/8/8/8 w - - 0 1', 'P3k3/8/8/8/8/8/8/4K3 w - - 0 1', '4k3/4R3/8/8/8/8/8/4K3 w - - 0 1', '9/8/8/8/8/8/8/8 w', null]) assert.ok(problem(f)); assert.equal(problem(START), null); });
