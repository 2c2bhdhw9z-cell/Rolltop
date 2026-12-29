// The desk the tracks run through: tone, drive, ducking, level, place, room, echo, and the last polish.
import { rng } from './drums';
import type { Track, Tune } from './types';
import { stepSeconds } from './types';

export const db = (x: number) => (x <= -59.5 ? 0 : 10 ** (x / 20));
export const toDb = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
/** The compressor looks ahead by this much, so everything comes out so many seconds later. */
export const LATENCY = 0.006;

/** An empty room, worked out from noise: early knocks from the walls, then a tail that gets darker. */
export function roomSamples(rate: number, seconds: number, damp: number): [Float32Array, Float32Array] {
  const n = Math.max(1, Math.round(rate * (seconds + 0.04))); const r = rng(29); const make = (side: number) => {
    const out = new Float32Array(n); let y = 0, z = 0; const pre = Math.round(rate * 0.012);
    for (let i = pre; i < n; i++) { const t = (i - pre) / rate; const k = Math.exp(-2 * Math.PI * (900 + 13000 * (1 - damp)) * Math.exp((-2.2 * damp * t) / seconds) / rate); y = y * k + (r() * 2 - 1) * (1 - k); z += (y - z) * 0.02; out[i] = (y - z) * Math.exp((-6.9 * t) / seconds) * Math.min(1, t / 0.02 + 0.15); }
    for (let e = 0; e < 7; e++) { const i = Math.round(rate * (0.007 + e * 0.0063 + r() * 0.004 + side * 0.0013)); if (i < n) out[i] += (r() < 0.5 ? -1 : 1) * 0.35 * 0.78 ** e; }
    return out;
  }; return [make(0), make(1)];
}
const curves = new Map<number, Float32Array<ArrayBuffer>>();
function driveCurve(amount: number) { const k = Math.round(amount * 40) / 40; let c = curves.get(k); if (!c) { c = new Float32Array(1025); const g = 1 + k * k * 14; const norm = Math.tanh(g * 0.5) / 0.5; for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = (1 - k) * x + k * (Math.tanh(x * g) / norm) * (1 + 0); } curves.set(k, c); } return c; }
/** Straight up to -2 dB, then a soft knee that never passes -0.2 dB. */
const ceiling = (() => { const c = new Float32Array(8193); const top = 0.977, knee = 0.8; for (let i = 0; i < 8193; i++) { const x = (i / 4096 - 1) * 3; const a = Math.abs(x); c[i] = Math.sign(x) * (a < knee ? a : knee + (top - knee) * Math.tanh((a - knee) / (top - knee))); } return c; })();

export interface Channel { input: GainNode; drive: WaveShaperNode; low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode; duck: GainNode; fader: GainNode; pan: StereoPannerNode; reverb: GainNode; delay: GainNode; meter: AnalyserNode | null; amount: number }

export class Mixer {
  channels = new Map<string, Channel>(); bus: GainNode; reverbIn: GainNode; delayIn: GainNode; room: ConvolverNode; roomOut: GainNode; echoL: DelayNode; echoR: DelayNode; feed: GainNode; damp: BiquadFilterNode; echoOut: GainNode; comp: DynamicsCompressorNode; level: GainNode; roof: WaveShaperNode; meter: AnalyserNode | null = null;
  private roomKey = ''; private first = true; private roomTimer: any = 0;
  constructor(public ctx: BaseAudioContext, public out: AudioNode, private o: { meters?: boolean } = {}) {
    const c = ctx; this.bus = c.createGain(); this.reverbIn = c.createGain(); this.delayIn = c.createGain(); this.room = c.createConvolver(); this.roomOut = c.createGain(); this.reverbIn.connect(this.room); this.room.connect(this.roomOut); this.roomOut.connect(this.bus);
    this.echoL = c.createDelay(4); this.echoR = c.createDelay(4); this.feed = c.createGain(); this.damp = c.createBiquadFilter(); this.damp.type = 'lowpass'; this.damp.Q.value = -3; this.echoOut = c.createGain(); const side = c.createChannelMerger(2);
    const mono = c.createGain(); mono.channelCount = 1; mono.channelCountMode = 'explicit'; this.delayIn.connect(mono); mono.connect(this.damp); this.damp.connect(this.echoL); this.echoL.connect(this.echoR); this.echoR.connect(this.feed); this.feed.connect(this.damp); this.echoL.connect(side, 0, 0); this.echoR.connect(side, 0, 1); side.connect(this.echoOut); this.echoOut.connect(this.bus);
    this.comp = c.createDynamicsCompressor(); this.comp.attack.value = 0.012; this.comp.release.value = 0.16; this.comp.knee.value = 8; this.level = c.createGain(); const third = c.createGain(); third.gain.value = 1 / 3; this.roof = c.createWaveShaper(); this.roof.curve = ceiling;
    this.bus.connect(this.comp); this.comp.connect(this.level); this.level.connect(third); third.connect(this.roof); this.roof.connect(out);
    if (o.meters) { this.meter = c.createAnalyser(); this.meter.fftSize = 2048; this.roof.connect(this.meter); }
  }
  private channel(id: string): Channel {
    let ch = this.channels.get(id); if (ch) return ch; const c = this.ctx; const g = () => c.createGain(); const eq = (type: BiquadFilterType, f: number) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = 0.7; return b; };
    ch = { input: g(), drive: c.createWaveShaper(), low: eq('lowshelf', 160), mid: eq('peaking', 1100), high: eq('highshelf', 5200), duck: g(), fader: g(), pan: c.createStereoPanner(), reverb: g(), delay: g(), meter: this.o.meters ? c.createAnalyser() : null, amount: 0 };
    ch.input.connect(ch.drive); ch.drive.connect(ch.low); ch.low.connect(ch.mid); ch.mid.connect(ch.high); ch.high.connect(ch.duck); ch.duck.connect(ch.fader); ch.fader.connect(ch.pan); ch.pan.connect(this.bus); ch.pan.connect(ch.reverb); ch.pan.connect(ch.delay); ch.reverb.connect(this.reverbIn); ch.delay.connect(this.delayIn); if (ch.meter) { ch.meter.fftSize = 1024; ch.pan.connect(ch.meter); }
    this.channels.set(id, ch); return ch;
  }
  input(id: string): AudioNode { return this.channel(id).input; }
  /** Brings every knob to what the tune says; smoothly when it is already sounding. */
  apply(tune: Tune, only?: string) {
    const now = this.ctx.currentTime; const set = (p: AudioParam, v: number) => { if (this.first) p.value = v; else p.setTargetAtTime(v, now, 0.012); };
    const solo = tune.tracks.some((t) => t.solo); const seen = new Set<string>();
    for (const t of tune.tracks) {
      const fresh = !this.channels.has(t.id); const ch = this.channel(t.id); seen.add(t.id); const quiet = only ? t.id !== only : t.mute || (solo && !t.solo); const put = fresh ? (p: AudioParam, v: number) => { p.value = v; } : set;
      put(ch.fader.gain, quiet ? 0 : db(t.vol)); put(ch.pan.pan, t.pan); put(ch.reverb.gain, t.reverb ** 1.5); put(ch.delay.gain, t.delay ** 1.5 * 0.9); put(ch.low.gain, t.eq.low); put(ch.mid.gain, t.eq.mid); put(ch.high.gain, t.eq.high); ch.amount = t.duck;
      const curve = t.drive > 0.01 ? driveCurve(t.drive) : null; if (ch.drive.curve !== curve) { ch.drive.curve = curve; ch.drive.oversample = curve ? '2x' : 'none'; }
    }
    for (const [id, ch] of this.channels) if (!seen.has(id)) { ch.pan.disconnect(); ch.input.disconnect(); this.channels.delete(id); }
    const m = tune.master; set(this.level.gain, db(m.vol)); set(this.roomOut.gain, m.reverb.level * 1.6); set(this.echoOut.gain, m.delay.level); set(this.feed.gain, Math.min(0.92, m.delay.feedback)); set(this.damp.frequency, 700 * 2 ** ((1 - m.delay.damp) * 4.4)); const echo = Math.min(3.9, m.delay.steps * stepSeconds(tune.bpm)); set(this.echoL.delayTime, echo); set(this.echoR.delayTime, echo);
    set(this.comp.threshold, m.comp > 0.01 ? -6 - m.comp * 18 : 0); set(this.comp.ratio, m.comp > 0.01 ? 1.5 + m.comp * 3.5 : 1);
    const key = `${m.reverb.size.toFixed(2)}:${m.reverb.damp.toFixed(2)}`; if (key !== this.roomKey) { const go = () => { const [l, r] = roomSamples(this.ctx.sampleRate, m.reverb.size, m.reverb.damp); const b = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate); b.copyToChannel(l as Float32Array<ArrayBuffer>, 0); b.copyToChannel(r as Float32Array<ArrayBuffer>, 1); this.room.buffer = b; }; this.roomKey = key; clearTimeout(this.roomTimer); if (this.first) go(); else this.roomTimer = setTimeout(go, 120); }
    this.first = false;
  }
  /** Step back for the kick. */
  duck(at: number, step: number) { for (const ch of this.channels.values()) if (ch.amount > 0.01) { const g = ch.duck.gain; g.setTargetAtTime(1 - ch.amount * 0.92, at, 0.006); g.setTargetAtTime(1, at + 0.045, Math.min(0.2, step * 1.3)); } }
  unduck(at: number) { for (const ch of this.channels.values()) { ch.duck.gain.cancelScheduledValues(at); ch.duck.gain.setTargetAtTime(1, at, 0.02); } }
  /** The loudest sample of the last moment, 0 to 1. */
  peak(id: string | null): number { const a = id === null ? this.meter : this.channels.get(id)?.meter; if (!a) return 0; const b = scratch.length >= a.fftSize ? scratch.subarray(0, a.fftSize) : new Float32Array(a.fftSize); a.getFloatTimeDomainData(b); let top = 0; for (const x of b) { const y = Math.abs(x); if (y > top) top = y; } return top; }
}
const scratch = new Float32Array(2048);
export const trackLevel = (t: Track) => db(t.vol);
