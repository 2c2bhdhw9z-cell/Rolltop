"""python3 tests/e2e/write.py : clicks through Write on an empty account."""
import json, re, sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
bad = []; only = sys.argv[1:]
def ok(what, cond, more=''):
    print(('ok   ' if cond else 'FAIL ') + what, '' if cond else more); bad.append(what) if not cond else None
def part(name): return not only or name in only
def text(w): return w.locator('.wr-scroll .ProseMirror').first.inner_text()
def saved(w): w.locator('.rk-savestate[data-status=saved]').wait_for(timeout=8000)
def caret(w): return w.locator('.wr-scroll .ProseMirror').first
def fresh(d, kind='Blank'):
    w = d.open('write'); w.get_by_role('button', name=re.compile(f'^{kind}:')).click(); caret(w).wait_for(); d.page.wait_for_timeout(300); return w
def body(d, w):
    """What the server has."""
    saved(w); n = [x for x in d.api('GET', 'files/by-ending?endings=.doc')['items']][0]; return n, d.api('GET', f"files/item/{n['id']}/content")
def menu(d, w, button, *path):
    w.get_by_role('button', name=button, exact=True).click()
    for p in path: d.page.locator('.rk-menu').last.get_by_role(re.compile('menuitem.*') if False else 'menuitem', name=re.compile('^' + re.escape(p))).first.click(); d.page.wait_for_timeout(160)

with desk(apps=['write', 'files'], user='ana') as d:
    k = d.page.keyboard
    if part('type'):
        w = d.open('write'); w.get_by_text('Nothing written yet').wait_for(timeout=6000); ok('empty account has an empty state', w.get_by_text('Nothing written yet').is_visible()); d.shot('write-start')
        w.get_by_role('button', name='New document').click(); caret(w).wait_for(); d.page.wait_for_timeout(300)
        k.type('Letter to the harbour', delay=15); k.press('Enter'); slow = 'slowly typed words stay'
        for c in slow: k.type(c); d.page.wait_for_timeout(300)
        ok('slow typing keeps every letter and the focus', slow in text(w), text(w)); saved(w)
        ok('names itself after the first line', w.locator('.wr-name').input_value() == 'Letter to the harbour', w.locator('.wr-name').input_value())
        k.type(' and more'); d.page.wait_for_timeout(150); d.reload(); w = d.page.locator('.rt-window[data-app=write]').last; caret(w).wait_for(); d.page.wait_for_timeout(500)
        ok('reload in the middle keeps the last words', 'stay and more' in text(w), text(w))
    if part('rules'):
        w = fresh(d); k.type('# Plan\n', delay=8); k.type('- one\ntwo\n\n', delay=8); k.type('1. first\nsecond\n\n', delay=8); k.type('[] buy ink\nsend\n\n', delay=8); k.type('He said "yes" -- twice... and **bold** _it_ `x`\n> quoted\n\n', delay=8); d.page.wait_for_timeout(200)
        h = caret(w).inner_html(); ok('heading, lists, checklist while typing', all(t in h for t in ['<h1>Plan', '<ul>', '<ol>', 'wr-task', '<blockquote>']), h[:900]); ok('quotes, dash, dots, bold', '“yes” – twice…' in h and '<strong>bold' in h and '<em>it' in h and '<code>x' in h, h)
        w.get_by_role('checkbox').first.click(); ok('tick', w.get_by_role('checkbox').first.get_attribute('aria-checked') == 'true'); k.press('Control+z'); ok('undo the tick only', w.get_by_role('checkbox').first.get_attribute('aria-checked') == 'false' and 'send' in text(w)); d.shot('write-rules')
    if part('pages'):
        w = fresh(d); k.type('Long one\n'); caret(w).evaluate("(e) => { const v = Array.from({length: 40}, (_, i) => `<p>Paragraph ${i + 1}. ${'The tide comes in over the flats and the boats lift one after another. '.repeat(1 + i % 5)}</p>` + (i % 9 === 8 ? `<h2>Part ${i}</h2>` : '')).join(''); const t = new DataTransfer(); t.setData('text/html', v + '<table>' + '<tr><td>a</td><td>b</td></tr>'.repeat(45) + '</table><p>End</p>'); e.dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true})) }"); d.page.wait_for_timeout(700)
        n = w.locator('.wr-strip.is-head').count(); ok('several pages', n >= 4, str(n)); ok('status shows them', f'of {n}' in w.locator('.wr-status').inner_text(), w.locator('.wr-status').inner_text())
        over = caret(w).evaluate("""(root) => { const f = root.closest('.wr-flow'); const strips = [...f.querySelectorAll('.wr-strip')].map((s) => s.getBoundingClientRect()); let bad = 0; const w = document.createTreeWalker(root, 4); while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); for (const a of r.getClientRects()) for (const s of strips) if (a.width > 1 && a.top + a.height * .3 < s.bottom - 1 && a.bottom - a.height * .3 > s.top + 1) { bad++; f.__o = (f.__o || '') + ' | ' + w.currentNode.data.slice(0, 20) + ' ' + Math.round(a.top - s.top) + '/' + Math.round(s.height) + ' in ' + w.currentNode.parentElement.closest('table,p,h2').tagName; } } return f.__o || 0; }"""); ok('no line lies under a margin', over == 0, str(over))
        head = caret(w).evaluate("(r) => { const f = r.closest('.wr-flow'); const feet = [...f.querySelectorAll('.wr-strip.is-foot')].map((s) => s.getBoundingClientRect().top); return [...r.querySelectorAll('h2')].filter((h) => { const b = h.getBoundingClientRect().bottom; const n = h.nextElementSibling?.getBoundingClientRect(); return n && feet.some((t) => t > b && t - b < 18); }).length }"); ok('no heading alone at the foot of a page', head == 0)
        w.locator('.wr-scroll').evaluate('(s) => { s.scrollTop = 560 }'); d.page.wait_for_timeout(200); d.shot('write-pages'); saved(w)
    if part('table'):
        w = fresh(d); k.type('Prices\n'); w.get_by_role('button', name='Insert a table').click(); d.page.get_by_role('button', name=re.compile('rows, ')).hover(position={'x': 60, 'y': 60}); d.page.mouse.down(); d.page.mouse.up(); d.page.wait_for_timeout(200)
        k.type('Item'); k.press('Tab'); k.type('Price'); ok('Tab goes to the next cell', caret(w).locator('th').nth(1).inner_text().strip() == 'Price', caret(w).inner_html()[:500]); rows = caret(w).locator('tr').count()
        menu(d, w, 'Table', 'Row below'); ok('row below', caret(w).locator('tr').count() == rows + 1); k.press('Control+z'); ok('undo the row', caret(w).locator('tr').count() == rows and 'Price' in text(w)); d.shot('write-table')
    if part('marks'):
        w = fresh(d); k.type('The quick brown fox'); [k.press('Control+Shift+ArrowLeft') for _ in range(2)]; w.get_by_role('button', name='Bold', exact=True).click(); w.get_by_role('button', name='Text colour').click(); d.page.get_by_role('button', name='Red', exact=True).click(); w.get_by_role('button', name='Highlight', exact=True).click(); d.page.get_by_role('button', name='Yellow', exact=True).click(); h = caret(w).inner_html(); ok('bold, colour, highlight', all(x in h for x in ['<strong>', 'data-ink="red"', 'data-marker="yellow"']), h)
        k.press('Control+Shift+K'); d.page.wait_for_timeout(150); k.type('rolltop.org'); k.press('Enter'); d.page.wait_for_timeout(150); ok('link', 'href="https://rolltop.org"' in caret(w).inner_html(), caret(w).inner_html()); k.press('End'); k.type(' jumps'); ok('typing goes on after the link', text(w).strip().endswith('fox jumps'), text(w)); menu(d, w, 'Insert', 'Footnote'); d.page.wait_for_timeout(250); k.type('A small animal'); k.press('Escape'); d.page.wait_for_timeout(200); ok('footnote at the foot of the page, Escape keeps it', 'A small animal' in w.locator('.wr-strip.is-foot').first.inner_text(), w.locator('.wr-strip.is-foot').first.inner_text())
        k.press('Control+Home'); k.press('Control+Shift+ArrowRight'); menu(d, w, 'Insert', 'Comment'); d.page.wait_for_timeout(250); k.type('Which one?'); k.press('Enter'); d.page.wait_for_timeout(200); ok('comment in the margin', w.locator('.wr-margin .wr-card').inner_text().count('Which one?') == 1); saved(w); d.shot('write-marks')
        k.press('Control+End'); caret(w).click(); k.press('Control+a'); k.press('Control+c'); k.press('Control+End'); k.press('Enter'); k.press('Control+v'); d.page.wait_for_timeout(300); h = caret(w).inner_html(); ok('copy and paste keeps the look', h.count('data-ink="red"') >= 2 and h.count('data-comment') <= 2, h); n = text(w); k.press('Control+z'); d.page.wait_for_timeout(100); ok('undo the paste', text(w).count('quick') == 1, text(w)); k.press('Control+Shift+z'); ok('redo it', text(w) == n)
        k.press('Control+f'); k.type('quick'); d.page.wait_for_timeout(200); ok('find counts', w.locator('.wr-count').inner_text() == '1 of 2', w.locator('.wr-count').inner_text()); w.get_by_role('button', name='Replace', exact=True).click(); w.get_by_label('Replace with').fill('slow'); w.get_by_role('button', name='Replace all').click(); ok('replace all', text(w).count('slow') == 2); k.press('Escape'); d.page.wait_for_timeout(100); ok('Escape closes the search only', w.locator('.wr-find').count() == 0 and w.is_visible())
    if part('io'):
        d.put_file('/Documents', 'plan.md', '# Plan\n\nSome **bold** and a [link](https://a.org).\n\n- [x] done\n- [ ] open\n\n1. one\n2. two\n   - deep\n\n| A | B |\n|---|---|\n| 1 | 2 |\n\n> said\n\n```\ncode\n```\nNote[^1].\n\n[^1]: Below.\n')
        w = d.open('write'); w.get_by_role('button', name='Open from the cabinet').click(); d.page.get_by_text('plan.md', exact=True).last.dblclick(); d.page.wait_for_timeout(900); h = caret(w).inner_html(); ok('Markdown comes in', all(x in h for x in ['<h1>', 'wr-task is-done', '<table', '<blockquote>', '<pre>', 'class="fn"', 'href="https://a.org"']), h)
        for kind in ['Word', 'Markdown', 'Web page', 'Plain text']:
            menu(d, w, 'File', 'Export'); w.get_by_role('radio', name=re.compile('^' + kind)).click(); w.get_by_role('button', name='Put in the cabinet').click(); d.page.wait_for_timeout(900)
        L = {n['name']: n for n in d.api('GET', 'files/list?in=/Documents')['items']}; ok('four files', all(f'plan{e}' in L for e in ['.docx', '.html', '.txt']) and any(n.startswith('plan (') or n == 'plan 2.md' or n.startswith('plan 2') for n in L), str(list(L)))
        import zipfile, io; raw = d.context.request.get(f"{d.host.url}api/files/item/{L['plan.docx']['id']}/content").body(); z = zipfile.ZipFile(io.BytesIO(raw)); import xml.dom.minidom as m; [m.parseString(z.read(n)) for n in z.namelist() if n.endswith(('.xml', '.rels'))]; pathlib.Path('/tmp/wr-plan.docx').write_bytes(raw); ok('Word file is well formed', 'word/footnotes.xml' in z.namelist())
        md = [n for n in L if n.endswith('.md') and n != 'plan.md']; print(d.context.request.get(f"{d.host.url}api/files/item/{L[md[0]]['id']}/content").text() if md else 'no md')
        w2 = d.open('write'); w2.get_by_role('button', name='Open from the cabinet').click(); d.page.get_by_text('plan.docx', exact=True).last.dblclick(); d.page.wait_for_timeout(1200); h2 = caret(w2).inner_html(); ok('Word file comes in again', all(x in h2 for x in ['<h1>', 'wr-task is-done', '<table', '<blockquote>', '<pre>', 'class="fn"', 'href="https://a.org"', '<th']), h2)
    if part('print'):
        d.context.add_init_script("window.print = () => { top.__printed = document.documentElement.outerHTML }"); d.reload(); w = d.page.locator('.rt-window[data-app=write]').last; w = fresh(d, 'Report'); k.press('Control+End'); caret(w).evaluate("(e) => { const t = new DataTransfer(); t.setData('text/html', Array.from({length: 30}, (_, i) => `<p>Line ${i + 1} ${'words that fill the page and go on '.repeat(6)}</p>`).join('')); e.dispatchEvent(new ClipboardEvent('paste', {clipboardData: t, bubbles: true, cancelable: true})) }"); d.page.wait_for_timeout(500); n = w.locator('.wr-strip.is-head').count(); k.press('Control+p'); d.page.wait_for_function('window.__printed', timeout=9000); html = d.page.evaluate('window.__printed'); ok('print has the same pages', html.count('<section') == n, f"{html.count('<section')} {n}"); body0 = re.sub(r'<[^>]+>', ' ', html[html.index('<body'):]); ok('every line once', all(body0.count(f'Line {i} ') == 1 for i in range(1, 31)))
        p = d.context.new_page(); p.goto(d.host.url); p.set_content(html); p.wait_for_timeout(500); p.pdf(path='/tmp/wr-print.pdf', prefer_css_page_size=True); p.close()
    if part('two'):
        w = fresh(d); k.type('Shared text here'); saved(w); n, _ = body(d, w); p2 = d.tab(); p2.wait_for_timeout(900); c2 = p2.locator('.rt-window[data-app=write] .wr-scroll .ProseMirror').last; c2.wait_for(); k.press('Home'); k.type('First '); saved(w); d.page.wait_for_timeout(700); ok('another tab follows', 'First Shared text here' in c2.inner_text(), c2.inner_text()); c2.click(); p2.keyboard.press('Control+End'); p2.keyboard.type(' and last'); p2.wait_for_timeout(1700); ok('and back, without losing anything', 'First Shared text here and last' in text(w), text(w)); d.page.bring_to_front(); caret(w).click(); k.press('Control+z'); d.page.wait_for_timeout(100); ok('undo takes back only what was typed here', text(w).strip() == 'Shared text here and last', text(w)); p2.close(); saved(w)
        o = d.other('ben'); r = o.context.request.get(f"{d.host.url}api/files/item/{n['id']}/content"); ok('another person cannot read it', r.status == 404)
    if part('look'):
        w = fresh(d, 'Minutes'); w.get_by_role('button', name='Outline', exact=True).click(); menu(d, w, 'File', 'Page and type'); d.page.wait_for_timeout(500); w.get_by_role('radio', name=re.compile('^Book')).click(); d.page.wait_for_timeout(300); d.lamp(); d.page.wait_for_timeout(900); d.shot('write-lamp'); d.lamp(False)
        d.size(360, 740); d.page.wait_for_timeout(500); d.shot('write-360'); w = d.page.locator('.rt-window[data-app=write]').last; wide = w.evaluate("(e) => [...e.querySelectorAll('.wr-top, .wr-tools, .wr-status, .wr-scroll')].filter((x) => x.scrollWidth > x.clientWidth + 1).map((x) => x.className + x.scrollWidth + '>' + x.clientWidth)"); ok('nothing runs over at 360', not wide, str(wide)); d.size(1300, 820)
    print('errors', d.errors or 'none')
print('FAILED: ' + ', '.join(bad) if bad else 'All fine'); sys.exit(1 if bad else 0)
