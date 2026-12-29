// ---- playing strength. Low levels look only one or two moves ahead, judge roughly and sometimes play what comes to mind.
export interface Level { name: string; hint: string; depth: number; ms: number; rough: number; whim: number }
export const LEVELS: Level[] = [
  { name: 'First steps', hint: 'Knows how the pieces move, often gives them away', depth: 1, ms: 300, rough: 230, whim: 0.55 },
  { name: 'Easy', hint: 'Takes what is free, misses most threats', depth: 1, ms: 300, rough: 140, whim: 0.28 },
  { name: 'Casual', hint: 'Sees threats one move ahead, slips now and then', depth: 2, ms: 400, rough: 95, whim: 0.11 },
  { name: 'Steady', hint: 'Seldom gives a piece away', depth: 3, ms: 600, rough: 55, whim: 0.03 },
  { name: 'Keen', hint: 'Finds short tactics', depth: 4, ms: 900, rough: 28, whim: 0 },
  { name: 'Strong', hint: 'Punishes most mistakes', depth: 6, ms: 1200, rough: 9, whim: 0 },
  { name: 'Hard', hint: 'Plays as well as it can in a second', depth: 40, ms: 1100, rough: 0, whim: 0 },
  { name: 'Hardest', hint: 'Thinks for up to four seconds a move', depth: 64, ms: 4000, rough: 0, whim: 0 },
];
