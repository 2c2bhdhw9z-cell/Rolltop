"""The desk itself: accounts, the lid, windows, drawers, Find, small screens."""
import sys; sys.path.insert(0, 'tools')
from try_rolltop import desk
APPS = [a for a in sys.argv[1:]] or ['files', 'settings']
ok = 0
def check(what, cond, info=''):
    global ok
    print(('ok   ' if cond else 'FAIL ') + what, info if not cond else ''); ok += bool(cond)
with desk(apps=APPS, user=None) as d:
    p = d.page; kb = p.keyboard; m = p.mouse; a, b = APPS[0], APPS[1]
    p.get_by_label('Username').fill('nobody'); p.locator('input[type=password]').fill('wrong-one'); p.get_by_role('button', name='Sign in', exact=True).click()
    check('wrong sign-in is refused', p.get_by_text('Wrong username or password.').is_visible() or p.get_by_text('Wrong username or password.').wait_for() is None)
    p.get_by_role('button', name='Create an account').click(); p.get_by_label('Username').fill('ana'); p.get_by_label('Your name').fill('Ana Ruiz'); p.locator('input[type=password]').fill('secret-desk'); p.get_by_role('button', name='Create account').click()
    p.wait_for_selector('.rt-tour'); d.shot('tour'); [p.get_by_role('button', name='Next').click() for _ in range(3)]; p.get_by_role('button', name='Done').click(); check('tour ends', p.locator('.rt-tour').count() == 0)
    w = d.open(a); w2 = d.open(b); p.wait_for_timeout(500); check('two windows', p.locator('.rt-window').count() == 2); d.shot('two-windows')
    # drag and snap
    bb = w2.locator('.rt-window-tab').bounding_box(); m.move(bb['x'] + 40, bb['y'] + 12); m.down(); m.move(bb['x'] - 60, bb['y'] + 60, steps=8); m.up(); p.wait_for_timeout(100); n = w2.bounding_box(); check('window follows the drag', abs(n['x'] - (bb['x'] - 8 - 100)) < 6, n)
    bb = w2.locator('.rt-window-tab').bounding_box(); m.move(bb['x'] + 40, bb['y'] + 12); m.down(); m.move(3, 400, steps=10); p.wait_for_timeout(80); d.shot('snap-ghost'); m.up(); p.wait_for_timeout(100); n = w2.bounding_box(); check('snaps to the left half', n['x'] < 12 and 600 < n['width'] < 660, n)
    w.click(position={'x': 300, 'y': 200}); kb.press('Control+Alt+ArrowRight'); p.wait_for_timeout(100); n = w.bounding_box(); check('keyboard: right half', n['x'] > 600, n)
    d.resize_window(w, 420, 380) if n['width'] < 0 else None
    # drawers
    p.get_by_role('button', name='Add a drawer').click(); kb.type('Home'); kb.press('Enter'); p.wait_for_timeout(150); check('new drawer is empty', p.locator('.rt-window:visible').count() == 0); check('drawer is named', p.locator('.rt-drawer.is-open').inner_text().startswith('Home'))
    kb.press('Alt+1'); p.wait_for_timeout(150); check('back to the first drawer', p.locator('.rt-window:visible').count() == 2)
    bb = w2.locator('.rt-window-tab').bounding_box(); t = p.locator('.rt-drawer', has_text='Home').bounding_box(); m.move(bb['x'] + 40, bb['y'] + 12); m.down(); m.move(t['x'] + 30, t['y'] + 10, steps=12); m.up(); p.wait_for_timeout(150); check('window dropped into the other drawer', p.locator('.rt-window:visible').count() == 1)
    d.reload(); check('layout is there after a reload', p.locator('.rt-window:visible').count() == 1 and p.locator('.rt-drawer', has_text='Home').count() == 1)
    # tuck and pigeonholes
    p.locator(f'.rt-window[data-app={a}]').get_by_role('button', name='Tuck away').click(); check('tucked away', p.locator('.rt-window:visible').count() == 0); p.locator(f'.rt-hole[data-app={a}]').click(); p.wait_for_timeout(100); check('out of the pigeonhole again', p.locator('.rt-window:visible').count() == 1)
    # find
    kb.press('Control+k'); kb.type('12*(3+4)', delay=20); p.wait_for_timeout(250); check('sum in Find', p.locator('.rt-find').get_by_text('84', exact=True).count() == 1); kb.press('Escape'); kb.type('lamp'); p.wait_for_timeout(300); kb.press('Enter'); p.wait_for_timeout(300); check('Find switches to lamplight', p.evaluate('document.documentElement.dataset.light') == 'lamp'); d.shot('lamplight')
    for name, sel in [('Notices', '.rt-bell'), ('Ana Ruiz: account and desk', '.rt-user')]: p.get_by_role('button', name=name).click(); p.wait_for_timeout(150); check(f'panel {name}', p.locator(sel).count() == 1); d.shot('panel-' + sel[4:])
    kb.press('Escape'); check('Escape closes the panel', p.locator('.rt-panel').count() == 0); p.locator('.rt-hole-all').click(); p.wait_for_timeout(200); d.shot('panel-apps'); kb.press('Escape')
    # the lid
    kb.press('Control+Shift+L'); p.get_by_role('button', name='Roll up the lid').wait_for(); d.shot('locked'); p.reload(); check('still locked after a reload', p.get_by_role('button', name='Roll up the lid').wait_for() is None and p.locator('.rt-window').count() == 0)
    check('the server refuses while locked', d.api('GET', 'files/list').get('error') == 'locked'); t2 = d.context.new_page(); t2.goto(d.host.url); check('locked in a new tab too', t2.get_by_role('button', name='Roll up the lid').wait_for() is None); t2.close()
    p.locator('input[type=password]').fill('nope-nope'); kb.press('Enter'); check('wrong password keeps it down', p.get_by_text('Wrong password').wait_for() is None); p.locator('input[type=password]').fill('secret-desk'); kb.press('Enter'); p.wait_for_selector('.rt-desk'); p.wait_for_timeout(1100); check('right password brings the desk back', p.locator('.rt-window:visible').count() == 1)
    # small screen
    d.size(390, 780); p.wait_for_timeout(400); d.shot('phone'); n = p.locator('.rt-window:visible').bounding_box(); check('window fills a phone', n['width'] == 390, n); d.size(1300, 820)
    # sign out, second person
    p.locator('.rt-hutch-right [aria-label*="account and desk"]').click(); p.get_by_role('button', name='Sign out').click(); p.get_by_role('button', name='Sign in', exact=True).wait_for(); html = p.content(); check('nothing of the last person is left', 'Ana Ruiz' not in html)
    p.get_by_role('button', name='Create an account').click(); p.get_by_label('Username').fill('ben'); p.locator('input[type=password]').fill('other-desk'); p.get_by_role('button', name='Create account').click(); p.wait_for_selector('.rt-desk'); p.wait_for_timeout(900); check('second person has an empty desk', p.locator('.rt-window').count() == 0 and p.locator('.rt-drawer[data-drawer]').count() == 1); check('own look', p.evaluate('document.documentElement.dataset.light') == 'day')
    check('no errors', not d.errors, d.errors)
