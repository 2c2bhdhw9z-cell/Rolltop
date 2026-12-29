"""python3 tests/e2e/post.py : Post between three people, with real clicks and slow typing."""
import re, sys, time
sys.path.insert(0, 'tools')
from try_rolltop import desk
bad = []
def ok(what, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + what + ('' if cond else f'   {info}'))
    if not cond: bad.append(what)
def seen(l, ms=5000):
    try: l.first.wait_for(timeout=ms); return True
    except Exception: return False

with desk(apps=['post', 'files', 'tasks'], user='ana', width=1300, height=820, env={'ROLLTOP_HOLD_MS': '3000'}) as d:
    b = d.other('ben'); c = d.other('cleo'); p = d.page; q = b.page
    w = d.open('post'); kb = p.keyboard; pause = lambda ms=250: p.wait_for_timeout(ms)
    hole = lambda x: x.page.locator('.rt-holes').get_by_role('button', name=re.compile('^Post')).first
    get = lambda x, folder: x.api('GET', f'post/letters?folder={folder}')['letters']
    row = lambda win, t: win.locator('.post-line', has_text=t)
    def step(name, f):
        try: f()
        except Exception as e: d.shot('post-fail'); b.shot('post-fail-ben'); ok(name + ' (stopped)', False, ' | '.join(str(e).split('\n')[:9])[:700]); kb.press('Escape')

    def s_write():
        ok('empty account says what is what', seen(w.get_by_text('No letters', exact=True)) and seen(w.get_by_text('Your post')))
        w.get_by_role('button', name='New letter').first.click(); pause(300); to = w.get_by_role('combobox', name='To')
        kb.type('be', delay=80); ok('people are completed', seen(w.get_by_role('option', name=re.compile('Ben')))); kb.press('Enter'); ok('the person is in the line', seen(w.locator('.post-person', has_text='Ben')))
        kb.type('zz', delay=60); kb.press('Tab'); ok('an unknown name is told', seen(w.get_by_text('Nobody on this desk is called'))); to.fill('')
        w.get_by_label('Subject').click(); kb.type('Roses for the garden', delay=20); kb.press('Enter')
        s = 'Dear Ben, the roses are here. '
        for ch in s: kb.type(ch); pause(120)
        ok('slow typing keeps every letter', s.strip() in w.get_by_role('textbox', name='Letter').inner_text(), w.get_by_role('textbox', name='Letter').inner_text())
        kb.type('They are **really** red.', delay=15); kb.press('Enter'); kb.type('- one', delay=15); kb.press('Enter'); kb.type('two', delay=15); pause(1300)
        ok('signs become formatting', w.locator('.post-compose strong').inner_text() == 'really' and w.locator('.post-compose li').count() == 2); d.shot('post-write')
        n = get(d, 'drafts'); ok('the draft is on the server', len(n) == 1 and n[0]['subject'] == 'Roses for the garden', n)
        kb.type(' and', delay=30); d.reload(); w2 = p.locator('.rt-window[data-app=post]'); ok('a reload brings the draft back', seen(w2.locator('.post-compose li', has_text='two and')), w2.inner_text()[-300:])
        ok('nothing reached Ben yet', get(b, 'inbox') == [])
    step('write', s_write)

    def s_send():
        f = d.put_file('/Documents', 'plan.txt', 'four beds'); pic = d.page.screenshot(clip={'x': 0, 'y': 0, 'width': 300, 'height': 160}); d.put_file('/Pictures', 'bed.png', pic)
        w.get_by_role('button', name='Enclose', exact=True).click(); p.get_by_role('menuitem', name='From the cabinet...').click(); pause(500); dlg = p.get_by_role('dialog').last; dlg.get_by_text('Documents').first.dblclick(); pause(400); dlg.get_by_text('plan.txt').first.click(); dlg.get_by_role('button', name='Enclose').click()
        ok('the file is enclosed', seen(w.locator('.post-enc', has_text='plan.txt')))
        w.locator('input[type=file]').set_input_files({'name': 'bed.png', 'mimeType': 'image/png', 'buffer': pic}); ok('a file of this computer too', seen(w.locator('.post-enc', has_text='bed.png')))
        w.get_by_role('button', name='Send', exact=True).click(); ok('it says when it leaves', seen(w.locator('.post-held', has_text='Leaves in')))
        w.locator('.post-held').get_by_role('button', name='Take back').click(); ok('taken back it is a draft again', seen(w.locator('.post-compose')) and get(b, 'inbox') == [])
        ok('with everything in it', seen(w.locator('.post-compose .post-enc', has_text='plan.txt')) and w.get_by_label('Subject').input_value() == 'Roses for the garden')
        w.get_by_role('textbox', name='Letter').click(); kb.press('Control+Enter')
        ok('the badge comes to Ben, who has Post closed', seen(hole(b).get_by_text('1', exact=True), 9000), hole(b).inner_text())
        v = b.open('post'); r = row(v, 'Roses for the garden'); ok('the letter is in his inbox, not read', seen(r) and 'is-unread' in r.get_attribute('class')); b.shot('post-ben')
        ok('it moved from Leaving soon to Sent', seen(w.locator('article .post-mark')) and len(get(d, 'sent')) == 1); d.shot('post-sent')
        r.click(); ok('Ben reads it', seen(v.locator('article strong', has_text='really')) and seen(v.locator('article .post-enc', has_text='plan.txt')))
        ok('his badge goes away', seen(hole(b)) and (q.wait_for_timeout(900) or not hole(b).locator('text=/^[0-9]+$/').count()), hole(b).inner_text()); b.shot('post-read')
        ok('the picture is shown', v.locator('.post-pics img').evaluate('x => x.complete && x.naturalWidth > 0'))
        ok('Cleo sees nothing', get(c, 'inbox') == [] and c.api('GET', f"post/letters/{get(b, 'inbox')[0]['id']}").get('error') == 'not_found' or c.api('GET', f"post/letters/{get(b, 'inbox')[0]['id']}").get('letter') is None)
    step('send', s_send)

    def s_answer():
        v = q.locator('.rt-window[data-app=post]'); v.get_by_role('button', name='Answer Ana').click(); q.keyboard.type('Thank you, Ana! I come at five.', delay=20)
        ok('the answer has the right person and subject', seen(v.locator('.post-person', has_text='Ana')) and v.get_by_label('Subject').input_value() == 'Re: Roses for the garden')
        hole(d); w.locator('.rk-sidebar').get_by_role('button', name='Sent').click(); q.keyboard.press('Control+Enter'); ok('Ana gets it without a reload', seen(hole(d).get_by_text('1', exact=True), 9000), hole(d).inner_text())
        w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Inbox')).click(); r = row(w, 'Re: Roses'); ok('in her inbox', seen(r)); r.click(); ok('with the whole thread', seen(w.locator('article', has_text='I come at five')) and seen(w.locator('.post-folded', has_text='Dear Ben'))); pause(700); ok('read, so no badge', not hole(d).locator('text=/^[0-9]+$/').count(), hole(d).inner_text())
        w.locator('.post-folded').click(); ok('an older letter unfolds', seen(w.locator('article', has_text='the roses are here')))
        w.get_by_role('button', name='Answer Ben').click(); kb.type('Bring gloves', delay=60); w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Sent')).click(); pause(900); w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Drafts')).click(); ok('going elsewhere keeps the draft', seen(row(w, 'Bring gloves'))); row(w, 'Bring gloves').click(); ok('and it opens under its thread', seen(w.locator('.post-compose', has_text='Bring gloves')) and seen(w.locator('article', has_text='I come at five')))
        kb.press('Escape'); w.get_by_role('button', name='Throw the draft away').click(); p.locator('.rt-toast', has_text='Threw the draft away').get_by_role('button', name='Undo').click(); ok('a draft thrown away comes back with Undo', seen(w.locator('.post-compose', has_text='Bring gloves')))
        w.get_by_role('button', name='Throw the draft away').click(); pause(500)
    step('answer', s_answer)

    def s_later():
        w.get_by_role('button', name='New letter').first.click(); pause(200); kb.type('cleo,', delay=40); w.get_by_role('button', name='Copy to').click(); w.get_by_role('combobox', name='Blind copy').click(); kb.type('ben', delay=50); kb.press('Enter'); w.get_by_label('Subject').click(); kb.type('The attached list'); kb.press('Enter'); kb.type('See the attached list.', delay=10)
        w.get_by_role('button', name='Send', exact=True).click(); ok('it asks about the missing file', seen(p.get_by_text('Send without a file?'))); p.get_by_role('button', name='Back to the letter').click()
        w.get_by_role('button', name='Send later').click(); p.get_by_role('menuitem', name=re.compile('Pick a day')).click(); pause(300); d.shot('post-later'); p.get_by_role('button', name='Send then').click(); p.get_by_role('button', name='Send anyway').click()
        ok('it waits in Leaving soon', seen(w.locator('.post-held', has_text='Leaves today').or_(w.locator('.post-held', has_text='Leaves tomorrow')))); w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Leaving soon')).click(); ok('with its time', seen(row(w, 'The attached list'))); row(w, 'The attached list').click(); w.get_by_role('button', name='Send now').click()
        c.page.wait_for_timeout(4200); n = get(c, 'inbox'); ok('sent now, it arrives', len(n) == 1, n); ok('Cleo does not learn of the blind copy', len(n) == 1 and 'bcc' not in n[0] and 'Ben' not in str(n[0])); m = get(b, 'inbox')[0]; ok('Ben is told his is blind', m.get('blind') is True, m)
    step('later', s_later)

    def s_sort():
        for i in range(60): b.api('POST', 'post/send', {'to': [d.api('GET', 'me')['user']['id']], 'subject': f'Seed list {i}', 'body': f'Number {i} with *stars* and a very long line that goes on and on until it does not fit'})
        w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Inbox')).click(); ok('sixty letters come in while I look', seen(hole(d).get_by_text('60', exact=True), 15000), hole(d).inner_text()); d.shot('post-many')
        w.get_by_role('button', name='Show older letters').click(); pause(500); w.get_by_role('button', name='Choose all').click(); ok('choose all', seen(w.get_by_text('61 chosen')), w.locator('.post-head').inner_text()); w.get_by_role('button', name='Mark as read or unread').click(); pause(800); ok('all read, badge gone', not hole(d).locator('text=/^[0-9]+$/').count(), hole(d).inner_text())
        w.get_by_role('button', name='Choose none').click(); w.locator('.post-pick').nth(1).click(); w.locator('.post-pick').nth(3).click(modifiers=['Shift']); ok('Shift takes all between', seen(w.get_by_text('3 chosen'))); mid = w.locator('.post-line-what b').nth(2).inner_text(); w.locator('.post-head').get_by_role('button', name='Archive').click(); pause(400); ok('archived', not row(w, mid).count() and len(get(d, 'archive')) == 3); p.locator('.rt-toast', has_text='archived').get_by_role('button', name='Undo').click(); ok('Undo puts them back', seen(row(w, mid)))
        row(w, 'Seed list 58').click(); pause(400); w.get_by_role('button', name='Labels').click(); p.get_by_role('menuitem', name='New label...').click(); pause(200); kb.type('Garden'); kb.press('Enter'); ok('a label', seen(w.locator('.post-title', has_text='Garden')) and seen(w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Garden'))))
        w.locator('.post-scroll').click(position={'x': 5, 'y': 400}); kb.press('s'); pause(500); ok('S stars it', [x['starred'] for x in get(d, 'inbox') if x['subject'] == 'Seed list 58'] == [True]); kb.press('e'); pause(600); ok('E archives it and opens the next', [x['subject'] for x in get(d, 'archive')] == ['Seed list 58'] and w.locator('.post-title h1').inner_text().startswith('Seed list 5'), w.locator('.post-title').inner_text())
        s = w.get_by_role('searchbox'); s.click(); ok('search shows what it can do', seen(w.get_by_text('has:file'))); d.shot('post-search')
        for text, want in [('has:file', 'Roses'), ('label:garden', 'Seed list 58'), ('from:cleo', None), ('to:ben subject:roses', 'Roses'), ('is:starred', 'Seed list 58'), ('in:sent roses', 'Roses'), ('after:today number 41', 'Seed list 41')]: s.fill(text); pause(650); n = w.locator('.post-line').count(); ok(f'search {text}', (n == 0) if want is None else (0 < n < 5 and seen(row(w, want))), (n, w.locator('.post-lines').inner_text()[:200]))
        s.fill('stars 12'); pause(500); row(w, 'Seed list 12').click(); ok('a found letter opens', seen(w.locator('.post-title', has_text='Seed list 12'))); s.fill(''); pause(300); w.get_by_role('button', name='Move to the Trash').click(); pause(400); ok('to the Trash', [x['subject'] for x in get(d, 'trash')] and get(d, 'trash')[0]['subject'] == 'Seed list 12')
    step('sort', s_sort)

    def s_rules():
        w.locator('.rk-sidebar').get_by_role('button', name='Rules and signature').click(); g = p.get_by_role('dialog'); g.get_by_role('button', name='Add a rule').click(); g.get_by_label('Words to look for').click(); kb.type('Cleo', delay=80); g.get_by_role('combobox', name=re.compile('^Label')).click(); p.get_by_role('option', name='Label Garden').click(); g.get_by_text('Star', exact=True).click(); d.shot('post-rules')
        g.get_by_role('tab', name=re.compile('Signature')).click(); g.get_by_role('textbox', name='Signature').click(); kb.type('Warm wishes, Ana', delay=40); g.get_by_role('button', name='Done').click(); pause(600)
        c.api('POST', 'post/send', {'to': [d.api('GET', 'me')['user']['id']], 'subject': 'From Cleo', 'body': 'hello'}); w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Inbox')).click(); ok('the rule sorts the next letter', seen(row(w, 'From Cleo').locator('.post-star.is-on'), 9000) and row(w, 'From Cleo').locator('.app-post-dot').count() == 1)
        w.get_by_role('button', name='New letter').first.click(); ok('the signature stands there', seen(w.locator('.post-compose', has_text='Warm wishes, Ana'))); pause(200); w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Inbox')).click(); row(w, 'From Cleo').click(); pause(900); ok('an empty letter leaves no draft', [x for x in get(d, 'drafts') if x['state'] == 'draft'] == [], get(d, 'drafts'))
        w.get_by_role('button', name='Pass on').first.click(); pause(300); ok('passing on quotes it', seen(w.locator('.post-compose blockquote', has_text='hello'))); w.get_by_role('button', name='Templates').click(); p.get_by_role('menuitem', name=re.compile('Keep this letter')).click(); pause(200); kb.press('Control+a'); kb.type('Passing on'); kb.press('Enter'); pause(500); w.get_by_role('button', name='Templates').click(); ok('a template is kept', seen(p.get_by_role('menuitem', name='Passing on'))); kb.press('Escape')
    step('rules', s_rules)

    def s_args():
        f = d.api('GET', 'files/path?path=/Documents/plan.txt'); fid = (f.get('node') or {}).get('id') or d.put_file('/Documents', 'plan2.txt', 'x')['id']; me = d.api('GET', 'me')['user']['id']
        d.api('POST', 'notices', {'title': 'Open me', 'app': 'post', 'args': {'compose': {'to': 'ben', 'subject': 'From Write', 'body': '# Title\n\nSome **text**', 'attach': [fid]}}}); pause(500)
        p.locator('.rt-toast, .rt-notice', has_text='Open me').first.click(); pause(900); ok('args.compose fills a letter', seen(w.locator('.post-compose .post-person', has_text='Ben')) and w.get_by_label('Subject').input_value() == 'From Write' and seen(w.locator('.post-compose h3', has_text='Title')) and seen(w.locator('.post-compose .post-enc li')))
    step('args', s_args)

    def s_small():
        d.lamp(); pause(600); x = p.locator('.rt-window[data-app=post]'); d.shot('post-lamp'); d.size(800, 760); pause(500); d.shot('post-800'); d.size(360, 700); pause(500); d.shot('post-360-write'); back = x.get_by_role('button', name='Back to the list'); back.click(); pause(400); d.shot('post-360'); x.get_by_role('button', name='Places').click(); ok('places slide in', seen(x.get_by_role('button', name=re.compile('^Archive'))))
        ok('no sideways scrolling', x.evaluate('e => [...e.querySelectorAll(".post-page, .post-list, .post-thread")].every(x => x.scrollWidth <= x.clientWidth + 1)'))
    step('small', s_small)
    ok('no errors', not d.errors and not b.errors, (d.errors + b.errors)[:6])
print(f'{len(bad)} failed: {bad}' if bad else 'all fine'); sys.exit(bool(bad))
