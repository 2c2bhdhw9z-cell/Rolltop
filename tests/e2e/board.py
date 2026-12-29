"""Board, end to end with real clicks: python3 tests/e2e/board.py [part ...]   parts: type things show big small"""
import json, random, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
want = set(sys.argv[1:]); bad = []
def part(n): return not want or n in want
def ok(cond, what):
    print(('ok   ' if cond else 'FAIL ') + what)
    if not cond: bad.append(what)

class B:
    """A board window: places are counted from the middle of what one sees."""
    def __init__(s, d, w): s.d, s.w, s.p, s.m = d, w, d.page, d.page.mouse; s.stage = w.locator('.app-board-stage'); s.stage.wait_for(); s.p.wait_for_timeout(300)
    def at(s, x, y): b = s.stage.bounding_box(); return b['x'] + b['width'] / 2 + x, b['y'] + b['height'] / 2 + y
    def click(s, x, y, **k): s.m.click(*s.at(x, y), **k); s.p.wait_for_timeout(60)
    def drag(s, a, b, steps=8, hold=0): s.m.move(*s.at(*a)); s.m.down(); s.m.move(*s.at(*b), steps=steps); s.p.wait_for_timeout(hold); s.m.up(); s.p.wait_for_timeout(80)
    def tool(s, name): s.w.get_by_role('toolbar', name='Tools').get_by_role('button', name=name, exact=True).click()
    def bar(s, name): s.w.get_by_role('toolbar', name='The selection').get_by_role('button', name=name, exact=True).click()
    def key(s, k): s.p.keyboard.press(k); s.p.wait_for_timeout(60)
    def items(s, kind=None):
        """What the server has, after the board has saved."""
        s.p.wait_for_timeout(1100); fs = s.d.api('GET', 'files/by-ending?endings=.board')['items']; n = max(fs, key=lambda f: f['modifiedAt'])
        r = s.d.api('GET', f"files/item/{n['id']}/content"); s.node = n
        return [i for i in r['items'] if kind is None or i['type'] == kind]

def new(d, template=None):
    w = d.open('board'); w.get_by_role('button', name=template or 'New board').first.click(); return B(d, w)

with desk(apps=['board', 'files'], user='ana') as d:
    if part('type'):
        b = new(d); d.shot('board-empty')
        b.tool('Note'); b.click(-200, -60)
        ta = b.w.locator('.app-board-typing'); ta.evaluate('(e) => { e.dataset.mine = "1"; }')
        words = 'Slow words stay put, letter by letter, and wrap well'
        for i, c in enumerate(words):
            d.page.keyboard.type(c); d.page.wait_for_timeout(290)
            if i == 20: ok(ta.evaluate('(e) => document.activeElement === e && e.dataset.mine === "1"'), 'the same text box keeps the focus after autosaves')
        ok(ta.input_value() == words, 'slow typing arrives whole')
        b.key('Escape'); ok(ta.count() == 0 and b.items('note')[0]['text'] == words, 'Escape keeps the words')
        b.tool('Note'); b.click(60, -60); d.page.keyboard.type('Clicked away', delay=30); b.click(300, 200)
        ok([n['text'] for n in b.items('note')] == [words, 'Clicked away'], 'clicking away keeps the words')
        ok(b.node['name'].startswith('Slow words stay put'), 'the board is named after its first words: ' + b.node['name'])
        b.click(60, -60, click_count=2); d.page.keyboard.type(', and reloaded', delay=30); d.page.reload(); d.page.wait_for_selector('.app-board-stage'); d.page.wait_for_timeout(900)
        b = B(d, d.page.locator('.rt-window[data-app="board"]').last)
        ok(b.items('note')[1]['text'] == 'Clicked away, and reloaded', 'a reload in the middle of typing keeps the words')
        # A second tab changes the board while this one is being typed in.
        t2 = d.tab(); w2 = t2.locator('.rt-window[data-app="board"]').last; w2.locator('.app-board-stage').wait_for(); t2.wait_for_timeout(500)
        b.click(-200, -60, click_count=2); d.page.keyboard.type(' A', delay=50)
        s2 = w2.locator('.app-board-stage').bounding_box(); w2.get_by_role('toolbar', name='Tools').get_by_role('button', name='Note', exact=True).click(); t2.mouse.click(s2['x'] + s2['width'] / 2 + 60, s2['y'] + s2['height'] / 2 + 180); t2.keyboard.type('From the other tab', delay=30); t2.keyboard.press('Escape'); t2.wait_for_timeout(1200)
        d.page.keyboard.type('BC', delay=200); ok(b.w.locator('.app-board-typing').input_value() == words + ' ABC', 'a change from another tab does not disturb the typing'); b.key('Escape'); t2.close()
        b.key('Control+z'); ok(b.items()[0]['text'] in (words, words + ' ABC'), 'undo after typing is sane'); d.page.locator('.rt-window[data-app="board"]').last.get_by_role('button', name='Close', exact=True).click()
    if part('things'):
        b = new(d)
        b.tool('Shape'); b.w.get_by_role('button', name='Diamond', exact=True).click(); b.click(-330, -150); d.page.keyboard.type('Start here'); b.key('Tab'); d.page.keyboard.type('Then this'); b.key('Escape')
        L = b.items('link'); S = b.items('shape'); ok(len(S) == 2 and len(L) == 1 and L[0]['a']['id'] == S[0]['id'], 'Tab makes a connected shape')
        b.drag((-130, -150), (-60, 60)); s2 = b.items('shape')[1]; ok(s2['y'] > 0, 'dragging moves a shape'); ok(b.items('link')[0]['b']['id'] == s2['id'], 'the connector stays attached')
        b.key('Control+z'); ok(b.items('shape')[1]['x'] == S[1]['x'] and b.items('shape')[1]['y'] == S[1]['y'], 'undo puts it back exactly'); b.key('Control+Shift+z')
        b.tool('Connector'); b.w.get_by_role('radio', name='Elbows').click(); b.tool('Note'); b.click(230, -120); d.page.keyboard.type('Note'); b.key('Escape'); b.tool('Connector'); b.drag((-60, 60), (230, -120)); ok(len(b.items('link')) == 2, 'the connector tool joins two things'); b.key('Escape')
        b.tool('Pen'); b.m.move(*b.at(-420, 170)); b.m.down()
        for i in range(40): b.m.move(*b.at(-420 + i * 5, 170 + 28 * ((i % 10) / 5 - 1) * (1 if (i // 10) % 2 else -1)))
        b.m.up(); ok(len(b.items('ink')) == 1, 'the pen draws')
        import math
        b.m.move(*b.at(-60, 200)); b.m.down()
        for i in range(41): b.m.move(*b.at(-110 + 50 * math.cos(i / 40 * 6.28), 200 + 36 * math.sin(i / 40 * 6.28)))
        d.page.wait_for_timeout(800); b.m.up(); ok(any(s['kind'] == 'ellipse' for s in b.items('shape')), 'holding still turns a round stroke into an ellipse')
        b.tool('Highlighter'); b.drag((-410, 175), (-240, 180), 12); ok(len(b.items('ink')) == 2, 'the highlighter draws')
        b.tool('Eraser'); b.w.get_by_role('radio', name='Only where I rub').click(); b.drag((-320, 140), (-320, 215), 10); n = len(b.items('ink')); ok(n == 4, f'the eraser cuts strokes in two ({n})')
        b.tool('Select'); b.key('Control+z'); ok(len(b.items('ink')) == 2, 'undo brings the strokes back')
        b.tool('Table'); b.click(220, 120)
        for t in ['What', 'Who', 'When', 'Paint', 'Ana', 'Monday']: d.page.keyboard.type(t, delay=20); b.key('Tab')
        b.key('Escape'); T = b.items('table')[0]; ok([c['t'] for c in T['cells'][1]] == ['Paint', 'Ana', 'Monday'], 'typing and Tab fill a table')
        b.bar('Row'); b.bar('Column'); T = b.items('table')[0]; ok(len(T['rows']) == 4 and len(T['cols']) == 4, 'rows and columns can be added')
        d.shot('board-things')
        before = len(b.items()); b.click(420, 250); b.click(230, -120); b.key('Control+c'); b.m.move(*b.at(420, -170)); b.key('Control+v'); after = b.items(); ok(len(after) == before + 1 and [i['text'] for i in after if i['type'] == 'note'].count('Note') == 2, 'copy and paste')
        b.key('Delete'); ok(len(b.items()) == before, 'Delete'); b.key('Control+z'); ok(len(b.items()) == before + 1, 'undo of Delete'); b.key('Delete')
        b.key('Control+a'); b.key('Control+g'); ok(all(i.get('g') for i in b.items()), 'group'); b.key('Control+Shift+g'); b.key('Escape')
        b.click(-330, -150); b.p.keyboard.down('Shift'); b.click(230, -120); b.p.keyboard.up('Shift'); b.bar('Line up'); d.page.get_by_role('menuitem', name='Middles').click(); I = b.items(); a, c = [i for i in I if i.get('text') in ('Start here', 'Note')]; ok(abs(a['y'] + a['h'] / 2 - c['y'] - c['h'] / 2) < 0.1, 'line up middles')
        b.click(420, 250); b.click(230, -120 if False else -150); b.bar('Fill'); d.page.get_by_role('group', name='Fill').get_by_role('button', name='Mint').click(); b.key('Escape'); ok(any(i.get('fill') == 'p-mint' for i in b.items('note')), 'the fill can be changed')
        b.click(230, -150, button='right'); d.page.get_by_role('menuitem', name='Lock in place').click(); b.drag((230, -150), (230, 0)); ok(b.items('note')[0]['y'] < -100, 'a locked thing stays')
        b.key('Escape'); b.key('Control+f'); d.page.keyboard.type('monday', delay=30); b.key('Enter'); ok('1 of 1' in b.w.get_by_role('search').inner_text(), 'search finds words in a table'); b.key('Escape')
        b.key('Escape'); d.page.keyboard.press('1'); d.page.wait_for_timeout(500)
        b.w.get_by_role('button', name='More for this board').click(); d.page.get_by_role('menuitem', name='Export as a picture').click()
        with d.page.expect_download() as x: b.w.get_by_role('button', name='Download').click()
        ok(x.value.suggested_filename.endswith('.png') and pathlib.Path(x.value.path()).stat().st_size > 8000, 'PNG export')
        b.w.get_by_role('button', name='More for this board').click(); d.page.get_by_role('menuitem', name='Export as a picture').click(); b.w.get_by_role('radio', name='SVG drawing').click()
        with d.page.expect_download() as x: b.w.get_by_role('button', name='Download').click()
        svg = pathlib.Path(x.value.path()).read_text(); ok('Start here' in svg and '@font-face' in svg, f'SVG export with words and letters ({len(svg) // 1000} kB)'); pathlib.Path('/tmp/board-export.svg').write_text(svg)
        png = d.context.request.get(d.host.url + 'favicon.svg'); d.page.evaluate("""async () => { const c = document.createElement('canvas'); c.width = 200; c.height = 120; const x = c.getContext('2d'); x.fillStyle = '#17736F'; x.fillRect(0, 0, 200, 120); const b = await new Promise((r) => c.toBlob(r)); const dt = new DataTransfer(); dt.items.add(new File([b], 'teal.png', { type: 'image/png' })); const s = document.querySelector('.app-board-stage'), r = s.getBoundingClientRect(); s.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.x + 500, clientY: r.y + 420 })); }"""); d.page.wait_for_timeout(700)
        ok(len(b.items('image')) == 1, 'a dropped picture lands on the board'); b.w.get_by_role('button', name='All boards').click()
    if part('show'):
        b = new(d, 'Kanban'); d.page.wait_for_timeout(500); b.w.get_by_role('button', name='Frames and details').click(); d.page.wait_for_timeout(600)
        b.w.get_by_role('button', name='To do: later in the show').click(); ok([f['title'] for f in sorted(b.items('frame'), key=lambda f: f['n'])] == ['Doing', 'To do', 'Done'], 'frames change their order')
        d.lamp(); b = B(d, d.page.locator('.rt-window[data-app="board"]').last); d.page.wait_for_timeout(500); b.click(-215, -120); d.shot('board-lamp')
        b.w.get_by_role('button', name='Show', exact=True).click(); d.page.wait_for_timeout(300); s = b.w.get_by_role('toolbar', name='Show').get_by_role('status'); ok('Doing' in s.inner_text() and '1 of 3' in s.inner_text(), 'the show starts'); b.key('ArrowRight'); ok('2 of 3' in s.inner_text(), 'the arrow key goes on'); b.key('Escape'); ok(b.w.get_by_role('toolbar', name='Tools').count() == 1, 'Escape ends the show'); d.lamp(False)
    if part('big'):
        random.seed(4); it = []
        for i in range(1000):
            x, y = (i % 40) * 210, (i // 40) * 200; k = i % 10
            if k < 5: it.append(dict(id=f'i{i}', type='note', x=x, y=y, w=168, h=168, z=i, text=f'Note number {i} with some words on it', fill=random.choice(['p-straw', 'p-sky', 'p-mint'])))
            elif k < 7: it.append(dict(id=f'i{i}', type='shape', kind='ellipse', x=x, y=y, w=160, h=100, z=i, text=f'Shape {i}', fill='p-white', line='ink', sw=2))
            elif k < 9: it.append(dict(id=f'i{i}', type='link', x=0, y=0, w=1, h=1, z=i, a=dict(id=f'i{i - 3}', x=0, y=0), b=dict(id=f'i{(i + 37) // 10 * 10 % 1000}', x=0, y=0), route='elbow' if k == 7 else 'curve', line='ink', sw=2, capA='none', capB='arrow', text=''))
            else: it.append(dict(id=f'i{i}', type='ink', x=x, y=y, w=160, h=100, z=i, pts=[v for j in range(60) for v in (j * 2.7, 50 + 45 * random.random(), 0.5)], line='plum', sw=4))
        d.put_file('/Boards', 'Big.board', json.dumps(dict(app='rolltop-board', v=1, paper='dots', items=it)))
        w = d.open('board'); w.get_by_role('button', name='All boards').click() if w.get_by_role('button', name='All boards').count() else None
        w.locator('.app-board-list button', has_text='Big').first.click(); b = B(d, w); d.page.wait_for_timeout(1200); d.shot('board-big')
        b.p.evaluate("() => { window.__t = []; const f = (t) => { window.__t.push(t); if (window.__t.length < 4000) requestAnimationFrame(f); }; requestAnimationFrame(f); }")
        def rate(what, limit):
            v = b.p.evaluate('() => { const t = window.__t; const g = t.slice(1).map((x, i) => x - t[i]).sort((a, b) => a - b); window.__t = [t[t.length - 1]]; return [g[g.length >> 1], g[Math.floor(g.length * 0.95)], g.length]; }'); ok(v[0] < limit, f'{what}: usual frame {v[0]:.0f} ms, slow ones {v[1]:.0f} ms ({v[2]} frames)')
        b.m.move(*b.at(0, 0)); rate('at rest', 40)
        for i in range(30): b.m.wheel(20, 12); d.page.wait_for_timeout(16)
        rate('moving a board of 1,000, all in view', 40)
        d.page.keyboard.down('Control')
        for i in range(24): b.m.wheel(0, -60); d.page.wait_for_timeout(16)
        d.page.keyboard.up('Control'); rate('zooming', 60)
        for i in range(30): b.m.wheel(40, 25); d.page.wait_for_timeout(16)
        rate('moving, close up', 40)
        b.key('1'); d.page.wait_for_timeout(500); b.key('Control+a'); d.page.wait_for_timeout(200); rate('-', 999); b.m.move(*b.at(-100, 0)); b.m.down()
        for i in range(25): b.m.move(*b.at(-100 + i * 4, i * 2)); d.page.wait_for_timeout(16)
        b.m.up(); rate('dragging all 1,000', 120)
    if part('small'):
        d.size(360, 700); d.page.wait_for_timeout(400); w = d.page.locator('.rt-window[data-app="board"]').last if d.page.locator('.rt-window[data-app="board"]').count() else d.open('board')
        if w.get_by_role('button', name='All boards').count(): w.get_by_role('button', name='All boards').click()
        d.shot('board-small-home'); w.get_by_role('button', name='New board').first.click(); b = B(d, w); b.tool('Note'); b.click(0, -80); d.page.keyboard.type('Works on a phone too', delay=30); b.key('Escape'); d.page.wait_for_timeout(300); d.shot('board-small'); ok(b.items('note')[0]['text'] == 'Works on a phone too', 'a note at 360 wide')
    ok(not d.errors, f'no errors in the browser {d.errors[:4]}')
print('\n' + (f'{len(bad)} failed: ' + '; '.join(bad) if bad else 'All good')); sys.exit(1 if bad else 0)
