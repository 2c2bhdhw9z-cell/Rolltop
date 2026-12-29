// Units: every unit is a factor in base units and a set of dimensions.
import { type Num, int, frac, parseNum, mul, div, pow, fromFloat, ONE, isExact, toNumber } from './num.ts';

export type Dims = Record<string, number>;
export interface UnitDef { id: string; one: string; many: string; short: string; f: Num; dims: Dims; group: string; offset?: Num; /** Written directly before the number. */ front?: boolean; money?: boolean }
export interface Part { u: UnitDef; p: number }
export type Unit = Part[];

const defs: UnitDef[] = []; const byWord = new Map<string, UnitDef>(); const byLower = new Map<string, UnitDef>();
const num = (s: string | number): Num => { const t = String(s); if (t.includes('/')) { const [a, b] = t.split('/'); return div(parseNum(a), parseNum(b)); } return parseNum(t); };
/** names: "short, one, many, other spellings". */
function def(group: string, dims: Dims, f: string | Num, names: string, extra: Partial<UnitDef> = {}) {
  const [short, one, many, ...more] = names.split(',').map((s) => s.trim());
  const u: UnitDef = { id: short, short, one: one || short, many: many || one || short, f: typeof f === 'string' ? num(f) : f, dims, group, ...extra };
  defs.push(u); for (const w of [short, one, many, ...more]) if (w) { if (!byWord.has(w)) byWord.set(w, u); const l = w.toLowerCase(); if (!byLower.has(l)) byLower.set(l, u); }
  return u;
}
const SI: [string, string, string][] = [['T', 'tera', '1e12'], ['G', 'giga', '1e9'], ['M', 'mega', '1e6'], ['k', 'kilo', '1e3'], ['c', 'centi', '1e-2'], ['m', 'milli', '1e-3'], ['µ', 'micro', '1e-6'], ['n', 'nano', '1e-9'], ['p', 'pico', '1e-12'], ['d', 'deci', '1e-1'], ['h', 'hecto', '1e2']];
function si(group: string, dims: Dims, f: string, names: string, prefixes: string) {
  const [short, one, many, ...more] = names.split(',').map((s) => s.trim()); def(group, dims, f, names);
  for (const p of prefixes) { const [a, w, k] = SI.find((x) => x[0] === p)!; const extra = [...more.filter((m) => /^[a-z]{3,}/.test(m)).map((m) => w + m), ...(p === 'µ' ? [`u${short}`, `μ${short}`] : [])]; def(group, dims, mul(num(f), num(k)), [`${a}${short}`, w + one, w + many, ...extra].join(',')); }
}
const L = { L: 1 }, M = { M: 1 }, T = { T: 1 }, A2 = { L: 2 }, V3 = { L: 3 };
// length
si('Length', L, '1', 'm, metre, metres, meter, meters', 'kcmµnd');
def('Length', L, '0.0254', 'in, inch, inches, ″'); def('Length', L, '0.3048', 'ft, foot, feet, ′'); def('Length', L, '0.9144', 'yd, yard, yards'); def('Length', L, '1609.344', 'mi, mile, miles');
def('Length', L, '1852', 'nmi, nautical mile, nautical miles'); def('Length', L, '149597870700', 'au, astronomical unit, astronomical units'); def('Length', L, '9460730472580800', 'ly, light year, light years, lightyear, lightyears'); def('Length', L, '0.0254/72', 'pt, point, points'); def('Length', L, '1e-10', 'Å, ångström, ångströms, angstrom, angstroms'); def('Length', L, '1.8288', 'fathom, fathom, fathoms');
// area
def('Area', A2, '10000', 'ha, hectare, hectares'); def('Area', A2, '4046.8564224', 'acre, acre, acres'); 
for (const [s, o, m, f] of [['m²', 'square metre', 'square metres', '1'], ['km²', 'square kilometre', 'square kilometres', '1e6'], ['cm²', 'square centimetre', 'square centimetres', '1e-4'], ['mm²', 'square millimetre', 'square millimetres', '1e-6'], ['ft²', 'square foot', 'square feet', '0.09290304'], ['in²', 'square inch', 'square inches', '0.00064516'], ['yd²', 'square yard', 'square yards', '0.83612736'], ['mi²', 'square mile', 'square miles', '2589988.110336']]) def('Area', A2, f, [s, o, m, o.replace('metre', 'meter'), m.replace('metre', 'meter'), s.replace('²', '2'), `sq ${s.replace('²', '')}`, `sq${s.replace('²', '')}`].join(','));
// volume
si('Volume', V3, '0.001', 'l, litre, litres, liter, liters', 'mcdh'); byWord.set('L', byWord.get('l')!); byWord.set('mL', byWord.get('ml')!);
for (const [s, o, m, f] of [['m³', 'cubic metre', 'cubic metres', '1'], ['cm³', 'cubic centimetre', 'cubic centimetres', '1e-6'], ['ft³', 'cubic foot', 'cubic feet', '0.028316846592'], ['in³', 'cubic inch', 'cubic inches', '0.000016387064']]) def('Volume', V3, f, [s, o, m, o.replace('metre', 'meter'), m.replace('metre', 'meter'), s.replace('³', '3'), ...(s === 'cm³' ? ['cc'] : [])].join(','));
def('Volume', V3, '0.003785411784', 'gal, gallon, gallons, US gallon, US gallons'); def('Volume', V3, '0.00454609', 'imp gal, imperial gallon, imperial gallons, UK gallon, UK gallons'); def('Volume', V3, '0.000946352946', 'qt, quart, quarts'); def('Volume', V3, '0.000473176473', 'pint, pint, pints, US pint, US pints'); def('Volume', V3, '0.00056826125', 'imp pint, imperial pint, imperial pints, UK pint, UK pints'); def('Volume', V3, '0.0002365882365', 'cup, cup, cups'); def('Volume', V3, '0.0000295735295625', 'fl oz, fluid ounce, fluid ounces, floz'); def('Volume', V3, '0.00001478676478125', 'tbsp, tablespoon, tablespoons'); def('Volume', V3, '0.00000492892159375', 'tsp, teaspoon, teaspoons');
// mass
si('Weight', M, '0.001', 'g, gram, grams, gramme, grammes', 'kmµ'); def('Weight', M, '1000', 't, tonne, tonnes, metric ton, metric tons'); def('Weight', M, '0.45359237', 'lb, pound, pounds, lbs'); def('Weight', M, '0.028349523125', 'oz, ounce, ounces'); def('Weight', M, '6.35029318', 'st, stone, stones'); def('Weight', M, '907.18474', 'ton, US ton, US tons, tons, short ton, short tons'); def('Weight', M, '0.0002', 'ct, carat, carats');
// time
si('Time', T, '1', 's, second, seconds, sec, secs', 'mµn'); def('Time', T, '60', 'min, minute, minutes, mins'); def('Time', T, '3600', 'h, hour, hours, hr, hrs'); def('Time', T, '86400', 'day, day, days'); def('Time', T, '604800', 'week, week, weeks, wk, wks'); def('Time', T, '1209600', 'fortnight, fortnight, fortnights'); def('Time', T, '2629746', 'month, month, months'); def('Time', T, '31556952', 'year, year, years, yr, yrs'); def('Time', T, '315569520', 'decade, decade, decades'); def('Time', T, '3155695200', 'century, century, centuries');
// temperature
const K = { K: 1 }; def('Temperature', K, '1', 'K, kelvin, kelvins'); def('Temperature', K, '1', '°C, degree Celsius, degrees Celsius, celsius, degC, C', { offset: num('273.15') }); def('Temperature', K, '5/9', '°F, degree Fahrenheit, degrees Fahrenheit, fahrenheit, degF, F', { offset: div(num('45967'), num('180')) });
// speed
def('Speed', { L: 1, T: -1 }, '1000/3600', 'km/h, kilometre per hour, kilometres per hour, kph, kmh'); def('Speed', { L: 1, T: -1 }, '0.44704', 'mph, mile per hour, miles per hour'); def('Speed', { L: 1, T: -1 }, '1852/3600', 'kn, knot, knots, kt, kts'); 
// data
const B = { B: 1 }; for (const [s, o, m, f] of [['bit', 'bit', 'bits', '1'], ['kbit', 'kilobit', 'kilobits', '1e3'], ['Mbit', 'megabit', 'megabits', '1e6'], ['Gbit', 'gigabit', 'gigabits', '1e9'], ['B', 'byte', 'bytes', '8'], ['kB', 'kilobyte', 'kilobytes', '8e3'], ['MB', 'megabyte', 'megabytes', '8e6'], ['GB', 'gigabyte', 'gigabytes', '8e9'], ['TB', 'terabyte', 'terabytes', '8e12'], ['PB', 'petabyte', 'petabytes', '8e15'], ['KiB', 'kibibyte', 'kibibytes', '8192'], ['MiB', 'mebibyte', 'mebibytes', '8388608'], ['GiB', 'gibibyte', 'gibibytes', '8589934592'], ['TiB', 'tebibyte', 'tebibytes', '8796093022208']]) def('Data', B, f, `${s},${o},${m}`);
byWord.set('KB', byWord.get('kB')!); def('Data speed', { B: 1, T: -1 }, '1e6', 'Mbps, megabit per second, megabits per second'); def('Data speed', { B: 1, T: -1 }, '1e3', 'kbps, kilobit per second, kilobits per second'); def('Data speed', { B: 1, T: -1 }, '1e9', 'Gbps, gigabit per second, gigabits per second');
// force, energy, power, pressure, electricity
const F = { M: 1, L: 1, T: -2 }, E = { M: 1, L: 2, T: -2 }, P = { M: 1, L: 2, T: -3 }, PA = { M: 1, L: -1, T: -2 };
si('Force', F, '1', 'N, newton, newtons', 'kM'); def('Force', F, '4.4482216152605', 'lbf, pound-force, pounds-force');
si('Energy', E, '1', 'J, joule, joules', 'kMGm'); def('Energy', E, '4.184', 'cal, calorie, calories'); def('Energy', E, '4184', 'kcal, kilocalorie, kilocalories'); si('Energy', E, '3600', 'Wh, watt hour, watt hours', 'kMGT'); def('Energy', E, '1.602176634e-19', 'eV, electronvolt, electronvolts'); def('Energy', E, '1055.05585262', 'BTU, British thermal unit, British thermal units');
si('Power', P, '1', 'W, watt, watts', 'kMGTm'); def('Power', P, '735.49875', 'PS, metric horsepower, metric horsepower'); def('Power', P, '745.69987158227022', 'hp, horsepower, horsepower');
si('Pressure', PA, '1', 'Pa, pascal, pascals', 'kMh'); def('Pressure', PA, '100000', 'bar, bar, bars'); def('Pressure', PA, '100', 'mbar, millibar, millibars'); def('Pressure', PA, '101325', 'atm, atmosphere, atmospheres'); def('Pressure', PA, '6894.757293168361', 'psi, pound per square inch, pounds per square inch'); def('Pressure', PA, '133.322387415', 'mmHg, millimetre of mercury, millimetres of mercury');
si('Electricity', { I: 1 }, '1', 'A, ampere, amperes, amp, amps', 'mkµ'); si('Electricity', { M: 1, L: 2, T: -3, I: -1 }, '1', 'V, volt, volts', 'mk'); si('Electricity', { M: 1, L: 2, T: -3, I: -2 }, '1', 'Ω, ohm, ohms', 'kM'); si('Electricity', { I: 1, T: 1 }, '1', 'coulomb, coulomb, coulombs', ''); def('Electricity', { I: 1, T: 1 }, '3600', 'Ah, ampere hour, ampere hours'); def('Electricity', { I: 1, T: 1 }, '3.6', 'mAh, milliampere hour, milliampere hours');
si('Frequency', { T: -1 }, '1', 'Hz, hertz, hertz', 'kMG'); def('Frequency', { T: -1 }, '1/60', 'rpm, revolution per minute, revolutions per minute'); def('Amount', { N: 1 }, '1', 'mol, mole, moles');
// angle has no dimension: 180° is π
def('Angle', { ang: 1 }, '1', 'rad, radian, radians'); def('Angle', { ang: 1 }, fromFloat(Math.PI / 180), '°, degree, degrees, deg'); def('Angle', { ang: 1 }, fromFloat(Math.PI / 200), 'gon, gon, gons'); def('Angle', { ang: 1 }, fromFloat(2 * Math.PI), 'turn, turn, turns');
// money: no rates are built in, because they would be out of date. A line like "1 EUR = 1.08 USD" sets one.
const money = (code: string, name: string, many: string, sign = '', front = false) => def('Money', { [`$${code}`]: 1 }, '1', [code, name, many, sign, code.toLowerCase()].filter(Boolean).join(','), { money: true, front, short: sign || code, id: code });
money('EUR', 'euro', 'euros', '€', true); money('USD', 'US dollar', 'US dollars', '$', true); money('GBP', 'British pound', 'British pounds', '£', true); money('JPY', 'yen', 'yen', '¥', true); money('CHF', 'Swiss franc', 'Swiss francs'); money('SEK', 'Swedish krona', 'Swedish kronor'); money('NOK', 'Norwegian krone', 'Norwegian kroner'); money('DKK', 'Danish krone', 'Danish kroner'); money('PLN', 'zloty', 'zlotys', 'zł'); money('CZK', 'Czech koruna', 'Czech korunas'); money('CAD', 'Canadian dollar', 'Canadian dollars'); money('AUD', 'Australian dollar', 'Australian dollars'); money('INR', 'rupee', 'rupees', '₹', true); money('CNY', 'yuan', 'yuan'); money('KRW', 'won', 'won', '₩', true); money('TRY', 'lira', 'lira', '₺', true); money('BRL', 'real', 'reais'); money('VND', 'dong', 'dong', '₫'); money('ILS', 'shekel', 'shekels', '₪', true); money('UAH', 'hryvnia', 'hryvnias', '₴', true); money('ZAR', 'rand', 'rand'); money('MXN', 'Mexican peso', 'Mexican pesos'); money('HUF', 'forint', 'forints', 'Ft');
byWord.delete('try'); byLower.delete('try');

export const allUnits = defs;
export const groups = [...new Set(defs.map((d) => d.group))];
/** Case matters first (mW and MW), then not (KM). Multi-word names work too. */
export function findUnit(word: string): UnitDef | null {
  const w = word.replace(/\s+/g, ' ');
  const exact = byWord.get(w); if (exact) return exact;
  const l = w.toLowerCase(); const u = byLower.get(l); if (!u) return null;
  return w.length > 1 || /[^\x00-\x7f]/.test(w) ? u : null;
}
/** The longest names, for the lexer: words with spaces or signs that a plain word would not catch. */
export const phrases = [...byWord.keys(), ...byLower.keys()].filter((w) => /[ /²³]/.test(w)).sort((a, b) => b.length - a.length);

export const dimsOf = (u: Unit): Dims => { const d: Dims = {}; for (const { u: x, p } of u) for (const [k, v] of Object.entries(x.dims)) { d[k] = (d[k] || 0) + v * p; if (Math.abs(d[k]) < 1e-9) delete d[k]; } return d; };
export const sameDims = (a: Dims, b: Dims) => { const k = new Set([...Object.keys(a), ...Object.keys(b)]); for (const x of k) if ((a[x] || 0) !== (b[x] || 0)) return false; return true; };
export const factorOf = (u: Unit): Num => u.reduce<Num>((f, { u: x, p }) => mul(f, p === 1 ? x.f : pow(x.f, Number.isInteger(p) ? int(p) : fromFloat(p))), ONE);
export const affine = (u: Unit | null): UnitDef | null => (u && u.length === 1 && u[0].p === 1 && u[0].u.offset ? u[0].u : null);
export const single = (u: Unit | null, id?: string) => (u && u.length === 1 && u[0].p === 1 && (!id || u[0].u.id === id) ? u[0].u : null);

const sup = (p: number) => (p === 1 ? '' : Number.isInteger(p) ? String(p).replace(/[-0-9]/g, (c) => (c === '-' ? '⁻' : '⁰¹²³⁴⁵⁶⁷⁸⁹'[+c])) : `^${p}`);
export function showUnit(u: Unit, amount?: Num): string {
  const s = single(u); if (s) { if (amount && s.group === 'Time' && /^(day|week|month|year|fortnight|decade|century)$/.test(s.id)) { const n = toNumber(amount); return Math.abs(n) === 1 ? s.one : s.many; } if (amount && ['cup', 'pint', 'acre', 'stone', 'bit', 'turn', 'fathom'].includes(s.id)) return Math.abs(toNumber(amount)) === 1 ? s.one : s.many; return s.short; }
  const up = u.filter((x) => x.p > 0), down = u.filter((x) => x.p < 0);
  const list = (xs: Unit, k: number) => xs.map((x) => (x.u.money ? x.u.short : x.u.id) + sup(x.p * k)).join('·');
  if (!down.length) return list(up, 1); if (!up.length) return list(down, 1);
  return `${list(up, 1)}/${down.length > 1 ? `(${list(down, -1)})` : list(down, -1)}`;
}
/** What a value of this kind can be shown in, most useful first. */
export function unitsLike(u: Unit): UnitDef[] { const d = dimsOf(u); return defs.filter((x) => sameDims(x.dims, d)); }
export { isExact, frac };
