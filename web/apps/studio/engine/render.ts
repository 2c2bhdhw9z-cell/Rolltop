// The whole tune as samples, faster than it plays.
import { LATENCY, Mixer } from './mixer';
import { isKick, strike, type Samples } from './play';
import { songEvents, swung, type Ev } from './timeline';
import { barSteps, songBars, stepSeconds, type Tune } from './types';

export interface RenderOptions { rate?: number; samples?: Samples; /** Bars, for a part of the song. */ from?: number; to?: number; /** Only this track. */ only?: string; /** Seconds for the last sounds to die away. */ tail?: number; onProgress?: (part: number) => void; stopped?: () => boolean; events?: Ev[] }
export class Stopped extends Error { constructor() { super('Stopped'); } }

export async function renderTune(tune: Tune, o: RenderOptions = {}): Promise<AudioBuffer> {
  const rate = o.rate ?? 44100, bar = barSteps(tune), sp = stepSeconds(tune.bpm); const a = (o.from ?? 0) * bar, b = (o.to ?? Math.max(1, songBars(tune))) * bar;
  const tail = o.tail ?? Math.min(6, 0.6 + tune.master.reverb.size * 0.8); const skip = Math.round(LATENCY * rate); const length = Math.ceil(((b - a) * sp + tail) * rate) + skip;
  const ctx = new OfflineAudioContext(2, length, rate); const mixer = new Mixer(ctx, ctx.destination); mixer.apply(tune, o.only); const samples = o.samples ?? (() => null);
  const events = o.events ?? songEvents(tune, a, b); const lead = 0; let i = 0;
  // Notes are handed over in slices of two seconds, so that a long song does not carry all its notes at once.
  const hand = (until: number) => { for (; i < events.length; i++) { const e = events[i]; const at = lead + (swung(e.t, tune.swing) - a) * sp; if ((e.t - a) * sp >= until) break; if (isKick(e)) mixer.duck(at, sp); if (o.only && e.track.id !== o.only) continue; strike(mixer, samples, e.track, e.p, e.v, Math.max(0, at), e.d * sp, e.from); } };
  const total = length / rate; const slice = 2; let halt: ((e: Error) => void) | null = null; const halted = new Promise<never>((_, no) => { halt = no; }); halted.catch(() => {});
  if (typeof ctx.suspend === 'function') { hand(slice + 0.5); for (let t = slice; t < total - 0.05; t += slice) ctx.suspend(t).then(() => { if (o.stopped?.()) { halt!(new Stopped()); return; } hand(t + slice + 0.5); o.onProgress?.(t / total); return ctx.resume(); }); } else hand(Infinity);
  const full = await Promise.race([ctx.startRendering(), halted]); o.onProgress?.(1);
  const out = new AudioBuffer({ numberOfChannels: 2, length: length - skip, sampleRate: rate }); for (let c = 0; c < 2; c++) out.copyToChannel(full.getChannelData(c).subarray(skip), c); return out;
}

/** The loudest sample. */
export const peakOf = (b: AudioBuffer) => { let top = 0; for (let c = 0; c < b.numberOfChannels; c++) for (const x of b.getChannelData(c)) { const y = Math.abs(x); if (y > top) top = y; } return top; };
export function encodeWav(b: AudioBuffer, o: { bits?: 16 | 24; gain?: number; title?: string } = {}): Blob {
  const bits = o.bits ?? 16, ch = b.numberOfChannels, by = bits / 8, data = b.length * ch * by; const enc = new TextEncoder(); const info: Uint8Array[] = [];
  if (o.title) { const t = enc.encode(o.title); const pad = (t.length + 1) % 2; const body = new Uint8Array(4 + 8 + t.length + 1 + pad); body.set(enc.encode('INFOINAM')); new DataView(body.buffer).setUint32(8, t.length + 1, true); body.set(t, 12); info.push(body); }
  const extra = info.reduce((n, x) => n + 8 + x.length, 0); const buf = new ArrayBuffer(44 + data + extra); const v = new DataView(buf); const str = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + data + extra, true); str(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, b.sampleRate, true); v.setUint32(28, b.sampleRate * ch * by, true); v.setUint16(32, ch * by, true); v.setUint16(34, bits, true); str(36, 'data'); v.setUint32(40, data, true);
  const chans = Array.from({ length: ch }, (_, c) => b.getChannelData(c)); const g = o.gain ?? 1; let at = 44, seed = 1; const r = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  if (bits === 16) for (let i = 0; i < b.length; i++) for (let c = 0; c < ch; c++) { const x = chans[c][i] * g; const y = Math.round(x * 32767 + (x === 0 ? 0 : r() - r())); v.setInt16(at, y > 32767 ? 32767 : y < -32768 ? -32768 : y, true); at += 2; }
  else for (let i = 0; i < b.length; i++) for (let c = 0; c < ch; c++) { const y = Math.max(-8388608, Math.min(8388607, Math.round(chans[c][i] * g * 8388607))); v.setUint8(at, y & 255); v.setUint8(at + 1, (y >> 8) & 255); v.setUint8(at + 2, (y >> 16) & 255); at += 3; }
  for (const x of info) { str(at, 'LIST'); v.setUint32(at + 4, x.length, true); new Uint8Array(buf, at + 8).set(x); at += 8 + x.length; }
  return new Blob([buf], { type: 'audio/wav' });
}
