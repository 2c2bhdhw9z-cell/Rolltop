export const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
export const noteName = (p: number) => `${NAMES[((p % 12) + 12) % 12]}${Math.floor(p / 12) - 1}`;
export const isBlack = (p: number) => [1, 3, 6, 8, 10].includes(((p % 12) + 12) % 12);
export const hertz = (p: number) => 440 * 2 ** ((p - 69) / 12);
export const SCALES: { id: string; name: string; steps: number[] }[] = [
  { id: 'major', name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] }, { id: 'minor', name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  { id: 'harmonic', name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] }, { id: 'dorian', name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  { id: 'mixolydian', name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] }, { id: 'lydian', name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  { id: 'phrygian', name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] }, { id: 'majorpent', name: 'Major, five notes', steps: [0, 2, 4, 7, 9] },
  { id: 'minorpent', name: 'Minor, five notes', steps: [0, 3, 5, 7, 10] }, { id: 'blues', name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  { id: 'whole', name: 'Whole tones', steps: [0, 2, 4, 6, 8, 10] }, { id: 'all', name: 'All twelve notes', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
];
export const scaleSteps = (id: string) => (SCALES.find((s) => s.id === id) ?? SCALES[0]).steps;
export const inScale = (p: number, key: number, scale: string) => scaleSteps(scale).includes((((p - key) % 12) + 12) % 12);
/** The nearest note that belongs to the scale; downwards when two are equally near. */
export function toScale(p: number, key: number, scale: string) { for (let d = 0; d < 7; d++) { if (inScale(p - d, key, scale)) return p - d; if (inScale(p + d, key, scale)) return p + d; } return p; }
/** So many places up or down the scale. */
export function walk(p: number, by: number, key: number, scale: string) { let q = toScale(p, key, scale); const dir = Math.sign(by); for (let i = Math.abs(by); i > 0; i--) { do q += dir; while (!inScale(q, key, scale)); } return q; }
export const CHORDS = [{ value: 'one', label: 'Single notes', at: [0] }, { value: 'fifth', label: 'Fifths', at: [0, 4] }, { value: 'triad', label: 'Chords of three', at: [0, 2, 4] }, { value: 'seventh', label: 'Chords of four', at: [0, 2, 4, 6] }];
/** A chord built on `p` out of notes of the scale. */
export const chordOn = (p: number, kind: string, key: number, scale: string) => { const at = (CHORDS.find((c) => c.value === kind) ?? CHORDS[0]).at; const steps = scaleSteps(scale); return steps.length === 7 ? at.map((n) => (n ? walk(p, n, key, scale) : p)) : at.map((n) => (n ? toScale(p + [0, 0, 4, 0, 7, 0, 11][n], key, scale) : p)); };
