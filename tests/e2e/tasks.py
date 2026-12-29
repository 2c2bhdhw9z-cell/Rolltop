"""python3 tests/e2e/tasks.py : Tasks, tried with real clicks and slow typing."""
import datetime as dt, re, sys
sys.path.insert(0, 'tools')
from try_rolltop import desk
bad = []
def ok(what, cond, info=''):
    print(('  ok   ' if cond else '  FAIL ') + what + ('' if cond else f'   {info}'))
    if not cond: bad.append(what)

with desk(apps=['tasks'], user='ana', width=1300, height=820) as d:
    p = d.page; w = d.open('tasks'); kb = p.keyboard
    day = lambda n=0: p.evaluate('n => { const x = new Date(); x.setDate(x.getDate() + n); return [x.getFullYear(), String(x.getMonth()+1).padStart(2,"0"), String(x.getDate()).padStart(2,"0")].join("-") }', n)
    recs = lambda: d.api('GET', 'records/tasks.items')['items']
    rec = lambda t: next((r for r in recs() if r['title'] == t and not r.get('done')), None)
    row = lambda t: w.locator('[data-task]', has=p.locator('.tasks-title', has_text=re.compile('^' + re.escape(t) + '$')))
    go = lambda name: (w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^' + re.escape(name))).first.click(), p.wait_for_timeout(150))
    quick = w.get_by_role('textbox', name='New task', exact=True)
    pause = lambda ms=250: p.wait_for_timeout(ms)
    titles = lambda: w.locator('.tasks-title').all_inner_texts()
    def seen(l):
        try: l.wait_for(timeout=4000); return True
        except Exception: return False
    def step(name, f):
        try: f()
        except Exception as e: d.shot('tasks-fail'); ok(name + ' (stopped)', False, ' | '.join(str(e).split('\n')[:9])[:700]); kb.press('Escape')

    def s_quick():
        ok('empty account says what to do', seen(w.get_by_text('Write down the first task')))
        quick.click(); kb.type('Pay rent tomorrow 9am !high #home every month', delay=25)
        chips = w.locator('.tasks-chip').all_inner_texts(); ok('chips say what was understood', len(chips) == 5 and any('Tomorrow' in c for c in chips), chips); d.shot('tasks-quick')
        kb.press('Enter'); pause(400); r = rec('Pay rent')
        ok('quick add stores it all', bool(r) and r['due'] == day(1) and r['time'] == '09:00' and r['priority'] == 3 and r['tags'] == ['home'] and r['repeat']['unit'] == 'month', r)
        ok('reminder on the server', any(x['key'] == f"task-{r['id']}" for x in d.api('GET', 'reminders')['reminders']))
        quick.click(); kb.type('Plan friday party', delay=15); w.get_by_role('button', name=re.compile('Leave .friday')).click(); kb.press('Enter'); pause(300); r = rec('Plan friday party'); ok('a chip can be turned back into words', bool(r) and r['due'] == day(0), r)
    step('quick add', s_quick)

    def s_slow():
        quick.click(); s = 'Write a slow letter to the bank'
        for i, c in enumerate(s): kb.type(c); pause(230)
        ok('slow typing keeps every letter', quick.input_value() == s, quick.input_value()); kb.press('Escape'); ok('Escape keeps the text', quick.input_value() == s)
        pause(1500); d.reload(); w.wait_for(); pause(400); ok('a reload in the middle keeps the line', quick.input_value() == s, quick.input_value()); quick.click(); kb.press('End'); kb.press('Enter'); pause(300); ok('and it can still be added', rec(s) is not None and quick.input_value() == '')
        row(s).click(); note = w.get_by_label('Note'); note.click(); n = 'Ask for the form. '
        for c in n * 2: kb.type(c); pause(130)
        ok('slow note keeps focus and text', note.input_value() == n * 2, note.input_value()); t = w.locator('.tasks-detail textarea').first; t.click(); kb.press('End'); kb.type(' today', delay=200); pause(900); kb.type(' or so', delay=60); pause(100); d.reload(); pause(500)
        r = next((x for x in recs() if x['title'].startswith('Write a slow')), {}); ok('title and note are saved, also right before a reload', r.get('title') == s + ' today or so' and r.get('note', '').strip() == (n * 2).strip(), r)
    step('slow typing', s_slow)

    def s_repeat():
        go('Upcoming'); r = rec('Pay rent'); row('Pay rent').get_by_role('checkbox').click(); pause(500); n = rec('Pay rent'); done = [x for x in recs() if x['title'] == 'Pay rent' and x.get('done')]
        ok('a repeating task moves on and leaves a done copy', n['id'] == r['id'] and n['due'] > r['due'] and len(done) == 1 and done[0]['due'] == r['due'], (n, done))
        p.locator('.rt-toast', has_text='Pay rent').get_by_role('button', name='Undo').click(); pause(400); n = rec('Pay rent'); ok('undo brings the day back and takes the copy away', n['due'] == r['due'] and not [x for x in recs() if x.get('done')])
        row('Pay rent').click(); w.get_by_role('button', name=re.compile('^Every month')).click(); p.get_by_role('menuitemcheckbox', name='Every weekday').or_(p.get_by_role('menuitemradio', name='Every weekday')).or_(p.get_by_role('menuitem', name='Every weekday')).first.click(); pause(300); ok('repeat changed in the details', rec('Pay rent')['repeat'].get('days') == [1, 2, 3, 4, 5], rec('Pay rent'))
        w.get_by_role('button', name='Close details').click()
    step('repeat', s_repeat)

    def s_project():
        w.get_by_role('button', name='New project', exact=True).last.click(); kb.type('Garden'); kb.press('Enter'); pause(400); ok('project opens', w.locator('h1').inner_text() == 'Garden')
        for t in ['Dig', 'Sow', 'Water', 'Mow']: quick.click(); kb.type(t); kb.press('Enter'); pause(120)
        pause(200); ok('tasks in the order they were written', titles() == ['Dig', 'Sow', 'Water', 'Mow'], titles())
        a, b = row('Mow').bounding_box(), row('Dig').bounding_box(); m = p.mouse; m.move(a['x'] + 200, a['y'] + 20); m.down(); m.move(a['x'] + 200, a['y'], steps=3); m.move(b['x'] + 200, b['y'] + 4, steps=8); d.shot('tasks-drag'); m.up(); pause(300); ok('drag to order', titles() == ['Mow', 'Dig', 'Sow', 'Water'], titles())
        kb.press('Control+z'); pause(300); ok('undo puts it back in its place', titles() == ['Dig', 'Sow', 'Water', 'Mow'], titles()); kb.press('Control+Shift+z'); pause(300); ok('redo', titles()[0] == 'Mow')
        row('Sow').click(); w.get_by_role('button', name='Close details').click(); row('Sow').focus(); kb.press('Tab'); pause(300); ok('Tab makes a step', rec('Sow').get('parent') == rec('Dig')['id'], rec('Sow')); kb.press('Alt+ArrowUp'); kb.press('ArrowDown'); kb.press('ArrowUp')
        row('Dig').click(); s = w.get_by_role('textbox', name='New step'); s.click(); kb.type('Find the spade', delay=20); kb.press('Enter'); pause(300); ok('step from the details, focus stays', rec('Find the spade')['parent'] == rec('Dig')['id'] and s.evaluate('e => e === document.activeElement'))
        row('Dig').get_by_role('checkbox').first.click(); pause(1500); ok('ticking takes the steps along', all(x.get('done') for x in recs() if x['title'] in ('Dig', 'Sow', 'Find the spade'))); p.locator('.rt-toast', has_text='steps under').get_by_role('button', name='Undo').click(); pause(400); ok('and undo opens all three', all(rec(x) for x in ('Dig', 'Sow', 'Find the spade')))
        w.get_by_role('button', name='Close details').click() if w.get_by_role('button', name='Close details').count() else None
        w.get_by_role('button', name='Add section').first.click(); kb.type('Waiting'); kb.press('Enter'); pause(300); w.get_by_role('radio', name='Board').or_(w.get_by_role('button', name='Board')).first.click(); pause(300)
        a, b = row('Water').bounding_box(), w.locator('.tasks-column', has_text='Waiting').bounding_box(); m.move(a['x'] + 100, a['y'] + 15); m.down(); m.move(a['x'] + 130, a['y'] + 15, steps=3); m.move(b['x'] + 100, b['y'] + 70, steps=8); m.up(); pause(300); ok('drag to another column', bool(rec('Water').get('section')), rec('Water')); d.shot('tasks-board')
    step('project', s_project)

    def s_bulk():
        go('All open tasks'); row('Mow').click(); row('Water').click(modifiers=['Control']); pause(150); ok('two selected', w.get_by_text('2 selected').is_visible()); w.locator('.tasks-bulk').get_by_role('button', name='Date').click(); p.get_by_role('menuitem', name='Tomorrow').click(); pause(300); ok('date for several', rec('Mow')['due'] == day(1) == rec('Water')['due'])
        w.locator('.tasks-bulk').get_by_role('button', name='Delete').click(); pause(300); ok('delete several', not rec('Mow') and not rec('Water')); kb.press('Control+z'); pause(400); ok('undo delete', bool(rec('Mow')) and bool(rec('Water')))
        a = row('Mow').bounding_box(); b = w.locator('[data-side=today]').bounding_box(); m = p.mouse; m.move(a['x'] + 150, a['y'] + 15); m.down(); m.move(a['x'] + 100, a['y'] + 15, steps=3); m.move(b['x'] + 50, b['y'] + 12, steps=8); m.up(); pause(300); ok('drop on Today in the sidebar', rec('Mow')['due'] == day(0))
        s = w.get_by_role('searchbox', name='Search tasks'); s.click(); kb.type('spade', delay=40); pause(200); ok('search finds a step', titles() == ['Find the spade'], titles()); kb.press('Escape'); pause(150); ok('Escape empties the search', s.input_value() == '')
    step('bulk', s_bulk)

    def s_keys():
        go('Today'); kb.press('Escape'); w.locator('h1').click(); kb.press('ArrowDown'); pause(100); first = titles()[0]; kb.press('e'); pause(100); kb.press('End'); kb.type(' now', delay=30); kb.press('Enter'); pause(300); ok('e changes the title in place', bool(rec(first + ' now')), first); ok('focus is back on the row', p.evaluate('document.activeElement.dataset.task') == rec(first + ' now')['id'])
        kb.press('Space'); pause(1600); ok('Space ticks off', not rec(first + ' now')); ok('the keyboard goes on with the next row', bool(p.evaluate('document.activeElement.dataset.task || ""')), p.evaluate('document.activeElement.className'))
        kb.press('n'); pause(100); ok('n goes to the new task line', quick.evaluate('e => e === document.activeElement')); kb.press('Escape')
        late = d.api('POST', 'records/tasks.items', {'items': [{'title': 'Late one', 'due': day(-3)}, {'title': 'A very long name that goes on and on ' * 5, 'due': day(0), 'tags': ['a-long-tag-name-here', 'home'], 'note': 'x', 'priority': 2, 'time': '18:30'}, {'title': 'From chat'}]}); d.reload(); pause(400)
        ok('overdue comes first', titles()[0] == 'Late one'); ok('badge counts today and overdue', str(len([r for r in recs() if not r.get('done') and r.get('due') and r['due'] <= day(0)])) in p.locator('.rt-holes').inner_text()); d.shot('tasks-today'); w.get_by_role('button', name='Move all to today').click(); pause(300); ok('move overdue to today', rec('Late one')['due'] == day(0))
    step('keys', s_keys)

    def s_week():
        go('Week'); a = row('From chat').bounding_box(); t = w.locator('.tasks-day.is-today').bounding_box(); m = p.mouse; m.move(a['x'] + 80, a['y'] + 12); m.down(); m.move(a['x'] + 90, a['y'], steps=3); m.move(t['x'] + 60, t['y'] + 90, steps=8); m.up(); pause(300); ok('week: from the tray to a day', rec('From chat').get('due') == day(0), rec('From chat')); d.shot('tasks-week')
        w.locator('.tasks-day.is-today').get_by_role('button', name=re.compile('^Add to')).click(); kb.type('Small thing at 11pm', delay=20); kb.press('Enter'); pause(300); r = rec('Small thing'); ok('week: add on a day', r and r['due'] == day(0) and r['time'] == '23:00', r); kb.press('Escape')
    step('week', s_week)

    def s_back():
        go('Done'); n = len(titles()); ok('done list', n >= 1); w.locator('[data-task]').first.get_by_role('checkbox').click(); pause(500); go('Looking back'); pause(200); left = len([r for r in recs() if r.get('done')]); ok('looking back counts what is done', (w.locator('.tasks-figures b').first.inner_text() == str(left)) if left else w.get_by_text('Nothing done yet').is_visible())
        go('Today'); quick.click(); p.evaluate('navigator.clipboard.writeText("- [ ] Bread\\n- [x] Old\\n2. Milk\\n\\n* Eggs")'); kb.press('Control+v'); pause(400); ok('pasted lines become tasks', all(rec(x) for x in ('Bread', 'Milk', 'Eggs')) and not rec('Old'))
        t = d.tab(); t.wait_for_selector('.app-tasks [data-task]'); t.locator('.app-tasks').get_by_role('textbox', name='New task', exact=True).click(); t.keyboard.type('From the other tab'); t.keyboard.press('Enter'); p.wait_for_timeout(600); ok('live in a second tab', row('From the other tab').count() == 1); t.close()
        o = d.other('ben'); x = o.open('tasks'); ok('another person sees nothing of it', seen(x.get_by_text('Write down the first task'))); o.context.close(); d.host.desks.remove(o)
    step('done and paste', s_back)

    def s_more():
        item = lambda n: p.locator('.rk-menu-item', has_text=re.compile('^' + n)).last
        go('All open tasks'); row('Eggs').click(button='right'); item('Priority').click(); item('High').click(); pause(300); ok('priority from the menu', rec('Eggs').get('priority') == 3); row('Eggs').click(button='right'); item('Date').click(); item('Pick a day').click(); w.locator('.rk-dialog [data-day="%s"]' % day(5)).first.click(); pause(300); ok('pick a day', rec('Eggs')['due'] == day(5), rec('Eggs'))
        r = rec('Pay rent'); row('Pay rent').click(button='right'); item('Skip once').click(); pause(300); ok('skip once', rec('Pay rent')['due'] > r['due'] and not [x for x in recs() if x.get('done') and x['title'] == 'Pay rent']); kb.press('Control+z'); pause(300)
        row('Pay rent').get_by_role('checkbox').click(); pause(400); go('Done'); row('Pay rent').get_by_role('checkbox').click(); pause(400); n = [x for x in recs() if x['title'] == 'Pay rent']; ok('opening a done repeat again puts it back into its series', len(n) == 1 and n[0]['due'] == r['due'], n)
        w.locator('.rk-sidebar').get_by_role('button', name='home').click(button='right'); item('Rename').click(); kb.type('house'); kb.press('Enter'); pause(400); ok('rename a tag', 'house' in rec('Pay rent')['tags'])
        go('Garden'); w.get_by_role('radio', name='List').or_(w.get_by_role('button', name='List', exact=True)).first.click(); w.get_by_role('button', name='More', exact=True).first.click(); item('Save as Markdown').click(); p.locator('.rt-ask').get_by_role('button', name=re.compile('Save')).click(); pause(600); f = d.api('GET', 'search?q=Garden'); ok('save as Markdown', 'Garden.md' in str(f), str(f)[:200])
        p.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Garden')).click(button='right'); item('Delete').click(); p.get_by_role('button', name=re.compile('Keep its tasks')).click(); pause(400); ok('delete a project, keep its tasks', rec('Dig') and not rec('Dig').get('project')); kb.press('Control+z'); pause(400); ok('undo brings project and tasks back', bool(rec('Dig').get('project')) and w.locator('.rk-sidebar').get_by_role('button', name=re.compile('^Garden')).count() == 1)
        kb.press('Control+k'); p.locator('.rt-find input').fill('spade'); p.locator('.rt-find [role=option]', has_text='Find the spade').filter(has_not_text='Garden.md').first.click(); pause(500); ok('Find opens the task', w.locator('.tasks-detail textarea').first.input_value() == 'Find the spade'); w.get_by_role('button', name='Close details').click()
    step('more', s_more)

    def s_look():
        d.api('POST', 'records/tasks.items', {'items': [{'title': f'Entry {i}', 'due': day(i % 9), 'order': i, 'done': i % 3 == 0, **({'doneAt': int(p.evaluate('Date.now()')) - (i % 20) * 86400000} if i % 3 == 0 else {})} for i in range(200)]}); d.lamp(); go('Upcoming'); row('Entry 1').click(); pause(200); d.shot('tasks-lamp'); go('Looking back'); pause(200); d.shot('tasks-back')
        w.get_by_role('button', name='Close', exact=True).click(); d.size(360, 700); x = d.open('tasks'); pause(400); d.shot('tasks-360'); over = p.evaluate('() => { const m = document.querySelector(".app-tasks"); return [...m.querySelectorAll("*")].filter(e => e.getClientRects().length && !e.closest(".tasks-quick-mirror, .rk-split-side, .tasks-sr") && e.getBoundingClientRect().right > m.getBoundingClientRect().right + 1).map(e => e.className).slice(0, 5) }'); ok('nothing sticks out at 360', not over, over)
        x.locator('[data-task]').first.click(); pause(300); d.shot('tasks-360-detail'); kb.press('Escape'); pause(200); ok('Escape goes back to the list', x.locator('.tasks-detail').count() == 0)
    step('look', s_look)
    ok('no errors in the page', not d.errors, d.errors[:3])
print('\nall fine' if not bad else f'\n{len(bad)} wrong: ' + '; '.join(bad)); sys.exit(bool(bad))
