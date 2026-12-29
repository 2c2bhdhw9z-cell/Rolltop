// Which notes sound when. No sound in here, only counting.
import type { Note, Pattern, Track, Tune } from './types';
import { barSteps, songBars } from './types';

export interface Ev { track: Track; t: number; p: number; v: number; d: number; from?: number; id: string }
interface Ready { p: number; t: number; d: number; v: number; id: string; from?: number }

const ready = new WeakMap<Pattern, Map<string, Ready[]>>();
/** Notes in order, with single-voice tracks cut where the next note begins, and an open hat closed by the next hat. */
export function prepare(track: Track, pattern: Pattern, steps: number): Ready[] {
  const mono = track.kind === 'synth' && !!track.synth?.mono; const key = `${track.kind}${mono}${steps}`; let m = ready.get(pattern); if (!m) ready.set(pattern, (m = new Map())); let out = m.get(key); if (out) return out;
  const notes = pattern.notes.filter((n) => n.t >= 0 && n.t < steps).sort((a, b) => a.t - b.t || a.p - b.p); out = notes.map((n) => ({ ...n }));
  if (mono) { let prev: Ready | null = null; const top: Ready[] = []; for (const n of out) { if (prev && Math.abs(prev.t - n.t) < 0.01) { top[top.length - 1] = n; prev = n; continue; } top.push(n); prev = n; } for (let i = 0; i < top.length; i++) { const next = top[i + 1]; const before = top[i - 1]; if (before && before.t + before.d >= top[i].t - 0.05) top[i].from = before.p; if (next && top[i].t + top[i].d > next.t) top[i].d = next.t - top[i].t; } out = top; }
  if (track.kind === 'drums') { const hats = out.filter((n) => n.p === 42 || n.p === 46); for (const n of out) if (n.p === 46) { const next = hats.find((h) => h.t > n.t + 0.01); n.d = next ? next.t - n.t : steps - n.t + (hats[0]?.t ?? 1e6); } else n.d = 1e6; }
  m.set(key, out); return out;
}
/** The feel: every second sixteenth comes a little later. `swing` goes from 0 to 0.66. */
export const swung = (t: number, swing: number) => { if (!swing) return t; const pair = Math.floor(t / 2) * 2; const x = t - pair; return pair + (x < 1 ? x * (1 + swing) : 1 + swing + (x - 1) * (1 - swing)); };

/** Everything that starts from step `a` up to, but not at, step `b` of the song. */
export function songEvents(tune: Tune, a: number, b: number, skip?: (trackId: string) => boolean): Ev[] {
  const bar = barSteps(tune); const out: Ev[] = [];
  for (const c of tune.clips) {
    const from = c.bar * bar, to = (c.bar + c.bars) * bar; if (to <= a || from >= b || skip?.(c.track)) continue;
    const track = tune.tracks.find((t) => t.id === c.track); const pat = track?.patterns.find((p) => p.id === c.pattern); if (!track || !pat) continue;
    loop(track, pat, pat.bars * bar, from, Math.max(a, from), Math.min(b, to), to, out);
  }
  return out.sort((x, y) => x.t - y.t);
}
function loop(track: Track, pat: Pattern, len: number, origin: number, a: number, b: number, end: number, out: Ev[]) {
  const notes = prepare(track, pat, len); if (!notes.length) return;
  for (let k = Math.floor((a - origin) / len); origin + k * len < b; k++) for (const n of notes) { const t = origin + k * len + n.t; if (t < a - 1e-9 || t >= b - 1e-9) continue; out.push({ track, t, p: n.p, v: n.v, d: track.kind === 'drums' ? n.d : Math.min(n.d, end - t), from: k === 0 && n === notes[0] ? undefined : n.from, id: n.id }); }
}
/** One pattern round and round, with what the other tracks play where the song first uses it. */
export function patternEvents(tune: Tune, trackId: string, patternId: string, a: number, b: number, alone: boolean): Ev[] {
  const track = tune.tracks.find((t) => t.id === trackId); const pat = track?.patterns.find((p) => p.id === patternId); if (!track || !pat) return [];
  const bar = barSteps(tune), len = pat.bars * bar; const out: Ev[] = []; loop(track, pat, len, 0, a, b, Infinity, out);
  if (!alone) { const home = homeBar(tune, trackId, patternId); if (home !== null) { const base = home * bar; for (let k = Math.floor(a / len); k * len < b; k++) for (const e of songEvents(tune, base + Math.max(0, a - k * len), base + Math.min(len, b - k * len), (id) => id === trackId)) out.push({ ...e, t: e.t - base + k * len }); } }
  return out.sort((x, y) => x.t - y.t);
}
/** The first bar of the song in which this pattern is played. */
export const homeBar = (tune: Tune, trackId: string, patternId: string): number | null => tune.clips.filter((c) => c.track === trackId && c.pattern === patternId).reduce<number | null>((n, c) => (n === null || c.bar < n ? c.bar : n), null);
/** What a pattern sounds like as one flat list of notes in the song, for export. */
export const flatten = (tune: Tune): Ev[] => songEvents(tune, 0, songBars(tune) * barSteps(tune));
export type { Note };
