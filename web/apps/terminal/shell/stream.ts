// Streams between commands: chunks of text or bytes with back pressure, so `yes | head` ends and `cat photo.png > copy.png` keeps every byte.
export type Chunk = string | Uint8Array;
const enc = new TextEncoder();
export const toBytes = (c: Chunk): Uint8Array => (typeof c === 'string' ? enc.encode(c) : c);
export const toText = (c: Chunk): string => (typeof c === 'string' ? c : new TextDecoder().decode(c));
export function joinBytes(list: Chunk[]): Uint8Array { const parts = list.map(toBytes); if (parts.length === 1) return parts[0]; const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length; } return out; }

/** Ctrl+C, kill or timeout. */
export class Interrupted extends Error { constructor(public code = 130) { super('interrupted'); } }
/** The reader went away: the writer ends without a word, as after `yes | head`. */
export class PipeClosed extends Error { constructor() { super('pipe closed'); } }
export const codeOf = (signal: AbortSignal) => (typeof signal.reason === 'number' ? signal.reason : 130);
export const check = (signal: AbortSignal) => { if (signal.aborted) throw new Interrupted(codeOf(signal)); };
export function racing<T>(p: Promise<T>, signal: AbortSignal): Promise<T> {
  if (signal.aborted) { p.catch(() => {}); return Promise.reject(new Interrupted(codeOf(signal))); }
  return new Promise<T>((ok, bad) => { const stop = () => bad(new Interrupted(codeOf(signal))); signal.addEventListener('abort', stop, { once: true }); p.then((v) => { signal.removeEventListener('abort', stop); ok(v); }, (e) => { signal.removeEventListener('abort', stop); bad(e); }); });
}

export abstract class Sink {
  isTTY = false;
  abstract write(data: Chunk): void | Promise<void>;
  close(): void | Promise<void> {}
}
export abstract class Source {
  isTTY = false;
  private rest = ''; private ended = false; private dec: TextDecoder | null = null;
  /** The next piece, or null at the end. */
  protected abstract pull(): Promise<Chunk | null>;
  close(): void {}
  async chunk(): Promise<Chunk | null> { if (this.rest) { const r = this.rest; this.rest = ''; return r; } if (this.ended) return null; const c = await this.pull(); if (c === null) this.ended = true; return c; }
  private async more(): Promise<boolean> {
    if (this.ended) return false; const c = await this.pull();
    if (c === null) { this.ended = true; if (this.dec) this.rest += this.dec.decode(); this.dec = null; return false; }
    this.rest += typeof c === 'string' ? c : (this.dec ||= new TextDecoder()).decode(c, { stream: true }); return true;
  }
  /** One line without its line break, or null at the end. */
  async line(end = '\n'): Promise<string | null> {
    let from = 0;
    for (;;) { const i = this.rest.indexOf(end, from); if (i >= 0) { const l = this.rest.slice(0, i); this.rest = this.rest.slice(i + end.length); return l; } from = this.rest.length; if (!(await this.more())) { const l = this.rest; this.rest = ''; return l || null; } }
  }
  /** All lines. A reader that stops early leaves the rest for the next command, as `read` in a loop does. */
  async *lines(end = '\n'): AsyncGenerator<string> {
    for (;;) {
      if (this.rest.includes(end)) { const all = this.rest.split(end); const tail = all.pop()!; let i = 0; try { for (; i < all.length; i++) { const l = all[i]; if (i === 0) this.rest = ''; yield l; } } finally { this.rest = [...all.slice(i + 1), tail].join(end); } }
      if (!(await this.more())) { const l = this.rest; this.rest = ''; if (l) yield l; return; }
    }
  }
  async chars(n: number): Promise<string | null> { while (this.rest.length < n && (await this.more())); if (!this.rest) return null; const r = this.rest.slice(0, n); this.rest = this.rest.slice(n); return r; }
  async bytes(): Promise<Uint8Array> { const all: Chunk[] = []; for (let c; (c = await this.chunk()) !== null; ) all.push(c); return all.length ? joinBytes(all) : new Uint8Array(0); }
  async text(): Promise<string> { const all: Chunk[] = []; let plain = true; for (let c; (c = await this.chunk()) !== null; ) { all.push(c); if (typeof c !== 'string') plain = false; } return plain ? all.join('') : new TextDecoder().decode(joinBytes(all)); }
}

const LIMIT = 64 * 1024;
export class Pipe extends Source {
  private q: Chunk[] = []; private size = 0; private done = false; private gone = false; private wakeR: (() => void)[] = []; private wakeW: (() => void)[] = []; private err: any = null;
  sink: Sink;
  constructor(signal?: AbortSignal) {
    super(); const me = this;
    this.sink = new (class extends Sink {
      write(data: Chunk) { if (me.err) throw me.err; if (me.gone) throw new PipeClosed(); if (!data.length) return; me.q.push(data); me.size += data.length; me.wake(me.wakeR); if (me.size > LIMIT) return new Promise<void>((ok) => me.wakeW.push(ok)).then(() => { if (me.err) throw me.err; if (me.gone) throw new PipeClosed(); }); }
      close() { me.done = true; me.wake(me.wakeR); }
    })();
    signal?.addEventListener('abort', () => { this.err = new Interrupted(codeOf(signal)); this.wake(this.wakeR); this.wake(this.wakeW); }, { once: true });
  }
  private wake(list: (() => void)[]) { list.splice(0).forEach((f) => f()); }
  protected async pull() { for (;;) { if (this.err) throw this.err; if (this.q.length) { const all = this.q; this.q = []; this.size = 0; this.wake(this.wakeW); return all.length === 1 ? all[0] : all.every((c) => typeof c === 'string') ? all.join('') : joinBytes(all); } if (this.done || this.gone) return null; await new Promise<void>((ok) => this.wakeR.push(ok)); } }
  close() { this.gone = true; this.q = []; this.wake(this.wakeW); this.wake(this.wakeR); }
}
export class TextSource extends Source { constructor(private data: Chunk | null) { super(); } protected async pull() { const d = this.data; this.data = null; return d && d.length ? d : null; } }
export class LazySource extends Source { private asked = false; constructor(private load: () => Promise<Chunk>) { super(); } protected async pull() { if (this.asked) return null; this.asked = true; const c = await this.load(); return c.length ? c : null; } }
export class Collect extends Sink { parts: Chunk[] = []; size = 0; constructor(private limit = 200e6) { super(); } write(d: Chunk) { this.parts.push(d); this.size += d.length; if (this.size > this.limit) throw new Error('Too much output to keep in memory'); } text() { return this.parts.every((p) => typeof p === 'string') ? this.parts.join('') : new TextDecoder().decode(joinBytes(this.parts)); } bytes() { return this.parts.length ? joinBytes(this.parts) : new Uint8Array(0); } }
export class NullSink extends Sink { write() {} }
