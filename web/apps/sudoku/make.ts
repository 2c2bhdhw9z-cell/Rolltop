// Makes puzzles of a wanted level.
import { fullGrid, isUnique, rngFrom, show, shuffled, type Grid, type Rng } from './engine.ts';
import { grade, LEVELS, type Level } from './logic.ts';

export interface Puzzle { givens: string; solution: string; level: Level; score: number; hardest: string }
/** How many numbers may stay at the start, per level. */
const FEWEST: Record<Level, number> = { easy: 36, medium: 30, hard: 24, expert: 22, fiendish: 22 };

/** Takes numbers away from a full grid, two at a time in a half turn, as long as one solution remains. */
export function dig(full: Grid, keep: number, rng: Rng): Grid {
  const g = full.slice(); let left = 81;
  for (const c of shuffled(Array.from({ length: 41 }, (_, i) => i), rng)) {
    const o = 80 - c; const n = c === o ? 1 : 2; if (left - n < keep) continue;
    const a = g[c]; const b = g[o]; g[c] = 0; g[o] = 0; if (isUnique(g)) left -= n; else { g[c] = a; g[o] = b; }
  }
  return g;
}
/** Makes a puzzle of exactly this level. The same seed always gives the same puzzle. */
export function generate(level: Level, seed: string, tick?: (tries: number) => void): Puzzle {
  const rng = rngFrom(`${level}:${seed}`); let near: Puzzle | null = null;
  for (let i = 1; ; i++) {
    const full = fullGrid(rng); const givens = dig(full, FEWEST[level], rng); const g = grade(givens);
    if (g.solved) {
      const p: Puzzle = { givens: show(givens), solution: show(full), level: g.level, score: g.score, hardest: g.hardest };
      if (g.level === level) return p;
      const far = (x: Puzzle) => Math.abs(LEVELS.indexOf(x.level) - LEVELS.indexOf(level)); if (!near || far(p) < far(near)) near = p;
    }
    if (i % 20 === 0) tick?.(i);
    if (i >= 6000) return near!;
  }
}
