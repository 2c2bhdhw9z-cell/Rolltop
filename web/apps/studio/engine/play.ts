// From an event to a sound: used by the live transport and by the offline renderer alike.
import { drumBuffer, laneOf, PAD } from './drums';
import { Mixer } from './mixer';
import type { Ev } from './timeline';
import type { Track } from './types';
import { playBuffer, playSampler, playSynth, type Voice } from './voices';

export type Samples = (fileId: string) => AudioBuffer | null | undefined;
export function strike(mixer: Mixer, samples: Samples, track: Track, p: number, v: number, at: number, dur: number | null, from?: number): Voice | null {
  const ctx = mixer.ctx, out = mixer.input(track.id);
  if (track.kind === 'drums') { const lane = laneOf(p); if (!lane || !track.kit) return null; const pad = track.kit.pads[lane.id] ?? PAD; if (pad.level <= 0) return null; return playBuffer(ctx, out, drumBuffer(ctx, track.kit, lane.id), { at, gain: pad.level * (0.15 + 0.85 * v) * v ** 0.5, pan: pad.pan, dur: lane.id === 'open' && dur !== null && dur < 60 ? dur : null, release: 0.03 }); }
  if (track.kind === 'sampler') { const s = track.sampler; const b = s?.file ? samples(s.file) : null; return s && b ? playSampler(ctx, out, s, b, p, v, at, dur) : null; }
  return track.synth ? playSynth(ctx, out, track.synth, p, v, at, dur, from) : null;
}
export const isKick = (e: Ev) => e.track.kind === 'drums' && e.p === 36;
