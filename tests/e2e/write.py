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
        w = d.open('write'); ok('empty account has an empty state', w.get_by_text('Nothing written yet').is_visible()); d.shot('write-start')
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
        over = caret(w).evaluate("""(root) => { const f = root.closest('.wr-flow'); const strips = [...f.querySelectorAll('.wr-strip')].map((s) => s.getBoundingClientRect()); let bad = 0; const w = document.createTreeWalker(root, 4); while (w.nextNode()) { const r = document.createRange(); r.selectNodeContents(w.currentNode); for (const a of r.getClientRects()) for (const s of strips) if (a.width > 1 && a.top + a.height * .3 < s.bottom - 1 && a.bottom - a.height * .3 > s.top + 1) bad++; } return bad; }"""); ok('no line lies under a margin', over == 0, str(over))
        head = caret(w).evaluate("(r) => { const f = r.closest('.wr-flow'); const feet = [...f.querySelectorAll('.wr-strip.is-foot')].map((s) => s.getBoundingClientRect().top); return [...r.querySelectorAll('h2')].filter((h) => { const b = h.getBoundingClientRect().bottom; const n = h.nextElementSibling?.getBoundingClientRect(); return n && feet.some((t) => t > b && t - b < 18); }).length }"); ok('no heading alone at the foot of a page', head == 0)
        w.locator('.wr-scroll').evaluate('(s) => { s.scrollTop = 560 }'); d.page.wait_for_timeout(200); d.shot('write-pages'); saved(w)
    print('errors', d.errors or 'none')
print('FAILED: ' + ', '.join(bad) if bad else 'All fine'); sys.exit(1 if bad else 0)
