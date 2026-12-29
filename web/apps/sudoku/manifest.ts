import type { Manifest } from '@rt/sdk';
export default {
  id: 'sudoku', name: 'Sudoku', blurb: 'Graded puzzles with one solution, and hints that explain', category: 'play',
  icon: 'sudoku', tone: 'sky', size: { w: 900, h: 680, minW: 340, minH: 420 },
  keywords: ['puzzle', 'numbers', 'game', 'logic', 'daily'],
} satisfies Manifest;
