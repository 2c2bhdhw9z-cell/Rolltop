import { useMemo, useState } from 'react';
import { Button, cx, Segmented, TextField, Toggle, ToolbarGroup } from '@rt/kit';
import { os } from '@rt/sdk';
import { run } from './engine/tape.ts';
import { toBig } from './engine/num.ts';

const mask = (n: number) => (1n << BigInt(n)) - 1n; const group = (s: string, k: number) => s.replace(new RegExp(`\\B(?=(.{${k}})+$)`, 'g'), ' ');
export interface BitsState { v: string; size: number; signed: boolean; expr: string }
/** For people who count in bits: one value, seen in every base, each bit a switch. */
export function Bits({ state, set, onTape }: { state: BitsState; set: (s: Partial<BitsState>) => void; onTape: (text: string) => void }) {
  const { size, signed } = state; const v = useMemo(() => { try { return BigInt(state.v) & mask(size); } catch { return 0n; } }, [state.v, size]); const top = 1n << BigInt(size - 1); const dec = signed && v & top ? v - (1n << BigInt(size)) : v;
  const put = (x: bigint, expr = '') => set({ v: (x & mask(size)).toString(), expr }); const [edit, setEdit] = useState<{ k: string; t: string } | null>(null); const [msg, setMsg] = useState('');
  const text: Record<string, string> = { hex: group(v.toString(16).toUpperCase().padStart(size / 4, '0'), 4), dec: dec.toString(), oct: v.toString(8), bin: group(v.toString(2).padStart(size, '0'), 4) };
  const type = (k: string, t: string) => { setEdit({ k, t }); const s = t.replace(/[\s_,]/g, '').replace(/^0[xbo]/i, '').replace('−', '-'); if (!s || s === '-') return; try { const x = k === 'dec' ? BigInt(s) : BigInt(`${{ hex: '0x', oct: '0o', bin: '0b' }[k]}${s}`); put(x); } catch { /* not yet a number */ } };
  const bad = (k: string) => { if (edit?.k !== k || !edit.t.trim()) return null; const s = edit.t.replace(/[\s_,]/g, ''); return (k === 'hex' ? /^(0x)?[0-9a-f]*$/i : k === 'oct' ? /^(0o)?[0-7]*$/i : k === 'bin' ? /^(0b)?[01]*$/i : /^[-−]?\d*$/).test(s) ? null : `This is not a ${{ hex: 'hexadecimal', oct: 'octal', bin: 'binary', dec: 'decimal' }[k]} number`; };
  const work = () => { if (!state.expr.trim()) return; const r = run([state.expr])[0]; try { if (r.error || r.value?.k !== 'num') throw new Error(r.error || 'This has no number'); put(toBig(r.value.v), state.expr); setMsg(''); } catch (e: any) { setMsg(e.message); } };
  const field = (k: string, label: string) => <div className="bits-row"><TextField label={label} value={edit?.k === k ? edit.t : text[k]} error={bad(k)} onChange={(t) => type(k, t)} onFocus={(e) => { setEdit({ k, t: text[k] }); e.target.select(); }} onBlur={() => setEdit(null)} onEnter={() => setEdit({ k, t: text[k] })} spellCheck={false} /><Button size="s" icon="copy" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => { os.copy(text[k].replace(/ /g, '')); os.toast(`${label} copied`); }} /></div>;
  const rows: number[][] = []; for (let i = size - 1; i >= 0; i -= 16) rows.push(Array.from({ length: Math.min(16, size) }, (_, k) => i - k).filter((b) => b >= 0)); const B = BigInt(size); const ones = v.toString(2).replace(/0/g, '').length;
  const float = size === 32 ? new DataView(new Uint32Array([Number(v)]).buffer).getFloat32(0, true) : size === 64 ? new DataView(new BigUint64Array([v]).buffer).getFloat64(0, true) : null; const bytes = Array.from({ length: size / 8 }, (_, i) => Number((v >> BigInt(size - 8 - i * 8)) & 255n)); const chars = bytes.map((b) => (b > 31 && b < 127 ? String.fromCharCode(b) : '·')).join('');
  return (
    <div className="calc-bits"><div className="bits-in">
      <div className="bits-expr"><TextField label="Calculate" value={state.expr} placeholder="0xFF and 0b1010 << 2" onChange={(expr) => { set({ expr }); setMsg(''); }} onEnter={work} error={msg} spellCheck={false} /><Button onClick={work}>Work it out</Button></div>
      <div className="bits-size"><Segmented label="Size" value={size} onChange={(n) => set({ size: n })} options={[8, 16, 32, 64].map((n) => ({ value: n, label: `${n} bits` }))} /><Toggle label="Signed" checked={signed} onChange={(s) => set({ signed: s })} /></div>
      {field('hex', 'Hexadecimal')}{field('dec', 'Decimal')}{field('oct', 'Octal')}{field('bin', 'Binary')}
      <div className="bits-ops" role="group" aria-label="Change the value"><ToolbarGroup><Button size="s" onClick={() => put(~v)}>Not</Button><Button size="s" onClick={() => put(-v)}>Negate</Button><Button size="s" onClick={() => put(v << 1n)}>Shift left</Button><Button size="s" onClick={() => put(signed && v & top ? (v >> 1n) | top : v >> 1n)}>Shift right</Button><Button size="s" onClick={() => put((v << 1n) | (v >> (B - 1n)))}>Rotate left</Button><Button size="s" onClick={() => put((v >> 1n) | ((v & 1n) << (B - 1n)))}>Rotate right</Button><Button size="s" disabled={size === 8} onClick={() => put(bytes.reduceRight((a, b) => (a << 8n) | BigInt(b), 0n))}>Swap bytes</Button><Button size="s" onClick={() => put(0n)}>Clear</Button></ToolbarGroup></div>
    </div>
    <div className="bits-out"><div className="bits-grid" role="group" aria-label="Bits">{rows.map((r) => <div key={r[0]} className="bits-line">{r.map((b) => <button key={b} type="button" role="switch" aria-checked={!!(v >> BigInt(b) & 1n)} aria-label={`Bit ${b}`} className={cx('bit', b % 4 === 0 && 'is-end')} onClick={() => put(v ^ (1n << BigInt(b)))}><b>{String(v >> BigInt(b) & 1n)}</b>{b % 4 === 0 || b === r[0] ? <i>{b}</i> : <i />}</button>)}</div>)}</div>
      <dl className="bits-facts"><dt>Bits that are on</dt><dd>{ones}</dd><dt>Other sign</dt><dd>{(signed ? v : v & top ? v - (1n << B) : v).toString()}</dd><dt>As text</dt><dd><code>{chars}</code></dd>{float !== null ? <><dt>As a floating point number</dt><dd>{String(float)}</dd></> : null}</dl>
      <Button variant="primary" onClick={() => onTape(`0x${v.toString(16).toUpperCase()}`)}>Put on the tape</Button></div></div>
  );
}
