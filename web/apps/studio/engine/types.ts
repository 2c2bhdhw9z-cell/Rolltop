// What a .tune file holds. Time is counted in steps: one step is a sixteenth note.
export type Wave = 'sine' | 'triangle' | 'sawtooth' | 'square';
export interface Env { a: number; d: number; s: number; r: number }
export interface Osc { wave: Wave; oct: number; semi: number; fine: number; level: number }
export interface SynthPatch {
  a: Osc; b: Osc; noise: number;
  /** Copies of each oscillator, spread by so many cents and over the width of the room. */
  unison: number; spread: number;
  /** How much oscillator B bends the pitch of A (bells, electric pianos). */
  fm: number;
  filter: { type: 'lowpass' | 'highpass' | 'bandpass'; freq: number; q: number; env: number; track: number; steep: boolean };
  amp: Env; fenv: Env;
  lfo: { wave: Wave; rate: number; depth: number; to: 'pitch' | 'filter' | 'level' };
  glide: number; mono: boolean; level: number;
}
export interface Pad { level: number; tune: number; decay: number; pan: number }
export interface Kit { base: KitId; pads: Record<string, Pad> }
export type KitId = 'room' | 'circuit' | 'dust' | 'stationery';
export interface SamplerPatch {
  file: string | null; name: string; root: number; tune: number; start: number; end: number;
  mode: 'notes' | 'slices'; slices: number; loop: boolean; reverse: boolean; attack: number; release: number;
}
export interface Note { id: string; t: number; d: number; p: number; v: number }
export interface Pattern { id: string; name: string; bars: number; notes: Note[] }
export type TrackKind = 'synth' | 'drums' | 'sampler';
export type ToneName = 'moss' | 'sky' | 'plum' | 'rust' | 'brass' | 'ink' | 'rose' | 'teal';
export interface Track {
  id: string; name: string; tone: ToneName; kind: TrackKind; preset?: string;
  synth?: SynthPatch; kit?: Kit; sampler?: SamplerPatch;
  patterns: Pattern[];
  vol: number; pan: number; mute: boolean; solo: boolean; reverb: number; delay: number; duck: number; drive: number;
  eq: { low: number; mid: number; high: number };
}
/** A stretch of the song in which a track plays one of its patterns, again and again if it is longer. */
export interface Clip { id: string; track: string; pattern: string; bar: number; bars: number }
export interface Master {
  vol: number;
  reverb: { size: number; damp: number; level: number };
  delay: { steps: number; feedback: number; damp: number; level: number };
  comp: number;
}
export interface Tune {
  v: 1; bpm: number; swing: number; beats: number; key: number; scale: string;
  tracks: Track[]; clips: Clip[]; master: Master;
  loop: { on: boolean; from: number; to: number }; note?: string;
}
export const barSteps = (t: Pick<Tune, 'beats'>) => t.beats * 4;
export const songBars = (t: Pick<Tune, 'clips'>) => t.clips.reduce((n, c) => Math.max(n, c.bar + c.bars), 0);
export const stepSeconds = (bpm: number) => 60 / bpm / 4;
let n = 0;
export const uid = (p = 'n') => `${p}${Date.now().toString(36).slice(-5)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;
