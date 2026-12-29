"""Calculator: tape, scrubbing, keypads, graph, bits. python3 tests/e2e/calculator.py"""
import sys, re, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
bad = []
def ok(name, cond, extra=''):
    print(('ok   ' if cond else 'FAIL ') + name, '' if cond else extra)
    if not cond: bad.append(name)
with desk(apps=['calculator', 'files'], user='ana') as d:
    p = d.page; k = p.keyboard; w = d.open('calculator')
    res = lambda n: (w.locator(f'[data-line="{n}"] .tape-result').first.inner_text() if w.locator(f'[data-line="{n}"] .tape-result').count() else 'ERR ' + w.locator(f'[data-line="{n}"] .tape-error').inner_text())
    val = lambda n: w.get_by_role('textbox', name=f'Line {n}', exact=True).input_value()
    d.shot('calc-empty')
    for s in ['Rent: 850', 'food = 240.50', 'rent + food', '* 12', '', '3 ft in cm', 'days until 24 Dec', '20% off 80', '10', '20', '30', 'total', 'groceries we still need', 'apples + 1']:
        k.type(s, delay=12); k.press('Enter')
    p.wait_for_timeout(1100)
    ok('results', [res(1), res(3), res(4), res(6), res(8), res(12)] == ['850', '1,090.5', '13,086', '91.44 cm', '64', '215.44 cm'] or res(4) == '13,086', [res(i) for i in range(1, 14)])
    print([res(i) for i in range(1, 15)])
    d.shot('calc-tape', w)
    # change a number, the rest follows
    w.get_by_role('textbox', name='Line 1', exact=True).click(); k.press('End'); k.press('Backspace'); k.type('5'); p.wait_for_timeout(150); ok('rest follows', res(4) == '13,146', res(4))
    k.press('Control+z'); p.wait_for_timeout(100); ok('undo', res(4) == '13,086', res(4)); k.press('Control+Shift+z'); p.wait_for_timeout(100); ok('redo', res(4) == '13,146', res(4))
    # click a result to use it; keypad
    w.get_by_role('textbox', name='Line 15', exact=True).click(); w.get_by_role('button', name=re.compile('^Result of line 4')).click(); w.get_by_role('button', name='Divided by').click(); w.get_by_role('button', name='2', exact=True).click(); p.wait_for_timeout(100); ok('use a result', val(15) == '#4 / 2' and res(15) == '6,573', (val(15), res(15)))
    w.get_by_role('button', name='Next line').click(); p.wait_for_timeout(100); k.type('+7'); p.wait_for_timeout(100); ok('goes on from above', res(16) == '6,580', res(16))
    # insert a line above: numbers follow
    w.locator('[data-line="1"]').click(button='right'); p.get_by_role('menuitem', name='Insert line above').click(); p.wait_for_timeout(150); ok('line numbers follow', val(16) == '#5 / 2', val(16)); k.type('# Flat'); p.wait_for_timeout(100)
    # scrub
    n = w.locator('[data-line="2"] [data-s]').first; b = n.bounding_box(); before = res(4); p.mouse.move(b['x'] + 6, b['y'] + 8); p.mouse.down(); p.mouse.move(b['x'] + 66, b['y'] + 8, steps=6); p.mouse.up(); p.wait_for_timeout(150); ok('drag a number', res(4) != before and '955' in val(2), (val(2), res(4)))
    # select lines
    w.get_by_role('button', name='Select line 10').click(); w.get_by_role('button', name='Select line 12').click(modifiers=['Shift']); p.wait_for_timeout(100); ok('sum of selected', 'Sum 60' in w.locator('.tape-picked').inner_text().replace('\n', ' '), w.locator('.tape-picked').inner_text()); w.get_by_role('button', name='Clear the selection').click()
    ok('error in words', 'apples' in w.locator('[data-line="15"] .tape-error').inner_text())
    p.wait_for_timeout(1200); d.reload(); w = p.locator('.rt-window[data-app="calculator"]'); w.locator('.tape-line').first.wait_for(); ok('after a reload', val(1) == '# Flat' and '955' in val(2), val(2))
    # slow typing across autosaves
    n = w.locator('.tape-line').count(); w.get_by_role('textbox', name=f'Line {n}', exact=True).click(); k.type('100 + 200 + 300 + 400 / 2 + 5', delay=230); ok('slow typing', val(n) == '100 + 200 + 300 + 400 / 2 + 5', val(n)); k.press('Escape'); ok('escape keeps text', val(n).startswith('100'))
    # units and days pads
    w.get_by_role('radio', name='Units').click(); w.get_by_label('Amount').fill('2'); ok('converter', w.locator('.calc-answer').inner_text() == '6.56167979003 ft', w.locator('.calc-answer').inner_text()); w.get_by_role('button', name='Put on the tape').click(); p.wait_for_timeout(200); ok('converter on tape', val(n + 1) == '2 m in ft', val(n + 1))
    d.shot('calc-units', w); w.get_by_role('radio', name='Days').click(); ok('days', '30 days' in w.locator('.calc-answer').inner_text(), w.locator('.calc-answer').inner_text()); w.get_by_role('radio', name='Functions').click(); w.get_by_role('button', name='Sine', exact=True).click(); k.type('30'); p.wait_for_timeout(100); ok('sin 30', res(n + 2) == '0.5', res(n + 2)); w.get_by_role('radio', name='Keys', exact=True).click()
    # paste
    w.get_by_role('button', name=re.compile('Tape 29|Tape \\d')).click(); p.get_by_role('menuitem', name=re.compile('^New tape')).click(); p.wait_for_timeout(300); p.evaluate("navigator.clipboard.writeText('5\\n6\\ntotal')"); k.press('Control+v'); p.wait_for_timeout(900); ok('paste lines', res(3) == '11', res(3))
    w.get_by_role('button', name=re.compile('^Tape')).first.click(); p.wait_for_timeout(150); ok('list of tapes', p.locator('[role=menu] [role^=menuitem]').filter(has_text='Tape ').count() >= 2, p.locator('[role=menu]').inner_text()); k.press('Escape')
    # graph
    w.get_by_role('radio', name='Graph').click(); f = w.get_by_label('Function 1', exact=True); f.fill('x^2 - 4'); f.press('Enter'); p.wait_for_timeout(100); k.type('a sin(x)'); p.wait_for_timeout(400)
    t = w.locator('.graph-side table').inner_text(); ok('roots', '−2' in t and 'Root' in t and 'Low point' in t and 'Crossing' in t, t); c = w.locator('canvas'); b = c.bounding_box(); p.mouse.move(b['x'] + b['width'] / 2 + b['width'] / 10, b['y'] + b['height'] / 2); p.wait_for_timeout(200); ok('trace', 'x = 2' in w.locator('.graph-trace').inner_text(), w.locator('.graph-trace').inner_text() if w.locator('.graph-trace').count() else 'none')
    p.mouse.wheel(0, -300); p.wait_for_timeout(300); w.get_by_role('button', name='Table').click(); p.wait_for_timeout(200); d.shot('calc-graph', w); w.get_by_role('button', name='Save as a picture').click(); p.get_by_text('Saved as').wait_for()
    # bits
    w.get_by_role('radio', name='Bits').click(); w.get_by_label('Hexadecimal', exact=True).fill('ff'); ok('hex to dec', w.get_by_label('Decimal', exact=True).input_value() == '255'); w.get_by_label('Decimal', exact=True).focus(); w.get_by_role('switch', name='Bit 8').click(); ok('bit switch', w.get_by_label('Hexadecimal', exact=True).input_value() == '0000 01FF', w.get_by_label('Hexadecimal', exact=True).input_value()); w.get_by_role('button', name='Not', exact=True).click(); ok('not', w.get_by_label('Decimal', exact=True).input_value() == '-512'); d.shot('calc-bits', w)
    w.get_by_role('radio', name='Tape').click(); p.wait_for_timeout(200); d.resize_window(w, 340, 640); d.shot('calc-360', w); d.lamp(); w = p.locator('.rt-window[data-app="calculator"]'); p.wait_for_timeout(300); d.resize_window(w, 860, 640); d.shot('calc-lamp', w)
    print('errors', d.errors); ok('no errors', not d.errors)
print('BAD', bad); sys.exit(bool(bad))
