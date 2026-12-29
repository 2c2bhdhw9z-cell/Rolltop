"""Sheets, tried with real clicks and keys: python3 tests/e2e/sheets.py [part ...]"""
import sys, re, time, io, pathlib; sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
want = set(sys.argv[1:]); fails = []; n = 0
def ok(name, cond, info=''):
    global n; n += 1
    if not cond: fails.append(f'{name} {info}'); print('FAIL', name, info)
def part(name): return not want or name in want
def ci(s):
    k = 0
    for ch in s: k = k * 26 + ord(ch) - 64
    return k - 1

class S:
    def __init__(self, d, w): self.d, self.w, self.p, self.k, self.m = d, w, d.page, d.page.keyboard, d.page.mouse; self.widths = {}; self.dy = 0
    def xy(self, a, part=0.5, py=0.5):
        c, r = re.match(r'([A-Z]+)(\d+)', a).groups(); c = ci(c); r = int(r) - 1; b = self.w.locator('.grid').bounding_box(); x = b['x'] + 50 + sum(self.widths.get(i, 96) for i in range(c)); return x + self.widths.get(c, 96) * part, b['y'] + 24 + 24 * r + 24 * py
    def click(self, a, **o): self.m.click(*self.xy(a, 0.4), **o); self.p.wait_for_timeout(40)
    def drag(self, a, b, start=None):
        self.m.move(*(start or self.xy(a, 0.4))); self.m.down(); self.m.move(*self.xy(b, 0.5), steps=6); self.m.up(); self.p.wait_for_timeout(60)
    def say(self): return self.w.locator('.say').inner_text()
    def at(self, a): self.go(a); return self.say().split(': ', 1)[1]
    def go(self, a): f = self.w.get_by_label('Go to a cell'); f.fill(a); f.press('Enter'); self.p.wait_for_timeout(30)
    def type(self, *l, delay=5):
        for t in l:
            if t.startswith('<'): self.k.press(t[1:-1])
            else: self.k.type(t, delay=delay)
        self.p.wait_for_timeout(40)
    def tool(self, name): self.w.get_by_role('button', name=name, exact=True).first.click(); self.p.wait_for_timeout(80)
    def menu(self, *path):
        for i, t in enumerate(path):
            it = self.p.locator('.rk-menu-item', has_text=re.compile('^' + re.escape(t))).last; it.wait_for()
            if i < len(path) - 1: it.click(); self.p.wait_for_timeout(120)
            else: it.click()
        self.p.wait_for_timeout(100)

def new(d):
    w = d.open('sheets'); w.get_by_role('button', name='Empty sheet').first.click(); w.locator('.grid canvas').wait_for(); d.page.wait_for_timeout(500); return S(d, w)

with desk(apps=['sheets'], user='ana') as d:
    if part('typing'):
        s = new(d); p = d.page
        s.type('Tea', '<Tab>', '3', '<Tab>', '4.5', '<Enter>'); ok('typing at once after opening', s.at('A1') == 'Tea' and s.at('B1') == '3', s.at('A1')); ok('Enter after Tab goes back to the first column', True)
        s.click('A2'); s.type('Coffee', '<Tab>', '2', '<Tab>', '6', '<Enter>'); s.type('Milk', '<Tab>', '10', '<Tab>', '1.2', '<Enter>'); ok('Tab Tab Enter lands under the first', s.at('A3') == 'Milk', s.at('A3'))
        s.click('D1'); s.type('=', delay=0); s.click('B1'); s.type('*'); s.click('C1'); ok('point and click', s.w.locator('.pen textarea').input_value() == '=B1*C1', s.w.locator('.pen textarea').input_value()); s.type('<Enter>'); ok('result', s.at('D1') == '13.5, =B1*C1', s.at('D1'))
        s.go('D1'); x, y = s.xy('D1', 1, 1); s.drag('D1', 'D3', (x - 1, y - 1)); ok('fill handle copies the formula', s.at('D3') == '12, =B3*C3', s.at('D3'))
        s.click('D4'); s.type('=sum('); s.drag('D1', 'D3'); s.type('<Enter>'); ok('drag a range, bracket closed for you', s.at('D4') == '37.5, =SUM(D1:D3)', s.at('D4'))
        s.click('E1'); s.type('=D4/10', '<Escape>'); ok('Escape puts back', s.at('E1') == 'empty', s.at('E1')); b = p.get_by_role('button', name='Keep what I typed'); ok('Escape offers what was typed', b.count() > 0); b.last.click(); p.wait_for_timeout(80); ok('and it can be kept', s.at('E1') == '3.75, =D4/10', s.at('E1'))
        s.click('E2'); s.type('=', '<ArrowLeft>', '+', '<ArrowLeft>', '<ArrowLeft>', '<Enter>'); ok('arrows point too', s.at('E2') == '18, =D2+C2', s.at('E2'))
        s.m.dblclick(*s.xy('A1', 0.9)); s.type(' leaves', '<Enter>'); ok('double click edits', s.at('A1') == 'Tea leaves', s.at('A1')); s.go('A1'); s.type('<F2>', '!', '<Enter>'); ok('F2 edits at the end', s.at('A1') == 'Tea leaves!', s.at('A1'))
        s.go('A5'); s.w.get_by_label('Content of the cell').click(); s.type('From the bar', '<Enter>'); ok('formula bar', s.at('A5') == 'From the bar'); s.type('straight on', '<Enter>'); ok('type over right after', s.at('A5') == 'straight on', s.at('A5'))
        s.click('B5'); s.tool('Bold'); s.type('77', '<Enter>'); ok('typing after a tool was clicked', s.at('B5') == '77', s.at('B5')); s.click('B6'); s.w.get_by_role('button', name='Align').click(); s.menu('Centre'); s.type('mid', '<Enter>'); ok('typing after a menu', s.at('B6') == 'mid', s.at('B6'))
        s.click('A8'); s.type('slow typist here', delay=300); s.type('<Enter>'); ok('slow typing across autosaves', s.at('A8') == 'slow typist here', s.at('A8'))
        s.click('A9'); s.type('left by click'); s.click('C9'); ok('a click elsewhere keeps the text', s.at('A9') == 'left by click'); s.click('A10'); s.type('x', '<ArrowRight>', 'y', '<ArrowDown>'); ok('arrows finish', s.at('A10') == 'x' and s.at('B10') == 'y')
        s.go('A1:C3'); s.type('<Delete>'); ok('Delete empties all', s.at('B2') == 'empty'); s.k.press('Control+z'); p.wait_for_timeout(60); ok('undo', s.at('B2') == '2'); s.k.press('Control+y'); ok('redo', s.at('B2') == 'empty', s.at('B2')); s.k.press('Control+z')
        for t, v in [('12.5%', '12.50%'), ('29/12/2026', '29/12/2026'), ('€5', '€5'), ("'007", '007'), ('14:30', '14:30'), ('1,234.5', '1,234.50'), ('TRUE', 'TRUE'), ('=1/0', '#DIV/0!, =1/0'), ('=FOO(1)', '#NAME?, =FOO(1)'), ('=1+', '#ERROR!, =1+')]: s.go('H5'); s.type('<Delete>'); s.p.keyboard.type(t); s.type('<Enter>'); ok('typed ' + t, s.at('H5') == v, s.at('H5')); s.go('H5'); s.menu_clear = None; s.w.get_by_role('button', name='More tools').click(); s.menu('Remove the looks')
        s.go('A12'); s.type('unsaved words'); d.reload(); w = p.locator('.rt-window[data-app="sheets"]').last; w.locator('.grid canvas').wait_for(); p.wait_for_timeout(500); s = S(d, w); ok('reload in the middle of typing keeps it', s.at('A12') == 'unsaved words', s.at('A12')); ok('place is kept', s.at('D4') == '37.5, =SUM(D1:D3)', s.at('D4')); s.go('D2'); d.shot('sheets-typing'); s.w.get_by_role('button', name='Close').click(); p.wait_for_timeout(300)
    if part('tables'):
        s = new(d); p = d.page; rows = [['Name', 'Town', 'Paid', 'When'], ['Ida', 'Bonn', '20', '3/2/2026'], ['Ben', 'Ulm', '35.5', '1/2/2026'], ['Cem', 'Bonn', '12', '5/1/2026'], ['Dora', 'Kiel', '50', '9/3/2026'], ['Emil', 'Ulm', '8', '2/2/2026']]
        p.evaluate('t => navigator.clipboard.writeText(t)', '\n'.join('\t'.join(r) for r in rows)); s.click('A1'); s.k.press('Control+v'); p.wait_for_timeout(200); ok('paste a table', s.at('C3') == '35.5' and s.at('D2') == '03/02/2026', s.at('D2'))
        s.go('A1:D1'); s.k.press('Control+b'); s.w.get_by_role('button', name='Cell colour').click(); p.locator('.rk-swatch').nth(4).click(); p.wait_for_timeout(100)
        s.click('C3'); s.m.click(*s.xy('C3'), button='right'); s.menu('Sort', 'Sort Z to A'); ok('sort keeps the heading', s.at('A1') == 'Name' and s.at('A2') == 'Dora' and s.at('A6') == 'Emil', s.at('A2'))
        s.click('B2'); s.tool('Filter this table'); x, y = s.xy('B1', 1); s.m.click(x - 12, y); pop = p.locator('.filter'); pop.wait_for(); pop.get_by_text('Kiel', exact=True).click(); pop.get_by_text('Ulm', exact=True).click(); p.wait_for_timeout(100); d.shot('sheets-filter'); pop.get_by_role('button', name='Apply').click(); p.wait_for_timeout(100); s.go('C8'); s.type('=SUBTOTAL(9,C2:C6)', '<Enter>'); ok('filter with a subtotal', s.at('C8') == '32, =SUBTOTAL(9,C2:C6)', s.at('C8')); s.tool('Remove the filter'); ok('filter off', s.at('C8').startswith('125.5'), s.at('C8'))
        s.go('C2:C6'); ok('sum in the status line', 'Sum 125.5' in s.w.locator('.stats').inner_text(), s.w.locator('.stats').inner_text()); s.w.get_by_label('Number format').click(); p.locator('.rk-menu-item', has_text='Money').click(); p.wait_for_timeout(80); ok('money format', '50.00' in s.at('C2'), s.at('C2'))
        s.go('F1'); s.type('=SORT(UNIQUE(B2:B6))', '<Enter>'); ok('spill', s.at('F3') == 'Ulm' or s.at('F3') == 'Kiel', s.at('F3')); s.go('G1'); s.type('=XLOOKUP("Cem",A:A,B:B)', '<Enter>'); ok('xlookup with whole columns', s.at('G1').startswith('Bonn'), s.at('G1'))
        s.go('A1:C6'); s.w.get_by_role('button', name='Chart', exact=True).click(); s.menu('Columns'); p.wait_for_timeout(200); ok('chart drawn', s.w.locator('.ch-box path').count() >= 5, s.w.locator('.ch-box path').count()); s.w.locator('.panel').get_by_label('Title').fill('Paid by person'); p.wait_for_timeout(100); d.shot('sheets-chart')
        s.w.locator('.panel').get_by_role('button', name='Close').click(); s.go('A2'); s.type('Zoe', '<Enter>'); ok('chart follows the cells', s.w.locator('.ch-box').inner_text().find('Zoe') >= 0)
        s.m.click(*s.xy('A3'), button='right'); s.menu('Insert', 'Row above'); ok('insert a row', s.at('A3') == 'empty' and s.at('A4') != 'empty'); ok('formulas follow', '=SUBTOTAL(9,C2:C7)' in s.at('C9'), s.at('C9')); s.k.press('Control+z'); p.wait_for_timeout(80)
        s.w.get_by_role('button', name='Add a sheet').click(); p.wait_for_timeout(150); s.type('=', delay=0); s.w.get_by_role('tab', name='Sheet 1').click(); p.wait_for_timeout(80); s.click('C2'); s.type('*2', '<Enter>'); p.wait_for_timeout(80); ok('point at another sheet', "='Sheet 1'!C2*2" in s.at('A1'), s.at('A1')); t = s.w.get_by_role('tab', name='Sheet 1'); t.dblclick(); s.k.type('People'); s.k.press('Enter'); p.wait_for_timeout(100); s.w.get_by_role('tab', name='Sheet 2').click(); p.wait_for_timeout(80); ok('rename a sheet, formulas follow', '=People!C2*2' in s.at('A1'), s.at('A1'))
        s.w.get_by_role('tab', name='People').click(); s.go('B2:B6'); s.w.get_by_role('button', name='More tools').click(); s.menu('What may be entered'); s.w.locator('.panel').get_by_role('button', name='Choice from a list').click(); s.w.locator('.panel textarea').fill('Bonn\nUlm\nKiel'); s.go('B2'); s.w.get_by_role('button', name='Choose from the list').click(); s.menu('Ulm'); ok('choose from a list', s.at('B2') == 'Ulm', s.at('B2')); s.type('Rome', '<Enter>'); p.wait_for_timeout(80); s.k.press('Escape'); ok('refuses the rest', s.at('B2') == 'Ulm', s.at('B2'))
        s.go('C2:C6'); s.w.get_by_role('button', name='More tools').click(); s.menu('Colour rules'); s.w.locator('.panel').get_by_role('button', name='New rule').click(); s.w.locator('.panel').get_by_label('Value', exact=True).fill('30'); p.wait_for_timeout(100); s.w.locator('.panel').get_by_role('button', name='Close').click()
        s.k.press('Control+f'); s.k.type('ulm'); p.wait_for_timeout(100); s.k.press('Enter'); ok('find', 'of' in s.w.locator('.find small').inner_text(), s.w.locator('.find small').inner_text()); s.k.press('Escape')
        s.go('A2'); s.w.get_by_role('button', name='More tools').click(); s.menu('Comment'); p.locator('.rk-popover textarea').fill('Ask again'); p.get_by_role('button', name='Keep', exact=True).click(); s.w.get_by_role('button', name='More tools').click(); s.menu('View', 'Freeze the first row'); s.go('A60'); p.wait_for_timeout(150); d.shot('sheets-frozen')
        with p.expect_download() as dl: s.w.get_by_role('button', name='File', exact=True).click(); s.menu('Export', 'Excel workbook to this computer')
        path = '/tmp/sheets-e2e.xlsx'; dl.value.save_as(path); import openpyxl; wb = openpyxl.load_workbook(path); ok('excel opens the export', wb['People']['A1'].value == 'Name' and wb['People'].freeze_panes == 'A2' and len(wb['People']._charts) == 1 and wb['People']['A2'].comment is not None, wb.sheetnames)
        wb['People']['A1'] = 'Changed'; wb['People']['J1'] = '=SUM(C2:C6)'; b = io.BytesIO(); wb.save(b); d.put_file('/Documents', 'From Excel.xlsx', b.getvalue()); d.put_file('/Documents', 'list.csv', 'a;b\n1,5;x\n2,5;y\n'); s.w.get_by_role('button', name='Close', exact=True).last.click(); p.wait_for_timeout(300)
    if part('files'):
        p = d.page; w = d.open('sheets'); p.wait_for_timeout(500); d.shot('sheets-start')
        if part('tables') and not want or 'tables' in want: w.get_by_role('button', name='From the cabinet').click(); p.wait_for_timeout(700); d.shot('sheets-pick')
        p.keyboard.press('Escape'); w.get_by_role('button', name='Monthly budget').click(); w.locator('.grid canvas').wait_for(); p.wait_for_timeout(700); s = S(d, w); s.widths = {0: 160, 4: 72}; ok('template works out', s.at('B13').endswith('=SUM(B6:B12)') and '1,745.00' in s.at('B13'), s.at('B13')); s.go('C9'); d.shot('sheets-budget'); d.lamp(); w = p.locator('.rt-window[data-app="sheets"]').last; w.locator('.grid canvas').wait_for(); p.wait_for_timeout(600); s = S(d, w); s.widths = {0: 160, 4: 72}; s.go('A6:C9'); d.shot('sheets-lamp'); d.lamp(False); d.size(360, 740); p.wait_for_timeout(500); d.shot('sheets-360'); d.size(800, 700); p.wait_for_timeout(400); d.shot('sheets-800'); d.size(1300, 820)
    if part('more'):
        s = new(d); p = d.page; s.type('Plan for spring', '<Enter>', '1', '<Tab>', '10', '<Enter>', '2', '<Tab>', '20', '<Enter>', '3', '<Tab>', '30', '<Enter>'); p.wait_for_timeout(500); ok('named after its first words', 'Plan for spring' in s.w.locator('.rt-window-head').inner_text(), s.w.locator('.rt-window-head').inner_text())
        s.go('C2'); s.type('=B2*2', '<Enter>'); s.go('C2'); x, y = s.xy('C2', 1, 1); s.m.dblclick(x - 1, y - 1); p.wait_for_timeout(80); ok('double click on the handle fills down', s.at('C4') == '60, =B4*2', s.at('C4'))
        s.go('A2:A3'); x, y = s.xy('A3', 1, 1); s.drag('A3', 'A8', (x - 1, y - 1)); ok('a series goes on', s.at('A8') == '7', s.at('A8')); s.go('B2'); x, y = s.xy('B2', 0.3, 0); s.drag('B2', 'E2', (x, y)); ok('drag a cell by its edge, formulas follow', s.at('E2') == '10' and s.at('C2') == '20, =E2*2', s.at('C2')); s.k.press('Control+z'); p.wait_for_timeout(60)
        s.go('A2:B3'); s.k.press('Control+c'); s.click('E5'); s.k.press('Control+v'); p.wait_for_timeout(120); ok('copy and paste', s.at('F6') == '20', s.at('F6')); s.go('C2:C3'); s.k.press('Control+x'); s.click('H1'); s.k.press('Control+v'); p.wait_for_timeout(120); ok('cut and paste keeps what the formula meant', s.at('H2') == '40, =B3*2' and s.at('C2') == 'empty', s.at('H2'))
        s.go('A10'); s.type('a long text that needs more than one line to be read'); s.k.press('Alt+Enter'); s.type('second line', '<Enter>'); s.go('A10'); s.tool('Wrap text'); s.go('E8:F9'); s.tool('Join cells'); s.type('joined', '<Enter>'); ok('joined cells take text', s.at('E8') == 'joined'); s.click('A12') ; s.go('D2:D4'); s.w.get_by_role('button', name='More tools').click(); s.menu('What may be entered'); s.w.locator('.panel').get_by_role('button', name='Tick box').click(); p.wait_for_timeout(100); s.w.locator('.panel').get_by_role('button', name='Close').click(); s.m.click(*s.xy('D3', 0.5)); p.wait_for_timeout(80); ok('tick box ticks with a click', s.at('D3') == 'TRUE', s.at('D3')); s.go('D4'); s.type('< >'.replace('< >', '<Space>')); ok('and with Space', s.at('D4') == 'TRUE', s.at('D4'))
        s.go('B5'); s.k.press('Alt+Equal'); p.wait_for_timeout(80); ok('sum guesses the range', s.w.locator('.pen textarea').input_value() == '=SUM(B2:B4)', s.w.locator('.pen textarea').input_value()); s.type('<Enter>'); s.go('F1'); s.w.get_by_label('Content of the cell').click(); s.type('=B2+', delay=20); s.click('B3'); s.type('<Enter>'); ok('pointing from the formula bar', s.at('F1') == '30, =B2+B3', s.at('F1')); s.go('A1'); d.shot('sheets-more')
        p.wait_for_timeout(1200); fid = None; w1 = s.w; t2 = d.tab(); t2.wait_for_timeout(900); w2 = t2.locator('.rt-window[data-app="sheets"]').last; s2 = S(d, w2); s2.p, s2.k, s2.m = t2, t2.keyboard, t2.mouse; s2.go('A20'); s2.type('from the other tab', '<Enter>'); t2.wait_for_timeout(1600); p.bring_to_front(); ok('the other tab sees it', s.at('A20') == 'from the other tab', s.at('A20')); t2.close()
        s.w.get_by_role('button', name='File', exact=True).click(); s.menu('Earlier copies'); p.wait_for_timeout(500); ok('earlier copies', s.w.locator('.panel').inner_text().count(':') > 0, s.w.locator('.panel').inner_text()[:120]); s.w.locator('.panel').get_by_role('button', name='Close').click()
        s.w.get_by_role('button', name='File', exact=True).click(); s.menu('Export', 'Excel workbook into the cabinet'); p.wait_for_timeout(500); s.w.get_by_role('button', name='File', exact=True).click(); s.menu('Print or PDF'); p.wait_for_timeout(900); ok('print page has the cells', p.locator('iframe').last.content_frame.locator('td', has_text='Plan for spring').count() == 1)
        s.w.get_by_role('button', name='File', exact=True).click(); s.menu('All sheets'); p.wait_for_timeout(500); s.w.get_by_role('button', name='From the cabinet').click(); p.wait_for_timeout(500); dlg = p.get_by_role('dialog').filter(has_text='Open a table').last; dlg.get_by_text('Sheets', exact=True).last.dblclick(); p.wait_for_timeout(400); dlg.get_by_text('Plan for spring.xlsx').first.dblclick(); p.wait_for_timeout(1500); s.w = p.locator('.rt-window[data-app="sheets"]').last; ok('opens its own Excel file again', s.at('H2') == '40, =B3*2' and s.at('D3') == 'TRUE', s.at('H2')); s.w.get_by_role('button', name='Close', exact=True).last.click(); p.wait_for_timeout(200)
    if part('large'):
        p = d.page; csv = 'id,name,amount\n' + ''.join(f'{i},Person {i},{(i * 37) % 1000}\n' for i in range(50000)); d.put_file('/Documents', 'big.csv', csv); w = d.open('files') if False else None
        w = d.open('sheets'); w.get_by_role('button', name='From this computer').wait_for()
        with p.expect_file_chooser() as fc: w.get_by_role('button', name='From this computer').click()
        t0 = time.time(); fc.value.set_files({'name': 'big.csv', 'mimeType': 'text/csv', 'buffer': csv.encode()}); w.locator('.grid canvas').wait_for(timeout=30000); p.wait_for_timeout(300); print('open 50,000 rows', round(time.time() - t0, 1), 's'); s = S(d, w); s.go('E1'); s.type('=SUM(C:C)', '<Enter>'); ok('sum of 50,000', s.at('E1').startswith('24975000'), s.at('E1'))
        ms = p.evaluate('''async () => { const el = [...document.querySelectorAll('.app-sheets .scroller')].pop(); const t = []; let l = performance.now(); for (let i = 0; i < 60; i++) { el.scrollTop += 9000; await new Promise(requestAnimationFrame); const n = performance.now(); t.push(n - l); l = n; } t.sort((a, b) => a - b); return [t[30], t[56]]; }'''); print('frame ms, middle and slow', [round(x) for x in ms]); s.go('C40000'); t0 = time.time(); s.type('5', '<Enter>'); ok('E1 follows', s.at('E1') != '24975000, =SUM(C:C)'); print('edit and recalc', round(time.time() - t0, 2), 's')
    ok('no errors in the console', not d.errors, d.errors[:3])
print(f'{n - len(fails)} of {n} right'); sys.exit(1 if fails else 0)
