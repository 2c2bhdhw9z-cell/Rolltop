"""Settings: every setting acts at once and is still there after a reload. python3 tests/e2e/settings.py"""
import base64, io, pathlib, sys, zipfile, traceback
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
bad = []
def check(name, ok, more=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else more); ok or bad.append(name)
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==')
PW = 'secret-desk'

with desk(apps=['settings', 'files', 'write', 'notes', 'carbon', 'monitor'], user='ana') as d:
    p = d.page; root = lambda k: p.evaluate(f"getComputedStyle(document.documentElement).getPropertyValue('{k}').trim()"); data = lambda k: p.evaluate(f"document.documentElement.dataset.{k}")
    d.put_file('/Documents', 'Report.md', '# Hello\n' * 400); d.put_file('/Documents', 'gone.txt', 'x' * 900); p.wait_for_timeout(200)
    w = d.open('settings'); w.locator('.set-head').wait_for(); page = lambda n: (w.locator('.set-front', has_text=n).click(), p.wait_for_timeout(150))
    def step(name, fn):
        try: fn()
        except Exception as e: bad.append(name); print('FAIL', name, str(e).split('\n')[0][:200])
    d.shot('settings-look')

    def look():
        radio = lambda n: w.get_by_role('radio', name=n, exact=True)
        radio('Lamplight').click(); check('lamplight at once', data('light') == 'lamp')
        radio('By the clock').click(); f = w.locator('.set-inline input'); now = p.evaluate('new Date().getHours()*60+new Date().getMinutes()'); t = lambda m: f'{(m//60)%24:02d}:{m%60:02d}'
        f.nth(0).fill(t((now - 60) % 1440)); f.nth(0).press('Tab'); f.nth(1).fill(t((now + 60) % 1440)); f.nth(1).press('Tab'); p.wait_for_timeout(200); check('lamp by the clock, inside the hours', data('light') == 'lamp', str(data('light')))
        f.nth(0).fill(t((now + 30) % 1440)); f.nth(0).press('Tab'); p.wait_for_timeout(200); check('lamp by the clock, outside the hours', data('light') == 'day', str(data('light')))
        radio('Daylight').click(); was = root('--desk'); radio('Manila').click(); check('finish at once', root('--desk') != was)
        radio('Your own').click(); check('own finish at once', root('--desk') == '#C9D3A4', root('--desk'))
        radio('Moss').click(); check('ink at once', root('--accent') == '#1F6B4A', root('--accent'))
        radio('Large').click(); check('text size at once', root('--scale') == '1.15' and p.evaluate("getComputedStyle(document.body).fontSize") == '16.1px', p.evaluate("getComputedStyle(document.body).fontSize"))
        w.get_by_role('switch', name='Stronger lines and text').click(); check('contrast at once', data('contrast') == 'more' and root('--line') == '#8C9894')
        radio('Off').click(); check('motion at once', data('motion') == 'off' and root('--fast') == '0ms'); p.wait_for_timeout(500); d.reload()
        check('look after a reload', [data('light'), root('--desk'), root('--accent'), root('--scale'), data('contrast'), data('motion')] == ['day', '#C9D3A4', '#1F6B4A', '1.15', 'more', 'off'])
        check('same page after a reload', w.locator('.set-head h1').inner_text() == 'Look')
        w.get_by_role('button', name='Put it back').click(); check('put the look back', root('--scale') == '1' and root('--desk') == '#E8B4B4'); p.get_by_role('button', name='Undo').click(); check('undo of that', root('--scale') == '1.15'); w.get_by_role('button', name='Put it back').click()
    step('look', look)

    def holes():
        page('Pigeonholes'); hutch = lambda: [x for x in p.locator('.rt-hole[data-app]').evaluate_all('l => l.map(x => x.dataset.app)')]
        w.get_by_role('button', name='Keep Carbon copies within reach').click(); check('keep an app', 'carbon' in hutch(), str(hutch()))
        w.locator('[data-key=carbon] .set-handle').press('Home'); p.wait_for_timeout(150); check('move with keys', hutch()[0] == 'carbon', str(hutch()))
        h = w.locator('[data-key=carbon] .set-handle').bounding_box(); t = w.locator('[data-key=files]').bounding_box(); m = p.mouse; m.move(h['x'] + 8, h['y'] + 14); m.down(); m.move(h['x'] + 8, h['y'] + 60, steps=4); m.move(h['x'] + 8, t['y'] + t['height'] - 4, steps=6); m.up(); p.wait_for_timeout(200); check('move by dragging', hutch().index('carbon') == hutch().index('files') + 1, str(hutch()))
        w.get_by_role('button', name='Take Files out').click(); check('take out', 'files' not in hutch()); p.wait_for_timeout(500); d.reload(); check('pigeonholes after a reload', 'files' not in hutch() and 'carbon' in hutch(), str(hutch()))
        w.get_by_role('button', name='First set').click()
    step('pigeonholes', holes)

    def drawers():
        page('Drawers'); bar = lambda: p.locator('.rt-drawers [role=tab]').all_inner_texts()
        w.get_by_role('button', name='Add a drawer').click(); p.keyboard.type('Garden', delay=30); p.keyboard.press('Enter'); p.wait_for_timeout(150); check('add and name a drawer', any('Garden' in x for x in bar()), str(bar()))
        w.locator('.set-handle').nth(1).press('ArrowUp'); p.wait_for_timeout(150); check('order of drawers', 'Garden' in bar()[0], str(bar()))
        w.get_by_role('button', name='More for Garden').click(); p.get_by_role('menuitem', name='Remove').click(); check('remove a drawer', len(bar()) == 1); p.locator('.rt-toast', has_text='Garden').get_by_role('button', name='Undo').click(); check('undo that', len(bar()) == 2)
        w.get_by_role('button', name='More for Garden').click(); p.get_by_role('menuitem', name='Remove').click()
    step('drawers', drawers)

    def notices():
        page('Notices'); toasts = lambda: p.locator('.rt-toast', has_text='This is how a notice looks').count(); send = w.get_by_role('button', name='Send a notice')
        send.click(); p.locator('.rt-toast', has_text='This is how').wait_for(); check('notice pops up', True); p.mouse.move(5, 400); p.locator('.rt-toast').first.wait_for(state='detached', timeout=15000)
        w.get_by_role('switch', name='Settings may pop up').click(); p.wait_for_timeout(500); send.click(); p.wait_for_timeout(700); check('muted app stays quiet', toasts() == 0); w.get_by_role('switch', name='Settings may pop up').click()
        w.get_by_role('switch', name='Quiet').click(); p.wait_for_timeout(400); send.click(); p.wait_for_timeout(700); check('quiet stays quiet', toasts() == 0); check('but the bell has all', '3 unread' in (p.locator('.rt-tool[title=Notices]').get_attribute('aria-label') or '')); w.get_by_role('switch', name='Quiet').click()
    step('notices', notices)

    def opening():
        page('Opening files'); p.wait_for_timeout(200)
        if not w.get_by_role('combobox').count(): print('skip opening: no two finished apps share an ending'); return
        s = w.get_by_role('combobox', name='Files ending in .md open with'); s.wait_for(); before = s.inner_text(); s.click(); o = p.get_by_role('option'); names = o.all_inner_texts(); other = next(n for n in names if before not in n); p.get_by_role('option', name=other.split('\n')[0]).click(); p.wait_for_timeout(500); d.reload()
        s = w.get_by_role('combobox', name='Files ending in .md open with'); check('default app kept', s.inner_text() == other.split('\n')[0], s.inner_text())
        want = other.split('\n')[0].lower(); p.keyboard.press('Control+k'); p.locator('.rt-find input').fill('Report'); p.locator('.rt-find [role=option]', has_text='Report.md').first.click(); p.locator(f'.rt-window[data-app={want}]').wait_for(); check('the file opens with it', True); p.locator(f'.rt-window[data-app={want}]').get_by_role('button', name='Close', exact=True).first.click(); w.get_by_role('button', name='Usual apps').click(); check('usual apps again', s.inner_text() == before, s.inner_text())
    step('opening', opening)

    def you():
        page('Account'); n = w.get_by_role('textbox', name='Your name'); n.fill(''); n.press('Tab'); check('no empty name', w.get_by_text('Your name cannot be empty.').count() == 1)
        n.fill('Ana Lindqvist-Montgomery'); n.press('Enter'); w.get_by_text('Saved').wait_for(); w.get_by_role('radio', name='Plum').click(); p.wait_for_timeout(300)
        w.locator('input[type=file]').set_input_files({'name': 'me.png', 'mimeType': 'image/png', 'buffer': PNG}); p.get_by_role('button', name='Use this picture').wait_for(); p.wait_for_timeout(300); v = p.locator('.set-crop-view'); v.focus(); v.press('ArrowLeft'); p.get_by_role('button', name='Use this picture').click(); p.locator('.rt-hutch .rk-avatar img').wait_for(); check('picture in the hutch at once', True)
        d.reload(); check('account after a reload', p.locator('.rt-hutch .rk-avatar img').count() == 1 and w.locator('.set-me h2').inner_text() == 'Ana Lindqvist-Montgomery'); w.get_by_role('button', name='Remove picture').click(); p.wait_for_timeout(300); check('initials again', p.locator('.rt-hutch .rk-avatar').inner_text() == 'AL')
    step('account', you)

    def lid():
        page('Lid and password'); f = w.locator('.set-form input'); go = w.get_by_role('button', name='Change password', exact=True)
        f.nth(0).fill('not-it'); f.nth(1).fill('another-desk'); f.nth(2).fill('another-des'); go.click(); check('two new ones must match', w.get_by_text('are not the same').count() == 1); f.nth(2).fill('another-desk'); go.click(); w.get_by_text('The current password is not right.').wait_for()
        o = d.other('ana', new=False, password=PW); d.page.bring_to_front(); page('Look'); page('Lid and password'); w.get_by_role('button', name='Sign out Chrome').first.wait_for(); check('second session listed', w.locator('[data-set=sessions] li').count() == 2)
        f.nth(0).fill(PW); f.nth(1).fill('another-desk'); f.nth(2).fill('another-desk'); go.click(); p.get_by_text('Your password is changed').wait_for(); o.page.locator('.rt-plate').wait_for(); check('password changed, other session out', True)
        w.get_by_role('combobox', name='Pull the lid down by itself').click(); p.get_by_role('option', name='After 5 minutes').click(); p.wait_for_timeout(500)
        w.get_by_role('button', name='Pull it down now').click(); p.locator('.rt-plate input[type=password]').wait_for(); p.locator('.rt-plate input').fill('another-desk'); p.keyboard.press('Enter'); p.locator('.rt-desk').wait_for(); p.wait_for_timeout(1000); check('lid down and up, own time kept', 'After 5 minutes' in w.get_by_role('combobox', name='Pull the lid down by itself').inner_text())
    step('lid', lid)

    def memory():
        page('What the desk remembers'); b = w.get_by_role('button', name='Tear out'); p.wait_for_timeout(300); check('daybook has lines', b.is_enabled()); b.click(); p.get_by_role('menuitem', name='Everything').click(); p.locator('.rt-ask').get_by_role('button', name='Tear out').click(); w.get_by_text('Nothing is written in it yet.').wait_for(); check('daybook cleared', True)
        w.get_by_role('switch', name='Keep a daybook').click(); p.wait_for_timeout(500); d.put_file('/Documents', 'secret.txt', 'hush'); check('paused daybook stays empty', d.api('GET', 'daybook')['entries'] == []); w.get_by_role('switch', name='Keep a daybook').click()
        w.get_by_role('switch', name='Keep what you copy').click(); p.wait_for_timeout(500); check('carbon paused', d.api('GET', 'carbon')['paused'] is True); w.get_by_role('switch', name='Keep what you copy').click()
    step('memory', memory)

    def storage():
        n = d.api('GET', 'files/path?path=/Documents/gone.txt')['node']; d.api('POST', f"files/item/{n['id']}/trash"); page('Storage'); w.locator('.set-room').wait_for(); check('biggest file first', 'Report.md' in w.locator('.set-big li').first.inner_text()); d.shot('settings-storage')
        w.get_by_role('button', name='Empty the Trash').click(); p.locator('.rt-ask').get_by_role('button', name='Empty the Trash').click(); w.get_by_text('It is empty.').wait_for(); check('trash emptied', True)
        w.get_by_role('button', name='More for Report.md').click(); p.get_by_role('menuitem', name='Move to Trash').click(); p.get_by_role('button', name='Undo').click(); w.locator('.set-big', has_text='Report.md').wait_for(); check('to the Trash and back', True)
    step('storage', storage)

    def find():
        s = w.get_by_role('searchbox', name='Find a setting'); s.fill('dark'); w.locator('.set-hits button').first.wait_for(); s.press('Enter'); p.wait_for_timeout(200); check('search leads to the setting', w.locator('.set-row.is-found h3').inner_text() == 'Light')
        ids = p.evaluate("0"); miss = []
        import re; idx = re.findall(r"page: '(\w+)', id: '([\w-]+)', title: '([^']+)'", (pathlib.Path(__file__).resolve().parents[2] / 'web/apps/settings/pages.ts').read_text())
        for pg, i, title in idx:
            s.fill(title); w.locator('.set-hits button', has_text=title).first.click(); p.wait_for_timeout(250)
            if not w.locator(f'[data-set="{i}"]').count(): miss.append(i)
        check(f'all {len(idx)} settings found by name', not miss, str(miss)); s.fill('zebra'); check('no match says so', w.get_by_text('No setting matches').count() == 1); s.press('Escape'); check('Escape empties the search', s.input_value() == '')
    step('find', find)

    def take():
        page('Take out or delete'); 
        with p.expect_download() as x: w.get_by_role('link', name='Download the zip').click()
        z = zipfile.ZipFile(io.BytesIO(pathlib.Path(x.value.path()).read_bytes())); names = z.namelist(); check('zip has files, data and a note', z.testzip() is None and 'Cabinet/Documents/Report.md' in names and 'Data/settings.json' in names and 'Read me.txt' in names, str(names)[:300]); check('zip name', x.value.suggested_filename.startswith('rolltop-ana-'))
    step('export', take)

    def sizes():
        page('Look'); d.size(360, 700); p.wait_for_timeout(300); over = lambda: p.evaluate("[...document.querySelectorAll('.app-settings .set-page, .app-settings .set-side-list')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className)"); wide = []; d.shot('settings-360')
        w.get_by_role('button', name='All settings').click(); wide += over()
        for n in w.locator('.set-front > span:not(.rk-avatar)').evaluate_all("l => l.map(x => x.firstChild.textContent)"):
            w.locator('.set-front', has_text=n).first.click(); p.wait_for_timeout(250); wide += [n for _ in over()]; w.get_by_role('button', name='All settings').click()
        check('nothing sticks out at 360', not wide, str(wide)); d.size(1300, 820); d.lamp(); page('Look'); w.get_by_role('radio', name='Larger', exact=True).click(); page('Pigeonholes'); p.wait_for_timeout(300); d.shot('settings-lamp'); page('Look'); w.get_by_role('radio', name='Normal', exact=True).click()
    step('sizes', sizes)

    def delete():
        page('Take out or delete'); w.get_by_role('button', name='Delete my account').click(); i = p.locator('.rk-dialog input'); i.fill('wrong-one'); i.press('Enter'); p.get_by_text('That is not your password.').wait_for(); check('wrong password keeps it', True); i.fill('another-desk'); p.get_by_role('button', name='Delete for good').click(); p.locator('.rt-plate').wait_for(); check('account gone, sign-in page', p.get_by_role('button', name='Sign in').count() == 1)
        p.locator('.rt-plate input').nth(0).fill('ana'); p.locator('.rt-plate input').nth(1).fill('another-desk'); p.keyboard.press('Enter'); p.get_by_text('Wrong username or password.').wait_for(); check('cannot sign in any more', True)
    step('delete', delete)
    check('no errors in the browser', not d.errors, str(d.errors[:4]))
print(f'{len(bad)} failed: {bad}' if bad else 'All fine'); sys.exit(1 if bad else 0)
