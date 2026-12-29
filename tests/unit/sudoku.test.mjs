// node --test tests/unit/sudoku.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { clashes, fullGrid, isUnique, parse, rngFrom, show, solve, UNITS } from '../../web/apps/sudoku/engine.ts';
import { dig, generate } from '../../web/apps/sudoku/make.ts';
import { candidates, explain, grade, LEVELS, nextStep, apply } from '../../web/apps/sudoku/logic.ts';

test('a full grid keeps the rule', () => { for (let i = 0; i < 20; i++) { const g = fullGrid(rngFrom(`f${i}`)); assert.equal(clashes(g).size, 0); for (const u of UNITS) assert.equal(new Set(u.map((c) => g[c])).size, 9); } });
test('the solver counts solutions', () => {
  assert.equal(solve(Array(81).fill(0), 2).count, 2);
  const g = parse('530070000600195000098000060800060003400803001700020006060000280000419005000080079'); const r = solve(g, 2);
  assert.equal(r.count, 1); assert.equal(show(r.solution), '534678912672195348198342567859761423426853791713924856961537284287419635345286179');
  const bad = g.slice(); bad[2] = 5; assert.equal(solve(bad, 2).count, 0);
});
test('every level gives puzzles of that level with one solution, solvable by reasoning', () => {
  for (const level of LEVELS) for (let i = 0; i < 12; i++) {
    const p = generate(level, `t${i}`); const g = parse(p.givens); assert.ok(isUnique(g), `${level} ${i} unique`); const r = grade(g);
    assert.ok(r.solved); assert.equal(r.level, level); assert.equal(show(r.left), p.solution);
    for (let c = 0; c < 81; c++) if (g[c]) assert.equal(g[c], Number(p.solution[c]));
  }
});
test('the same seed gives the same puzzle, another seed another', () => { assert.deepEqual(generate('hard', '2026-12-29'), generate('hard', '2026-12-29')); assert.notEqual(generate('hard', 'a').givens, generate('hard', 'b').givens); });
test('no step ever contradicts the solution', () => {
  const rng = rngFrom('steps'); const seen = new Set();
  for (let i = 0; i < 400; i++) { const full = fullGrid(rng); const g = dig(full, 22, rng); const s = { g: g.slice(), cand: candidates(g) }; for (let st; (st = nextStep(s)); apply(s, st)) { seen.add(st.id); if (st.place) assert.equal(full[st.place.cell], st.place.digit, st.name); for (const o of st.out) assert.notEqual(full[o.cell], o.digit, `${st.name}: ${st.text}`); assert.ok(st.place || st.out.length); } }
  for (const id of ['pointing', 'claiming', 'naked-pair', 'hidden-pair', 'naked-triple', 'x-wing', 'swordfish', 'xy-wing', 'xyz-wing', 'w-wing', 'colouring', 'xy-chain']) assert.ok(seen.has(id), `${id} was tried`);
});
test('hints lead from the start to the end, one number at a time', () => {
  for (const level of LEVELS) for (let i = 0; i < 6; i++) {
    const p = generate(level, `h${i}`); const g = parse(p.givens);
    for (let n = 0; n < 81 && g.some((v) => !v); n++) { const way = explain(g); const last = way.at(-1); assert.ok(last?.place, `${level} ${i} finds a number`); assert.equal(String(last.place.digit), p.solution[last.place.cell]); for (const st of way) for (const o of st.out) assert.notEqual(String(o.digit), p.solution[o.cell]); g[last.place.cell] = last.place.digit; }
    assert.equal(show(g), p.solution);
  }
});
