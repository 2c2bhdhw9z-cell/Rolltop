// One note at a time, built from plain Web Audio nodes. Everything here works live and in an OfflineAudioContext.
import { rng } from './drums';
import { hertz } from './theory';
import type { Env, SamplerPatch, SynthPatch, Wave } from './types';

export interface Voice { /** Let the key go. */ release(at: number): void; /** Silence it at once, without a click. */ kill(at: number): void; end: number }

const noises = new WeakMap<BaseAudioContext, AudioBuffer>();
export function noiseBuffer(ctx: BaseAudioContext) { let b = noises.get(ctx); if (!b) { const n = ctx.sampleRate * 2; b = ctx.createBuffer(1, n, ctx.sampleRate); const d = b.getChannelData(0); const r = rng(11); for (let i = 0; i < n; i++) d[i] = r() * 2 - 1; noises.set(ctx, b); } return b; }

const LOUD: Record<Wave, number> = { sine: 1, triangle: 1.05, sawtooth: 0.62, square: 0.5 };
/** The level of an envelope `t` seconds after the key went down. */
export const envAt = (e: Env, t: number) => (t <= 0 ? 0 : t < e.a ? t / e.a : e.s + (1 - e.s) * Math.exp(-(t - e.a) / Math.max(0.001, e.d / 4)));
function press(p: AudioParam, e: Env, at: number, peak: number) { p.setValueAtTime(0, at); if (e.a > 0.0005) p.linearRampToValueAtTime(peak, at + e.a); else p.setValueAtTime(peak, at); p.setTargetAtTime(peak * e.s, at + Math.max(e.a, 0.0005), Math.max(0.001, e.d / 4)); }
function letGo(p: AudioParam, e: Env, at: number, down: number, peak: number) {
  const t = down - at; p.cancelScheduledValues(down);
  if (t < e.a) p.linearRampToValueAtTime(peak * envAt(e, t), Math.max(down, at + 0.0005)); // the attack was still under way: go only as far as it had come
  p.setValueAtTime(peak * envAt(e, t), down); p.setTargetAtTime(0, down, Math.max(0.002, e.r / 5));
}

export function playSynth(ctx: BaseAudioContext, out: AudioNode, s: SynthPatch, midi: number, vel: number, at: number, dur: number | null, from?: number): Voice {
  const amp = ctx.createGain(); amp.gain.value = 0; const peak = 0.32 * s.level * (0.25 + 0.75 * vel) * vel ** 0.6;
  const f1 = ctx.createBiquadFilter(); const f2 = s.filter.steep ? ctx.createBiquadFilter() : null;
  const base = Math.min(18000, Math.max(30, s.filter.freq * 2 ** ((s.filter.track * (midi - 60)) / 12)));
  for (const f of [f1, f2]) if (f) { f.type = s.filter.type; f.frequency.value = base; f.Q.value = f === f1 ? s.filter.q : 0.5; }
  if (f2) { f1.connect(f2); f2.connect(amp); } else f1.connect(amp);
  const sources: AudioScheduledSourceNode[] = []; const params: AudioParam[] = [f1.detune]; if (f2) params.push(f2.detune);
  const bend = s.filter.env * 1200 * (0.5 + 0.5 * vel); if (bend) params.forEach((p) => press(p, s.fenv, at, bend));

  const n = Math.max(1, Math.min(7, Math.round(s.unison))); const pitches: AudioParam[] = []; const carriers: AudioParam[] = [];
  const tuned = (midiNote: number) => hertz(midiNote); let fmDepth: GainNode | null = null; const freqB = tuned(midi + s.b.oct * 12 + s.b.semi + s.b.fine / 100);
  if (s.fm > 0) { fmDepth = ctx.createGain(); press(fmDepth.gain, s.fenv, at, freqB * s.fm * 6 * (0.4 + 0.6 * vel)); }
  for (const which of ['a', 'b'] as const) {
    const o = s[which]; if (o.level <= 0.001 && !(which === 'b' && fmDepth)) continue; const note = midi + o.oct * 12 + o.semi + o.fine / 100;
    for (let i = 0; i < n; i++) {
      const at01 = n === 1 ? 0 : (i / (n - 1)) * 2 - 1; const osc = ctx.createOscillator(); osc.type = o.wave; const f = tuned(note);
      if (from !== undefined && s.glide > 0 && from !== midi) { osc.frequency.setValueAtTime(tuned(note - midi + from), at); osc.frequency.exponentialRampToValueAtTime(f, at + s.glide); } else osc.frequency.setValueAtTime(f, at);
      osc.detune.value = at01 * s.spread; pitches.push(osc.detune); if (which === 'a') carriers.push(osc.frequency);
      const g = ctx.createGain(); g.gain.value = (o.level * LOUD[o.wave]) / Math.sqrt(n); osc.connect(g);
      if (n > 1) { const pan = ctx.createStereoPanner(); pan.pan.value = at01 * 0.7 * (which === 'a' ? 1 : -1); g.connect(pan); pan.connect(f1); } else g.connect(f1);
      if (which === 'b' && fmDepth && i === 0) osc.connect(fmDepth);
      osc.start(at); sources.push(osc);
    }
  }
  if (fmDepth) carriers.forEach((c) => fmDepth!.connect(c));
  if (s.noise > 0.001) { const b = ctx.createBufferSource(); b.buffer = noiseBuffer(ctx); b.loop = true; const g = ctx.createGain(); g.gain.value = s.noise * 0.6; b.connect(g); g.connect(f1); b.start(at, (midi % 12) * 0.13); sources.push(b); }
  let end: AudioNode = amp;
  if (s.lfo.depth > 0.001) {
    const l = ctx.createOscillator(); l.type = s.lfo.wave; l.frequency.value = s.lfo.rate; const g = ctx.createGain(); l.connect(g); l.start(at); sources.push(l);
    if (s.lfo.to === 'pitch') { g.gain.value = s.lfo.depth ** 2 * 1200; pitches.forEach((p) => g.connect(p)); }
    else if (s.lfo.to === 'filter') { g.gain.value = s.lfo.depth * 3600; g.connect(f1.detune); if (f2) g.connect(f2.detune); }
    else { const t = ctx.createGain(); t.gain.value = 1 - s.lfo.depth / 2; g.gain.value = s.lfo.depth / 2; g.connect(t.gain); amp.connect(t); end = t; }
  }
  end.connect(out); press(amp.gain, s.amp, at, peak);
  const v: Voice = {
    end: Infinity,
    release(t) { if (v.end !== Infinity) return; const down = Math.max(t, at + 0.001); letGo(amp.gain, s.amp, at, down, peak); if (bend) params.forEach((p) => letGo(p, s.fenv, at, down, bend)); v.end = down + s.amp.r * 1.4 + 0.02; sources.forEach((x) => x.stop(v.end)); },
    kill(t) { const g = ctx.createGain(); g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + 0.012); end.disconnect(); end.connect(g); g.connect(out); v.end = t + 0.02; sources.forEach((x) => { try { x.stop(v.end); } catch {} }); },
  };
  sources[0]?.addEventListener('ended', () => { try { end.disconnect(); } catch {} });
  if (dur !== null) v.release(at + dur);
  return v;
}

export function playBuffer(ctx: BaseAudioContext, out: AudioNode, buffer: AudioBuffer, o: { at: number; gain: number; pan?: number; rate?: number; offset?: number; length?: number; dur?: number | null; attack?: number; release?: number; loop?: [number, number] }): Voice {
  const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = o.rate ?? 1; const g = ctx.createGain(); src.connect(g); let last: AudioNode = g;
  if (o.pan) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; g.connect(p); last = p; } last.connect(out);
  const a = o.attack ?? 0; if (a > 0.0005) { g.gain.setValueAtTime(0, o.at); g.gain.linearRampToValueAtTime(o.gain, o.at + a); } else g.gain.setValueAtTime(o.gain, o.at);
  if (o.loop) { src.loop = true; src.loopStart = o.loop[0]; src.loopEnd = o.loop[1]; src.start(o.at, o.offset ?? 0); } else if (o.length !== undefined) src.start(o.at, o.offset ?? 0, o.length); else src.start(o.at, o.offset ?? 0);
  const natural = o.at + (o.loop ? Infinity : (o.length ?? buffer.duration - (o.offset ?? 0)) / (o.rate ?? 1));
  const v: Voice = {
    end: natural,
    release(t) { if (t >= natural) return; const r = o.release ?? 0.01; const down = Math.max(t, o.at + 0.001); const lv = a > 0 && down - o.at < a ? (o.gain * (down - o.at)) / a : o.gain; g.gain.cancelScheduledValues(down); if (lv < o.gain) g.gain.linearRampToValueAtTime(lv, down); g.gain.setValueAtTime(lv, down); g.gain.setTargetAtTime(0, down, Math.max(0.002, r / 5)); v.end = Math.min(natural, down + r * 1.4 + 0.02); src.stop(v.end); },
    kill(t) { const k = ctx.createGain(); k.gain.setValueAtTime(1, t); k.gain.linearRampToValueAtTime(0, t + 0.01); last.disconnect(); last.connect(k); k.connect(out); v.end = t + 0.015; try { src.stop(v.end); } catch {} },
  };
  src.addEventListener('ended', () => { try { last.disconnect(); } catch {} });
  if (o.dur !== null && o.dur !== undefined) v.release(o.at + o.dur);
  return v;
}

const turned = new WeakMap<AudioBuffer, AudioBuffer>();
function reversed(ctx: BaseAudioContext, b: AudioBuffer) { let r = turned.get(b); if (!r) { r = ctx.createBuffer(b.numberOfChannels, b.length, b.sampleRate); for (let c = 0; c < b.numberOfChannels; c++) r.copyToChannel(b.getChannelData(c).slice().reverse(), c); turned.set(b, r); } return r; }
export const SLICE_BASE = 48;
export function playSampler(ctx: BaseAudioContext, out: AudioNode, s: SamplerPatch, buffer: AudioBuffer, midi: number, vel: number, at: number, dur: number | null): Voice | null {
  const b = s.reverse ? reversed(ctx, buffer) : buffer; let from = Math.min(s.start, s.end - 0.001) * b.duration, to = Math.max(s.end, s.start + 0.001) * b.duration; if (s.reverse) [from, to] = [b.duration - to, b.duration - from];
  let rate = 2 ** (s.tune / 12); const gain = 0.7 * vel;
  if (s.mode === 'slices') { const i = midi - SLICE_BASE; if (i < 0 || i >= s.slices) return null; const w = (to - from) / s.slices; from += i * w; to = from + w; } else rate *= 2 ** ((midi - s.root) / 12);
  const loop = s.loop && s.mode === 'notes';
  return playBuffer(ctx, out, b, { at, gain, rate, offset: from, length: loop ? undefined : to - from, loop: loop ? [from, to] : undefined, dur, attack: Math.max(0.001, s.attack), release: Math.max(0.005, s.release) });
}
