import { useState } from 'react';
import { Button, cx, DateField, Icon, NumberField, Select, Segmented, TextField } from '@rt/kit';
import { addDays, dayKey, useSetting } from '@rt/sdk';
import { allUnits, groups, showUnit } from './engine/units.ts';
import { run, type Line, type TapeOptions } from './engine/tape.ts';
import type { TapeHandle } from './Tape.tsx';

type Act = (t: TapeHandle) => void; interface Key { t: string; say?: string; act: Act; cls?: string; icon?: string }
const put = (t: string, s = t, back = 0, say?: string, cls?: string): Key => ({ t, act: (h) => h.insert(s, back), say, cls });
const MAIN: Key[] = [
  { t: 'C', say: 'Empty this line', act: (h) => h.clear(), cls: 'is-soft' }, put('(', '(', 0, 'Open bracket', 'is-soft'), put(')', ')', 0, 'Close bracket', 'is-soft'), { t: '', icon: 'eraser', say: 'Rub out', act: (h) => h.rub(), cls: 'is-soft' },
  put('%', '%', 0, 'Percent', 'is-soft'), put('√', 'sqrt(', 0, 'Square root', 'is-soft'), put('xʸ', '^', 0, 'To the power', 'is-soft'), put('÷', ' / ', 0, 'Divided by', 'is-op'),
  put('7'), put('8'), put('9'), put('×', ' * ', 0, 'Times', 'is-op'), put('4'), put('5'), put('6'), put('−', ' - ', 0, 'Minus', 'is-op'), put('1'), put('2'), put('3'), put('+', ' + ', 0, 'Plus', 'is-op'),
  put('0'), put('.', '.', 0, 'Point'), put('Total', 'total', 0, 'Total of the lines above', 'is-word'), { t: '=', say: 'Next line', act: (h) => h.enter(), cls: 'is-go' },
];
const f = (n: string, say: string, t = n) => put(t, `${n}(`, 0, say);
const FN: Key[] = [f('sin', 'Sine'), f('cos', 'Cosine'), f('tan', 'Tangent'), put('π', 'pi', 0, 'Pi'), f('asin', 'Inverse sine'), f('acos', 'Inverse cosine'), f('atan', 'Inverse tangent'), put('e', 'e', 0, 'Euler’s number'), f('ln', 'Natural logarithm'), f('log', 'Logarithm to base 10'), f('exp', 'e to the power', 'eˣ'), put('n!', '!', 0, 'Factorial'), put('x²', '^2', 0, 'Squared'), put('x³', '^3', 0, 'Cubed'), f('cbrt', 'Cube root', '∛'), put('1/x', '1/(', 0, 'One over'), f('round', 'Round'), f('abs', 'Without its sign'), put('mod', ' mod ', 0, 'Rest of a division'), put('nCr', 'ncr(', 0, 'Ways to choose'), f('gcd', 'Greatest common divisor'), f('lcm', 'Least common multiple'), f('factors', 'Prime factors', 'primes'), put('ans', 'ans', 0, 'The result above')];

function Keys({ keys, tape, decimal }: { keys: Key[]; tape: () => TapeHandle | null; decimal: string }) {
  return <div className="calc-keys">{keys.map((k, i) => <button key={i} type="button" className={cx('calc-key', k.cls)} aria-label={k.say} title={k.say} onMouseDown={(e) => e.preventDefault()} onClick={() => { const h = tape(); if (h) k.t === '.' ? h.insert(decimal) : k.act(h); }}>{k.icon ? <Icon name={k.icon} size={20} /> : k.t === '.' ? decimal : k.t}</button>)}</div>;
}
function Units({ tape, options }: { tape: () => TapeHandle | null; options: TapeOptions }) {
  const [g, setG] = useSetting('calculator.unitGroup', 'Length'); const list = allUnits.filter((u) => u.group === g); const [mine, setMine] = useSetting<Record<string, [string, string]>>('calculator.unitPair', {}); const pair = mine[g] ?? (({ Length: ['m', 'ft'], Weight: ['kg', 'lb'], Volume: ['l', 'cup'], Temperature: ['°C', '°F'], Area: ['m²', 'ft²'], Speed: ['km/h', 'mph'], Time: ['h', 'min'], Data: ['MB', 'MiB'], Energy: ['kWh', 'kcal'], Power: ['kW', 'PS'], Pressure: ['bar', 'psi'] } as any)[g] as [string, string] | undefined) ?? [list[0].id, (list[1] || list[0]).id];
  const [v, setV] = useState('1'); const opt = list.map((u) => ({ value: u.id, label: `${u.many} (${u.short})`.replace(/^(.+) \(\1\)$/, '$1') })); const set = (a: string, b: string) => setMine({ ...mine, [g]: [a, b] });
  const text = `${v.trim() || '0'} ${showUnit([{ u: list.find((u) => u.id === pair[0]) ?? list[0], p: 1 }])} in ${showUnit([{ u: list.find((u) => u.id === pair[1]) ?? list[0], p: 1 }])}`; const r = run([text], options)[0];
  return <div className="calc-form"><Select label="Kind" value={g} onChange={setG} options={groups.filter((x) => x !== 'Money').map((x) => ({ value: x, label: x }))} /><TextField label="Amount" value={v} onChange={setV} inputMode="decimal" onEnter={() => tape()?.addLine(text)} /><Select label="From" value={pair[0]} onChange={(a) => set(a, pair[1])} options={opt} /><Select label="To" value={pair[1]} onChange={(b) => set(pair[0], b)} options={opt} /><p className={cx('calc-answer', r.error && 'is-wrong')} role="status">{r.error ?? r.show}</p><div className="calc-form-end"><Button icon="sync" onClick={() => set(pair[1], pair[0])}>Swap</Button><Button variant="primary" disabled={!!r.error} onClick={() => tape()?.addLine(text)}>Put on the tape</Button></div></div>;
}
function Days({ tape, options }: { tape: () => TapeHandle | null; options: TapeOptions }) {
  const [how, setHow] = useState<'until' | 'between' | 'add'>('until'); const [a, setA] = useState(dayKey()); const [b, setB] = useState(dayKey(addDays(new Date(), 30))); const [n, setN] = useState(6); const [u, setU] = useState('weeks'); const [as, setAs] = useState('days');
  const text = how === 'until' ? (b >= dayKey() ? `${as} until ${b}` : `${as} since ${b}`) : how === 'between' ? `${as} between ${a} and ${b}` : `${a} ${n < 0 ? '-' : '+'} ${Math.abs(n)} ${u}`; const r = run([text], options)[0]; const units = [{ value: 'days', label: 'Days' }, { value: 'working days', label: 'Working days' }, { value: 'weeks', label: 'Weeks' }, { value: 'months', label: 'Months' }, { value: 'years', label: 'Years' }];
  return <div className="calc-form"><Select label="Question" value={how} onChange={setHow as any} options={[{ value: 'until', label: 'How long until or since a day' }, { value: 'between', label: 'How long between two days' }, { value: 'add', label: 'What day is it after …' }]} />{how !== 'until' ? <DateField label={how === 'add' ? 'Starting on' : 'From'} value={a} onChange={(v) => v && setA(v)} /> : null}{how === 'add' ? <><NumberField label="How many" value={n} onChange={setN} min={-9999} max={9999} /><Select label="Of" value={u} onChange={setU} options={units.filter((x) => x.value !== 'working days')} /></> : <><DateField label={how === 'until' ? 'Day' : 'To'} value={b} onChange={(v) => v && setB(v)} /><Select label="Count in" value={as} onChange={setAs} options={units} /></>}<p className={cx('calc-answer', r.error && 'is-wrong')} role="status">{r.error ?? r.show}</p><div className="calc-form-end"><Button variant="primary" onClick={() => tape()?.addLine(text)}>Put on the tape</Button></div></div>;
}
export function Machine({ tape, options, live, setOptions }: { tape: () => TapeHandle | null; options: TapeOptions; live: Line | null; setOptions: (o: Partial<TapeOptions>) => void }) {
  const [pad, setPad] = useSetting<'keys' | 'fn' | 'units' | 'days'>('calculator.pad', 'keys'); const [open, setOpen] = useSetting('calculator.padOpen', true); const text = live?.error ? '' : live?.show ?? '';
  return (
    <section className={cx('calc-machine', !open && 'is-shut')} aria-label="Keys">
      <output className={cx('calc-window', text.length > 16 && 'is-long', text.startsWith('−') && 'is-minus')} aria-label="Result of this line">{text || '0'}</output>
      <div className="calc-pads"><Segmented label="Keys" value={pad} onChange={(p) => { setPad(p); setOpen(true); }} options={[{ value: 'keys', label: 'Keys' }, { value: 'fn', label: 'Functions' }, { value: 'units', label: 'Units' }, { value: 'days', label: 'Days' }]} /><button type="button" className="calc-fold" aria-expanded={open} aria-label={open ? 'Hide the keys' : 'Show the keys'} title={open ? 'Hide the keys' : 'Show the keys'} onClick={() => setOpen(!open)}><Icon name={open ? 'chevron-down' : 'chevron-up'} size={18} /></button></div>
      {open ? <div className="calc-pad">{pad === 'keys' ? <Keys keys={MAIN} tape={tape} decimal={options.decimal} /> : pad === 'fn' ? <><Segmented label="Angles" value={options.rad ? 'rad' : 'deg'} onChange={(v) => setOptions({ rad: v === 'rad' })} options={[{ value: 'deg', label: 'Degrees' }, { value: 'rad', label: 'Radians' }]} /><Keys keys={FN} tape={tape} decimal={options.decimal} /></> : pad === 'units' ? <Units tape={tape} options={options} /> : <Days tape={tape} options={options} />}</div> : null}
    </section>
  );
}
