"""python3 tests/e2e/chat.py : Chat between three people, with real clicks and slow typing."""
import re, sys
sys.path.insert(0, 'tools')
from try_rolltop import desk
bad = []
def ok(what, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + what + ('' if cond else f'   {info}'))
    if not cond: bad.append(what)
def seen(l, ms=5000):
    try: l.first.wait_for(timeout=ms); return True
    except Exception: return False
def gone(l, ms=5000):
    try: l.first.wait_for(state='hidden', timeout=ms); return True
    except Exception: return False

with desk(apps=['chat', 'tasks', 'post'], user='ana', width=1300, height=820) as d:
    b = d.other('ben'); c = d.other('cleo'); p = d.page; q = b.page; ids = {x['username']: x['id'] for x in d.api('GET', 'users')['users']}
    w = d.open('chat'); kb = p.keyboard; pause = lambda ms=250: p.wait_for_timeout(ms)
    hole = lambda x: x.page.locator('.rt-holes').get_by_role('button', name=re.compile('^Chat')).first
    msg = lambda win, t: win.locator('.chat-msg', has_text=t); line = lambda win, t: win.locator('.chat-line', has=win.page.locator('b', has_text=re.compile(f'^{t}$')))
    area = lambda win: win.locator('.chat-write textarea')
    def step(name, f):
        try: f()
        except Exception as e: d.shot('chat-fail'); b.shot('chat-fail-ben'); ok(name + ' (stopped)', False, ' | '.join(str(e).split('\n')[:9])[:700]); kb.press('Escape')

    def s_direct():
        ok('everybody on the desk is offered', seen(line(w, 'Ben')) and seen(line(w, 'Cleo'))); line(w, 'Ben').click(); ok('a talk opens, the line has the focus', seen(area(w)) and (pause(300) or area(w).evaluate('e => e === document.activeElement')))
        s = 'Hello Ben, are you there?'
        for ch in s: kb.type(ch); pause(110)
        ok('slow typing keeps every letter', area(w).input_value() == s, area(w).input_value()); pause(700); d.reload(); ok('a reload keeps the draft', area(w).input_value() == s, area(w).input_value()); area(w).click(); kb.press('End'); kb.press('Enter')
        ok('it is sent', seen(msg(w, s)) and area(w).input_value() == ''); ok('Ben, with Chat closed, sees the number', seen(hole(b).get_by_text('1', exact=True)), hole(b).inner_text())
        v = b.open('chat'); ok('in his list', seen(v.locator('.chat-count', has_text='1'))); line(v, 'Ana').click(); ok('he reads it, with the line New', seen(msg(v, s)) and seen(v.locator('.chat-mark'))); ok('his number goes away', gone(hole(b).get_by_text('1', exact=True)), hole(b).inner_text()); ok('Ana sees that he read it', seen(w.locator('.chat-readers', has_text='Read')))
        area(v).click(); q.keyboard.type('Yes', delay=90); ok('Ana sees that he is writing', seen(w.locator('.chat-typing', has_text='Ben is writing'))); q.keyboard.press('Enter'); ok('the answer comes without a reload', seen(msg(w, 'Yes'))); pause(500); ok('she is looking, so no number', not hole(d).locator('text=/^[0-9]+$/').count()); ok('Cleo sees nothing', c.api('GET', 'chat')['conversations'] == [])
        cid = d.api('GET', 'chat')['conversations'][0]['id']; ok('not even with the address', 'conversation' not in c.api('GET', f'chat/rooms/{cid}') and 'messages' not in c.api('GET', f'chat/rooms/{cid}/messages') and 'files' not in c.api('GET', f'chat/rooms/{cid}/files'))
    step('direct', s_direct)

    def s_room():
        w.get_by_role('button', name='New conversation').click(); p.get_by_role('menuitem', name='New room...').click(); g = p.get_by_role('dialog'); g.get_by_label('Name').click(); kb.type('Summer party'); g.get_by_label('What is it about?').click(); kb.type('Food and lights'); g.locator('.app-chat-pick li', has_text='Ben').get_by_role('checkbox').click(); d.shot('chat-room-new'); g.get_by_role('button', name='Make room').click()
        ok('the room opens', seen(w.locator('.chat-top h2', has_text='Summer party'))); pause(300); area(w).click(); kb.type('Who brings the **lights**? See https://example.com/a_b_c.'); kb.press('Shift+Enter'); kb.type('I ask @be', delay=70); ok('names are offered', seen(w.locator('.chat-offers', has_text='Ben'))); kb.press('Enter'); kb.press('Enter')
        ok('formatting, link and name', seen(w.locator('.chat-text strong', has_text='lights')) and w.locator('.chat-text a').last.get_attribute('href') == 'https://example.com/a_b_c' and seen(w.locator('.chat-at', has_text='@Ben')))
        v = q.locator('.rt-window[data-app=chat]'); line(v, 'Summer party').click(); m = msg(v, 'Who brings'); ok('Ben gets it, his name stands out', seen(m.locator('.chat-at.is-me')))
        m.hover(); m.get_by_role('button', name='Answer with 👍').click(); ok('Ana sees the sign', seen(msg(w, 'Who brings').locator('.chat-reacts button', has_text='1'))); m.hover(); m.locator('.chat-tools').get_by_role('button', name='Answer', exact=True).click(); q.keyboard.type('I do!'); q.keyboard.press('Enter'); ok('an answer shows what it answers', seen(msg(w, 'I do!').locator('.chat-quote', has_text='Who brings')))
        area(v).click(); q.keyboard.press('ArrowUp'); pause(200); q.keyboard.press('End'); q.keyboard.type(' All of them.', delay=30); q.keyboard.press('Enter'); ok('changed, seen at once', seen(msg(w, 'I do! All of them.').locator('.chat-edited')))
        msg(v, 'I do!').click(button='right'); q.get_by_role('menuitem', name='Delete...').click(); q.get_by_role('button', name='Delete', exact=True).click(); ok('deleted for everybody', seen(w.locator('.chat-deleted'))); d.shot('chat-room')
        ok('Cleo is not in the room', c.api('GET', 'chat')['conversations'] == [] and c.api('GET', 'search?q=lights').get('groups', []) == [])
    step('room', s_room)

    def s_files():
        pic = p.screenshot(clip={'x': 0, 'y': 0, 'width': 420, 'height': 240}); w.locator('.chat-composer input[type=file]').set_input_files([{'name': 'lights.png', 'mimeType': 'image/png', 'buffer': pic}, {'name': 'list.txt', 'mimeType': 'text/plain', 'buffer': b'ten lamps'}]); ok('files wait with the message', seen(w.locator('.chat-enc', has_text='list.txt'))); area(w).click(); kb.type('Here they are'); kb.press('Enter')
        v = q.locator('.rt-window[data-app=chat]'); ok('Ben sees picture and file', seen(msg(v, 'Here they are').locator('img')) and seen(msg(v, 'Here they are').locator('.chat-file', has_text='list.txt')) and (q.wait_for_timeout(400) or msg(v, 'Here they are').locator('img').evaluate('x => x.naturalWidth > 0')))
        msg(v, 'Here they are').locator('img').click(); ok('large', seen(q.locator('.app-chat-big'))); q.get_by_role('dialog').get_by_role('button', name='Close').last.click(); msg(v, 'Here they are').locator('.chat-file').click(); q.get_by_role('menuitem', name='Save in Downloads').click(); ok('saved', seen(q.locator('.rt-toast', has_text='Saved list.txt')))
        w.get_by_role('button', name='About this conversation').click(); ok('files are listed', seen(w.locator('.chat-about', has_text='lights.png'))); w.locator('.chat-about').get_by_role('button', name='Add people').click(); p.get_by_role('dialog').locator('li', has_text='Cleo').get_by_role('checkbox').click(); p.get_by_role('dialog').get_by_role('button', name='Add', exact=True).click(); ok('Cleo is added', seen(w.locator('.chat-about li', has_text='Cleo')) and seen(w.locator('.chat-system', has_text='added Cleo'))); d.shot('chat-about')
    step('files', s_files)

    def s_many():
        rid = [x for x in d.api('GET', 'chat')['conversations'] if x['name'] == 'Summer party'][0]['id']; line(w, 'Ben').click(); pause(400)
        for i in range(130): b.api('POST', f'chat/rooms/{rid}/messages', {'text': f'Lamp number {i}' + (' which is a very long lamp that needs more than one line to be told about, with all its bulbs and its cable' if i % 9 == 0 else '')})
        ok('the number counts up', seen(hole(d).get_by_text(re.compile('^(130|99\\+)$')), 9000), hole(d).inner_text()); line(w, 'Summer party').click(); ok('it opens at the first new one', seen(w.locator('.chat-mark')) and not msg(w, 'Lamp number 129').count() or w.locator('.chat-mark').is_visible()); pause(700); r = w.locator('.chat-roll')
        w.get_by_role('button', name=re.compile('To the newest|new message')).click() if w.locator('.chat-down').count() else None; ok('the newest', seen(msg(w, 'Lamp number 129'))); ok('all read then', gone(hole(d).get_by_text(re.compile('^(130|99\\+)$')), 6000), hole(d).inner_text())
        for _ in range(4): r.evaluate('e => { e.scrollTop = 0 }'); pause(500)
        ok('earlier ones come when scrolling up', seen(msg(w, 'Who brings'))); top = msg(w, 'Who brings'); b.api('POST', f'chat/rooms/{rid}/messages', {'text': 'While you read above'}); pause(500); ok('a new one does not move the page', r.evaluate('e => e.scrollHeight - e.scrollTop - e.clientHeight') > 500 and seen(w.get_by_role('button', name='1 new message'))); w.get_by_role('button', name='1 new message').click(); pause(700)
        kb.press('Control+f'); pause(200); kb.type('number 77', delay=30); pause(900); ok('search in the talk goes there', seen(w.locator('.chat-msg.is-flash', has_text='Lamp number 77')) or msg(w, 'Lamp number 77').is_visible()); kb.press('Escape')
        f = w.get_by_placeholder('Find people and messages'); f.click(); kb.type('brings'); ok('search over all talks', seen(w.locator('.chat-line.is-found'))); w.locator('.chat-line.is-found').first.click(); pause(700); ok('and goes there', msg(w, 'Who brings').first.is_visible()); f.fill('')
    step('many', s_many)

    def s_more():
        line(w, 'Ben').click(); pause(200); kb.type('half a thought', delay=40); line(w, 'Summer party').click(); pause(500); ok('a draft waits in its talk', seen(line(w, 'Ben').locator('.is-draft')) and area(w).input_value() == ''); line(w, 'Ben').click(); pause(200); ok('and is there again', area(w).input_value() == 'half a thought'); area(w).fill('')
        msg(w, 'Yes').click(button='right'); p.get_by_role('menuitem', name='Not read from here on').click(); ok('marked unread', seen(line(w, 'Ben').locator('.chat-count', has_text='1')) and seen(hole(d).get_by_text('1', exact=True))); line(w, 'Ben').click(); pause(400); ok('read again', gone(line(w, 'Ben').locator('.chat-count')))
        d.api('POST', 'chat/rooms', {'name': 'Open garden', 'open': True}); y = c.open('chat'); y.get_by_role('button', name='New conversation').click(); c.page.get_by_role('menuitem', name='Join an open room...').click(); c.page.get_by_role('button', name='Join', exact=True).click(); ok('Cleo joins the open room', seen(y.locator('.chat-top h2', has_text='Open garden')))
        p.context.set_offline(True); area(w).click(); kb.type('Lost at sea'); kb.press('Enter'); ok('without a connection it says so', seen(w.locator('.chat-failed'))); p.context.set_offline(False); pause(300); w.get_by_role('button', name='Try again').click(); ok('and goes on the second try', gone(w.locator('.chat-failed')) and seen(msg(q.locator('.rt-window[data-app=chat]'), 'Lost at sea')) or len([1 for m in b.api('GET', 'chat/search?q=sea')['messages']]) == 1)
        msg(w, 'Yes').click(button='right'); p.get_by_role('menuitem', name='Make a task of this').click(); ok('a task of it', seen(p.locator('.rt-window[data-app=tasks]'))); p.locator('.rt-window[data-app=tasks]').get_by_role('button', name='Close', exact=True).first.click()
    step('more', s_more)

    def s_small():
        line(w, 'Summer party').click(); pause(400); d.lamp(); pause(600); d.shot('chat-lamp'); d.size(360, 700); pause(500); d.shot('chat-360'); x = p.locator('.rt-window[data-app=chat]'); x.locator('.chat-about').get_by_role('button', name='Close').click() if x.locator('.chat-about').count() else None; pause(200); d.shot('chat-360b'); x.get_by_role('button', name='Back to all conversations').click(); pause(300); d.shot('chat-360-list'); ok('no sideways scrolling', x.evaluate('e => [...e.querySelectorAll(".chat-roll, .chat-side, .chat-lines")].every(x => x.scrollWidth <= x.clientWidth + 1)'))
    step('small', s_small)
    er = [e for e in d.errors + b.errors + c.errors if 'ERR_INTERNET_DISCONNECTED' not in e]; ok('no errors', not er, er[:6])
print(f'{len(bad)} failed: {bad}' if bad else 'all fine'); sys.exit(bool(bad))
