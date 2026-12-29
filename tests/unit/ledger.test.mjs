// node --test tests/unit/ledger.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../../web/apps/ledger/money.ts';
import * as L from '../../web/apps/ledger/model.ts';
const eq = assert.deepEqual;

test('amounts as people type them', () => {
  for (const [t, v] of [['12.50', 1250], ['12,50', 1250], ['12,5', 1250], ['1.234,56', 123456], ['1,234.56', 123456], ['1 234,56', 123456], ["1'234.50", 123450], ['1.234', 123400], ['1,234,567', 123456700], ['0.125', 13], ['.5', 50], ['€ 7', 700], ['−3', -300], ['-3.10', -310], ['19.99', 1999], ['0,1', 10], ['12.50 EUR', 1250]]) assert.equal(M.parseAmount(t), v, t);
  for (const t of ['', 'abc', '1.2.3,4,5', '12..5', '4/0', '3+', '(4', '12 apples']) assert.equal(M.parseAmount(t), null, t);
});
test('small sums are exact', () => {
  assert.equal(M.parseAmount('0.1+0.2'), 30); assert.equal(M.parseAmount('48.60/3'), 1620); assert.equal(M.parseAmount('10/3'), 333); assert.equal(M.parseAmount('20/3'), 667); assert.equal(M.parseAmount('2*4,99+1'), 1098); assert.equal(M.parseAmount('(12+3)*2'), 3000); assert.equal(M.parseAmount('10/3*3'), 1000); assert.equal(M.parseAmount('100-0.01'), 9999); assert.equal(M.parseAmount('0.335*100'), 3350);
});
test('currencies without cents and with three digits', () => { assert.equal(M.parseAmount('1500', 0), 1500); assert.equal(M.parseAmount('1.234', 0), 1234); assert.equal(M.parseAmount('1.234', 3), 1234); assert.equal(M.plainAmount(1234, 3, { decimal: '.', group: ',' }), '1.234'); assert.equal(M.plainAmount(-5, 2, { decimal: '.', group: ',' }), '−0.05'); assert.equal(M.plainAmount(123456789, 2, { decimal: ',', group: '.' }), '1.234.567,89'); });
test('own rates, rounded once', () => {
  const r = { USD: M.parseRate('0.92'), JPY: M.parseRate('0.0061'), KWD: M.parseRate('3') }; eq(r, { USD: 920000, JPY: 6100, KWD: 3000000 });
  assert.equal(M.convert(1000, 'USD', 'EUR', r), 920); assert.equal(M.convert(10000, 'JPY', 'EUR', r), 6100); assert.equal(M.convert(1500, 'KWD', 'EUR', r), 450); assert.equal(M.convert(-1, 'USD', 'EUR', r), -1); assert.equal(M.convert(5, 'GBP', 'EUR', r), null); assert.equal(M.showRate(920000).replace(',', '.'), '0.92');
});
test('sharing out never loses a cent', () => { eq(M.shareOut(1000, 3), [334, 333, 333]); eq(M.shareOut(-1000, 3), [-334, -333, -333]); for (const t of [1, 99, 12345, -7]) for (const n of [2, 3, 7]) assert.equal(M.shareOut(t, n).reduce((a, b) => a + b, 0), t); });

test('monthly on the 31st keeps the 31st', () => {
  const r = { start: '2026-01-31', unit: 'month', every: 1 }; eq([0, 1, 2, 3].map((k) => L.nth(r.start, r.unit, r.every, k)), ['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
  assert.equal(L.nextAfter(r, '2026-02-28'), '2026-03-31'); assert.equal(L.nextAfter(r, '2026-01-30'), '2026-01-31'); assert.equal(L.nextAfter({ start: '2024-02-29', unit: 'year', every: 1 }, '2024-02-29'), '2025-02-28'); assert.equal(L.nextAfter({ start: '2024-02-29', unit: 'year', every: 1 }, '2027-03-01'), '2028-02-29'); assert.equal(L.nextAfter({ start: '2026-01-05', unit: 'week', every: 2 }, '2026-01-19'), '2026-02-02'); assert.equal(L.nextAfter({ start: '2026-03-28', unit: 'day', every: 1 }, '2026-03-29'), '2026-03-30');
});
test('what is due', () => { const r = { start: '2026-01-31', next: '2026-01-31', unit: 'month', every: 1 }; eq(L.dueDays(r, '2026-04-01'), ['2026-01-31', '2026-02-28', '2026-03-31']); eq(L.dueDays({ ...r, until: '2026-03-01' }, '2026-04-01'), ['2026-01-31', '2026-02-28']); eq(L.dueDays({ ...r, paused: true }, '2026-04-01'), []); eq(L.comingDays(r, '2026-03-01', '2026-05-01'), ['2026-03-31', '2026-04-30']); });

const acc = (id, o = {}) => ({ id, createdAt: 0, updatedAt: 0, name: id, kind: 'bank', currency: 'EUR', opening: 0, order: 0, ...o });
let n = 0; const ent = (account, date, amount, o = {}) => ({ id: `e${++n}`, createdAt: n, updatedAt: n, account, date, amount, payee: '', ...o });
test('balances, running balance and totals', () => {
  const a = acc('a', { opening: 10000 }); const u = acc('u', { currency: 'USD' }); const es = [ent('a', '2026-01-03', -500), ent('a', '2026-01-01', 200), ent('u', '2026-01-02', 1000), ent('a', '2026-02-01', -1)];
  const b = L.balances([a, u], es, '2026-01-31'); eq([...b], [['a', 9700], ['u', 1000]]); const r = L.running(a, es); assert.equal(r.get(es[1].id), 10200); assert.equal(r.get(es[0].id), 9700); assert.equal(r.get(es[3].id), 9699);
  eq(L.total([a, u], b, 'EUR', {}), { sum: 9700, missing: ['USD'] }); eq(L.total([a, u], b, 'EUR', { USD: 500000 }), { sum: 10200, missing: [] });
});
test('budget with money carried over, splits and money back', () => {
  const cat = { id: 'food', name: 'Food', kind: 'out', carry: true }; const accounts = new Map([['a', acc('a')]]); const es = [ent('a', '2026-01-10', -3000, { cat: 'food' }), ent('a', '2026-01-20', 500, { cat: 'food' }), ent('a', '2026-02-01', -5000, { splits: [{ cat: 'food', amount: -4000 }, { cat: 'home', amount: -1000 }] }), ent('a', '2026-02-02', -9999, { pair: 'x', cat: 'food' })];
  const sp = L.spending(es, accounts, 'EUR', {}); const bd = new Map([['2026-01:food', 4000], ['2026-02:food', 4000]]);
  eq(L.budgetLine(cat, '2026-02', bd, sp, '2026-01'), { cat: 'food', budget: 4000, set: true, spent: 4000, carried: 1500, left: 1500 }); assert.equal(L.budgetLine({ ...cat, carry: false }, '2026-02', bd, sp, '2026-01').left, 0); assert.equal(sp.get('2026-02:home'), 1000);
});
test('goals say what is needed each month', () => { const g = { name: 'Bike', target: 100000, currency: 'EUR', by: '2026-12-31', order: 0, tone: 'sky' }; const s = L.goalState(g, 40000, '2026-06-30'); assert.equal(s.months, 6); assert.equal(s.perMonth, 10000); assert.equal(L.goalState(g, 100000, '2026-06-30').perMonth, null); assert.equal(L.goalState(g, 0, '2027-01-01').late, true); });
test('reports add up and leave transfers out', () => {
  const accounts = new Map([['a', acc('a', { opening: 100 })]]); const c = { accounts, main: 'EUR', rates: {} }; const r = { from: '2026-01-01', to: '2026-02-28' }; const es = [ent('a', '2026-01-10', -300, { cat: 'food', payee: 'Shop' }), ent('a', '2026-01-11', 1000, { cat: 'pay', payee: 'Work' }), ent('a', '2026-02-10', -200, { cat: 'food', payee: 'shop' }), ent('a', '2026-02-11', -5000, { pair: 'z' }), ent('a', '2026-03-01', -7, { cat: 'food' })];
  eq(L.byCategory(es, r, c, 'out', (x) => (x === 'pay' ? 'in' : 'out')), [{ cat: 'food', amount: 500, count: 2 }]); eq(L.byMonth(es, r, c).map((x) => [x.month, x.in, x.out, x.net]), [['2026-01', 1000, 300, 700], ['2026-02', 0, 200, -200]]); eq(L.byPayee(es, r, c).map((x) => [x.name, x.amount, x.count]), [['shop', -500, 2], ['Work', 1000, 1]]);
  const w = L.worth(es, [acc('a', { opening: 100 })], r, 'EUR', {}); assert.equal(w[0].amount, 100); assert.equal(w.at(-1).amount, 100 - 300 + 1000 - 200 - 5000); assert.equal(w.at(-1).day, '2026-02-28');
});
test('csv from different banks', () => {
  const de = 'Buchungstag;Beguenstigter;Verwendungszweck;Betrag;Saldo\r\n03.01.2026;"Bäckerei; Lang";Karte 12;-1.234,50;99,00\r\n04.01.2026;Lohn;;2.000,00;2099,00\r\n'; const p = L.parseCsv(de); assert.equal(p.sep, ';'); assert.equal(p.rows[1][1], 'Bäckerei; Lang'); assert.ok(L.looksLikeHead(p.rows));
  const cols = L.guessColumns(p.rows[0], p.rows.slice(1)); eq(cols, ['date', 'payee', 'note', 'amount', 'skip']); const dec = L.guessDecimal(p.rows.slice(1).map((r) => r[3])); assert.equal(dec, ',');
  const rows = L.readRows(p.rows.slice(1), cols, { order: 'dmy', decimal: dec, flip: false, digits: 2 }); eq(rows.map((r) => [r.date, r.amount, r.payee]), [['2026-01-03', -123450, 'Bäckerei; Lang'], ['2026-01-04', 200000, 'Lohn']]);
  const us = 'Date,Description,Debit,Credit\n01/13/2026,"He said ""hi""",12.00,\n01/14/2026,Refund,,"1,003.50"\n'; const q = L.parseCsv(us); const c2 = L.guessColumns(q.rows[0], q.rows.slice(1)); eq(c2, ['date', 'payee', 'out', 'in']); assert.equal(L.guessOrder(['01/13/2026', '01/14/2026']), 'mdy'); eq(L.readRows(q.rows.slice(1), c2, { order: 'mdy', decimal: '.', flip: false, digits: 2 }).map((r) => [r.date, r.amount, r.payee]), [['2026-01-13', -1200, 'He said "hi"'], ['2026-01-14', 100350, 'Refund']]);
  const none = L.parseCsv('2026-02-01,Coffee,-3.20\n2026-02-02,Tea,-2.10\n'); assert.equal(L.looksLikeHead(none.rows), false); eq(L.guessColumns(null, none.rows), ['date', 'payee', 'amount']);
});
test('odd days and amounts', () => { assert.equal(L.readDay('31.02.2026', 'dmy'), null); assert.equal(L.readDay('3 Mar 2026', 'dmy'), '2026-03-03'); assert.equal(L.readDay('20260304', 'dmy'), '2026-03-04'); assert.equal(L.readDay('Mar 5, 2026', 'mdy'), '2026-03-05'); assert.equal(L.readAmount('(12.00)', 2, '.'), -1200); assert.equal(L.readAmount('12,00-', 2, ','), -1200); assert.equal(L.readAmount('1.234,5 EUR', 2, ','), 123450); assert.equal(L.readAmount('n/a', 2, '.'), null); });
test('rows that are already in the book are found once', () => { const rows = [0, 1].map((line) => ({ line, date: '2026-01-03', payee: 'REWE Markt 12', note: '', amount: -500, category: '', same: false })); eq(L.markSame(rows, [ent('a', '2026-01-03', -500, { payee: 'Rewe' })]).map((r) => r.same), [true, false]); });
test('csv out can be read in again', () => { const t = L.toCsv([['a;b', 'say "x"', 'line\nbreak'], [1, '', 'z']]); eq(L.parseCsv(t, ',').rows, [['a;b', 'say "x"', 'line\nbreak'], ['1', '', 'z']]); });
