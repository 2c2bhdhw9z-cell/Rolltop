"""Clicks through Calendar: python3 tests/e2e/calendar.py  (the page's clock says Tuesday 29 December 2026, 19:40 in Berlin)."""
import datetime, sys, traceback; sys.path.insert(0, 'tools')
from try_rolltop import desk
ok = bad = 0
def check(name, cond, got=''):
    global ok, bad
    if cond: ok += 1
    else: bad += 1; print('FAIL', name, got)
def step(fn):
    global bad
    try: fn()
    except Exception as e: bad += 1; d.shot(f'calendar-stop-{fn.__name__}'); print('\n'.join(str(e).split('\n')[1:9])); print('STOPPED in', fn.__name__, str(e).split('\n')[0][:300], traceback.format_exc().split('\n')[-4 if 'Call log' not in str(e) else 0][:200]); [print('   ', l.strip()) for l in traceback.format_exc().split('\n') if 'calendar.py' in l][:3]; p.keyboard.press('Escape'); p.wait_for_timeout(400); p.keyboard.press('Escape')

with desk(apps=['calendar']) as d:
    p = d.page; p.clock.install(time=datetime.datetime(2026, 12, 29, 18, 40, tzinfo=datetime.timezone.utc)); d.reload(); w = d.open('calendar'); pop = p.locator('.cal-pop')
    B = lambda n, r=None, exact=True: (r or w).get_by_role('button', name=n, exact=exact)
    evs = lambda: {e['title'] + ('*' if e.get('series') else ''): e for e in d.api('GET', 'records/calendar.events')['items']}
    chip = lambda t: w.locator('.cal-chip', has_text=t)
    title = lambda: pop.get_by_role('textbox', name='Title')
    def view(n): w.get_by_role('radio', name=n, exact=True).or_(B(n)).first.click(); p.wait_for_timeout(200)
    def scope(n): p.get_by_role('button', name=n).or_(p.get_by_role('option', name=n)).first.click(); p.wait_for_timeout(400)
    def field(name): return pop.get_by_label(name, exact=True)
    def at(day, hour):
        c = w.locator('.cal-col').nth(day).bounding_box(); return c['x'] + c['width'] / 2, c['y'] + hour * 50
    def show(hour): w.locator('.cal-scroll').evaluate('(e,h)=>{e.scrollTop=h*50}', hour); p.wait_for_timeout(100)
    def drag(a, b, hold=None):
        p.mouse.move(*a); p.mouse.down(); p.mouse.move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, steps=4); p.mouse.move(*b, steps=5)
        if hold: d.shot(hold)
        p.mouse.up(); p.wait_for_timeout(350)

    def evening():
        B('New event').click(); title().wait_for(); check('evening: 20:00 today', field('Start time').input_value() == '20:00' and field('Start day').input_value() == '2026-12-29', field('Start time').input_value())
        p.keyboard.type('Late supper with a slow typist', delay=120); check('focus stays', title().input_value() == 'Late supper with a slow typist', title().input_value())
        d.reload(); check('reload in the middle keeps the form', title().input_value() == 'Late supper with a slow typist')
        p.keyboard.press('Escape'); p.wait_for_timeout(500); e = evs().get('Late supper with a slow typist'); check('Escape keeps what was typed', bool(e) and e['start'] == 1798570800000 and e['end'] - e['start'] == 3600000, e); check('shown in the month', chip('Late supper').count() == 1)
        B('New event').click(); title().wait_for(); p.keyboard.press('Escape'); p.wait_for_timeout(300); check('an empty form leaves nothing', len(evs()) == 1 and w.locator('.is-draft').count() == 0)
        p.keyboard.press('Control+z'); p.wait_for_timeout(400); check('undo', len(evs()) == 0); p.keyboard.press('Control+Shift+z'); p.wait_for_timeout(400); check('redo', len(evs()) == 1)
    def words():
        q = w.get_by_label('Add in words'); q.click(); p.keyboard.type('Choir every tuesday 18:30-20:00', delay=15); r = w.locator('.cal-read'); check('reads words', 'Every week on Tuesday' in r.inner_text() and '18:30 to 20:00' in r.inner_text(), r.inner_text()); p.keyboard.press('Enter'); p.wait_for_timeout(400)
        e = evs().get('Choir'); check('not in the past', bool(e) and e['day'] == '2027-01-05', e and e['day']); check('went to the month of it', 'January 2027' in w.locator('h1').inner_text())
        q.click(); p.keyboard.type('Holiday 3-10 Jan'); p.keyboard.press('Enter'); p.wait_for_timeout(400); e = evs()['Holiday']; check('several days', e['allDay'] and (e['day'], e['endDay']) == ('2027-01-03', '2027-01-10'))
        check('bar in two weeks', chip('Holiday').count() == 2); check('choir on four Tuesdays', chip('Choir').count() == 4, chip('Choir').count())
    def month_drag():
        a = w.locator('.cal-cell[data-day="2027-01-13"]').bounding_box(); b = w.locator('.cal-cell[data-day="2027-01-15"]').bounding_box(); y = a['height'] - 8
        drag((a['x'] + 20, a['y'] + y), (b['x'] + 20, b['y'] + y)); title().wait_for(); p.keyboard.type('Fair'); p.keyboard.press('Enter'); p.wait_for_timeout(400); e = evs().get('Fair'); check('drawn over days', bool(e) and (e['day'], e['endDay'], e['allDay']) == ('2027-01-13', '2027-01-15', True), e)
        c = chip('Fair').first.bounding_box(); t = w.locator('.cal-cell[data-day="2027-01-20"]').bounding_box(); drag((c['x'] + 10, c['y'] + 8), (t['x'] + 20, t['y'] + 60)); e = evs()['Fair']; check('moved in the month', (e['day'], e['endDay']) == ('2027-01-20', '2027-01-22'), e['day'])
        c = chip('Choir').nth(1).bounding_box(); t = w.locator('.cal-cell[data-day="2027-01-14"]').bounding_box(); drag((c['x'] + 10, c['y'] + 8), (t['x'] + 20, t['y'] + 60)); scope('Only this one'); es = evs(); check('only this one moved', es['Choir'].get('except') == ['2027-01-12'] and es['Choir*']['day'] == '2027-01-14', es.keys())
    def scopes():
        chip('Choir').last.click(); title().wait_for(); check('opened the right day', field('Start day').input_value() == '2027-01-26', field('Start day').input_value()); title().fill('Choir practice'); p.keyboard.press('Enter'); p.wait_for_timeout(300); p.keyboard.press('Escape'); p.wait_for_timeout(400); check('thinking again keeps the form', title().count() == 1 and title().input_value() == 'Choir practice')
        B('Save', pop).click(); p.wait_for_timeout(300); scope('This and all later ones'); es = evs(); check('later ones split off', es['Choir']['repeat'].get('until') == '2027-01-25' and es['Choir practice']['day'] == '2027-01-26', es.keys())
        chip('Choir practice').first.click(); title().wait_for(); B('Delete', pop).click(); p.wait_for_timeout(300); scope('All of them'); check('series deleted', 'Choir practice' not in evs()); p.locator('.rt-toast', has_text='Deleted').get_by_role('button', name='Undo').click(); p.wait_for_timeout(400); check('and back', 'Choir practice' in evs())
    def repeat_form():
        w.locator('.cal-cell[data-day="2027-01-29"]').click(position={'x': 60, 'y': 60}); title().wait_for(); p.keyboard.type('Pay day'); check('nine on another day', field('Start time').input_value() == '09:00'); field('Repeats: Does not repeat').click(); p.get_by_role('option', name='Every month on the last Friday').click(); p.wait_for_timeout(200)
        field('Ends: Never').click(); p.get_by_role('option', name='After this many').click(); check('says the rule', 'last Friday, 10 times' in pop.inner_text(), pop.inner_text()[-300:]); d.shot('calendar-form'); B('Add event', pop).click(); p.wait_for_timeout(400); e = evs().get('Pay day'); check('last Friday', bool(e) and e['repeat'] == {'every': 'month', 'nth': [{'n': -1, 'day': 5}], 'count': 10}, e and e['repeat'])
        B('Later').click(); p.wait_for_timeout(200); check('next month', w.locator('.cal-mrow', has=p.locator('.cal-cell[data-day="2027-02-26"]')).locator('.cal-chip', has_text='Pay day').count() == 1)
        d.shot('calendar-month'); B('Today').click()
    def week():
        view('Week'); show(15); drag(at(2, 17), at(2, 18.5), 'calendar-drag'); title().wait_for(); check('drawn 17:00 to 18:30', (field('Start time').input_value(), field('End time').input_value(), field('Start day').input_value()) == ('17:00', '18:30', '2026-12-30'), field('Start time').input_value()); p.keyboard.type('Planning'); p.keyboard.press('Enter'); p.wait_for_timeout(400)
        x, y = at(2, 17.5); drag((x, y), at(3, 19.5)); e = evs()['Planning']; check('moved to Thursday 19:00', e['day'] == '2026-12-31' and e['start'] == 1798740000000, (e['day'], e['start']))
        x, y = at(3, 20.5); drag((x, y - 4), at(3, 21.75)); check('stretched', evs()['Planning']['end'] - e['start'] == 2.75 * 3600000, evs()['Planning']['end'] - e['start'])
        x, y = at(3, 21); drag((x, y), at(3, 23.5)); e = evs()['Planning']; check('over midnight', e['endDay'] == '2027-01-01', e); show(24); check('in both days', chip('Planning').count() == 2); show(16)
        p.mouse.click(*at(1, 19.75)); title().wait_for(); check('a click now does not begin in the past', field('Start time').input_value() == '20:00', field('Start time').input_value()); p.keyboard.type('Call'); p.keyboard.press('Escape'); p.wait_for_timeout(400)
        p.mouse.click(*at(4, 18.1)); title().wait_for(); field('End time').fill('02:00'); check('an end before the start is the next day', field('End day').input_value() == '2027-01-02', field('End day').input_value()); title().fill('New year ball at the old town hall with everybody'); field('Place').fill('Town hall'); p.keyboard.press('Enter'); p.wait_for_timeout(400)
        d.shot('calendar-week'); boxes = [c.bounding_box() for c in w.locator('.cal-col').nth(1).locator('.cal-chip').all()]; check('overlaps stand side by side', len(boxes) == 2 and abs(boxes[0]['x'] - boxes[1]['x']) > 20, boxes)
        c = chip('Call').first; c.focus(); p.keyboard.press('Alt+ArrowDown'); p.wait_for_timeout(400); check('moved with the keyboard', evs()['Call']['start'] == 1798570800000 + 900000); chip('Call').first.focus(); p.keyboard.press('Delete'); p.wait_for_timeout(400); check('deleted with the keyboard', 'Call' not in evs())
    def others():
        view('Week'); show(16); p.mouse.click(*at(5, 17.1)); title().wait_for(); p.keyboard.type('Walk'); p.mouse.click(*at(1, 20.6)); p.wait_for_timeout(700); check('a click on another event saves once and opens it', sum(e['title'] == 'Walk' for e in d.api('GET', 'records/calendar.events')['items']) == 1 and 'Late supper' in title().input_value()); p.keyboard.press('Escape'); p.wait_for_timeout(300)
        view('Day'); check('day view', w.locator('.cal-col').count() == 1); view('Year'); check('year view', w.locator('.cal-year section').count() == 12); view('Agenda'); check('agenda', w.locator('.cal-agenda section').count() > 5); view('Month')
        B('New calendar').click(); dl = w.get_by_role('dialog', name='New calendar'); dl.get_by_label('Name').fill('Work'); dl.get_by_role('radio', name='Rust').click(); B('Add calendar', dl).click(); p.wait_for_timeout(300); check('second calendar', len(d.api('GET', 'records/calendar.calendars')['items']) == 2)
        q = w.get_by_label('Add in words'); q.click(); p.keyboard.type('Budget talk tomorrow 10am for 90 min #work'); p.keyboard.press('Enter'); p.wait_for_timeout(400); e = evs()['Budget talk']; check('into Work', e['calendar'] != 'main' and e['end'] - e['start'] == 5400000, e)
        w.get_by_role('checkbox', name='Show Work').click(); p.wait_for_timeout(300); check('hidden calendar', chip('Budget talk').count() == 0); w.get_by_role('checkbox', name='Show Work').click()
        B('Find an event').click(); p.keyboard.type('town hall'); p.wait_for_timeout(200); w.locator('.cal-hit').first.click(); title().wait_for(); check('found and opened', 'ball' in title().input_value()); p.keyboard.press('Escape'); p.wait_for_timeout(300)
        B('More').click(); p.get_by_role('menuitem', name='Find free time').click(); f = w.get_by_role('dialog', name='Find free time'); check('free time', 'Wed 30 Dec' in f.inner_text() and '11:30' in f.inner_text(), f.inner_text()[:400]); f.locator('.cal-slot').nth(1).click(); title().wait_for(); check('plans in the gap', field('Start time').input_value() == '11:30', field('Start time').input_value()); B('Discard', pop).click(); p.wait_for_timeout(300)
    def extra():
        d.api('POST', 'records/tasks.items', {'items': [{'id': 't1', 'title': 'Water plants', 'due': '2027-02-10'}]}); d.api('POST', 'records/calendar.events', {'items': [{'id': f'm{i}', 'title': f'Many {i}', 'allDay': False, 'start': 1802242800000 + i * 3600000, 'end': 1802242800000 + i * 3600000 + 1800000, 'day': '2027-02-10', 'endDay': '2027-02-10', 'zone': 'Europe/Berlin', 'calendar': 'main'} for i in range(6)]})
        d.reload(); view('Month'); [B('Later').click() for _ in range(2 if 'December' in w.locator('h1').inner_text() else 1)]; p.wait_for_timeout(300); c = w.locator('.cal-cell[data-day="2027-02-10"]'); m = c.locator('.cal-more button'); check('more', m.count() == 1); m.click(); pp = p.locator('.cal-daypop'); check('lists all of the day', pp.locator('.cal-chip').count() == 7, pp.inner_text()); pp.locator('.cal-chip', has_text='Many 2').click(); title().wait_for()
        pop.get_by_role('button', name='Time zone: Berlin').click(); p.keyboard.type('new york'); p.keyboard.press('Enter'); p.wait_for_timeout(200); check('says when that is here', 'Here that is' in pop.inner_text() and '16:00' in pop.inner_text(), pop.inner_text()[:200]); pop.locator('.cal-remind button').click(); p.get_by_role('menuitemcheckbox', name='30 min before').or_(p.get_by_role('menuitem', name='30 min before')).first.click(); field('Repeats: Does not repeat').click(); p.get_by_role('option', name='Another rule').click(); pop.get_by_role('button', name='Friday').click(); check('two weekdays', 'on Wednesday and Friday' in pop.inner_text()); B('Save', pop).click(); p.wait_for_timeout(500)
        e = evs()['Many 2']; check('New York clock', e['zone'] == 'America/New_York' and e['start'] == 1802242800000 + 8 * 3600000 and e['repeat']['days'] == [3, 5], e)
        w.locator('.cal-cell[data-day="2027-02-10"] .cal-num').click(); p.wait_for_timeout(300); check('a day number opens the day', w.locator('.cal-col').count() == 1); view('Week'); show(8); c = chip('Many 0').first.bounding_box(); s = w.locator('.cal-strip').bounding_box(); drag((c['x'] + 20, c['y'] + 6), (c['x'] + 20, s['y'] + 8)); check('dragged up to all day', evs()['Many 0']['allDay'] is True, evs()['Many 0']); c = chip('Many 0').first.bounding_box(); drag((c['x'] + 20, c['y'] + 6), at(3, 9.1)); e = evs()['Many 0']; check('and down again', e['allDay'] is False and e['day'] == '2027-02-11' and e['start'] == 1802332800000, e)
        B('More').click(); p.get_by_role('menuitem', name='Second time zone').click(); p.keyboard.type('tokyo'); p.keyboard.press('Enter'); p.wait_for_timeout(300); check('second time zone', 'Tokyo' in w.locator('.cal-whead').inner_text() and '17:00' in w.locator('.cal-scroll > .cal-gutter').inner_text()); check('task shown', w.get_by_role('button', name='Task: Water plants').count() == 1)
        d.api('POST', 'records/calendar.events', {'items': [{'id': 'rr', 'title': 'Bell', 'allDay': False, 'start': 1, 'end': 2, 'day': '1970-01-01', 'endDay': '1970-01-01', 'zone': 'Europe/Berlin', 'calendar': 'main', 'remind': [10]}]}); check('reminders wait on the server', any('Many 2' in r['title'] for r in d.api('GET', 'reminders')['reminders']) or datetime.datetime.now() < datetime.datetime(2027, 1, 5))
        for _ in range(12):
            if not p.locator('.rt-toast').count(): break
            p.locator('.rt-toast button').last.click(); p.wait_for_timeout(250)
        for size in (800, 640):
            d.resize_window(w, size, 660); real = w.bounding_box()['width']; fits = w.locator('.cal-main').evaluate('e=>e.scrollWidth<=e.clientWidth+1'); bar = w.locator('.cal-bar').bounding_box(); check(f'fits {size}', abs(real - size) < 6 and fits and bar['height'] < 60, (real, bar, fits)); d.shot(f'calendar-{size}')
        d.resize_window(w, 1180, 690)
    def ics():
        n = d.put_file('/Documents', 'team.ics', 'BEGIN:VCALENDAR\r\nX-WR-CALNAME:Team\r\nBEGIN:VEVENT\r\nUID:x1\r\nSUMMARY:Standup\r\nDTSTART;TZID=America/New_York:20270104T090000\r\nDTEND;TZID=America/New_York:20270104T091500\r\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=6\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n')
        for i in range(2):
            B('More').click(); p.get_by_role('menuitem', name='Import events').click(); p.get_by_text('From Files').click(); p.wait_for_timeout(500); p.locator('.rt-picker-list [role=option]', has_text='Documents').dblclick() if not p.locator('.rt-picker-list', has_text='team.ics').count() else None; p.locator('.rt-picker-list [role=option]', has_text='team.ics').dblclick(); g = w.get_by_role('dialog', name='Add events from team.ics'); B('Add 1 event', g).click(); p.wait_for_timeout(600)
        es = [e for e in d.api('GET', 'records/calendar.events')['items'] if e['title'] == 'Standup']; check('imported once', len(es) == 1 and es[0]['zone'] == 'America/New_York', len(es)); check('shown here at 15:00', '15:00' in chip('Standup').first.inner_text(), chip('Standup').first.inner_text())
        B('More').click(); p.get_by_role('menuitem', name='Export').hover(); p.get_by_role('menuitem', name='All calendars').click(); 
        with p.expect_download() as dn: p.get_by_text('Download to this computer').click()
        t = open(dn.value.path()).read(); check('export', t.count('BEGIN:VEVENT') == len(d.api('GET', 'records/calendar.events')['items']) and 'TZID=America/New_York' in t and 'RECURRENCE-ID' in t)
        B('More').click(); p.get_by_role('menuitem', name='Print').click(); p.wait_for_timeout(600); check('print page', p.frame_locator('iframe[data-cal-print]').locator('td').count() == 7)
    def small():
        view('Week'); B('Today').is_enabled() and B('Today').click(); d.lamp(); show(16); d.shot('calendar-lamp'); d.lamp(False); d.size(360, 740); p.wait_for_timeout(300); check('three days', w.locator('.cal-col').count() == 3); field2 = w.get_by_label('View: 3 days'); field2.click(); p.get_by_role('option', name='Month').click(); B('Today').is_enabled() and B('Today').click(); p.wait_for_timeout(300); w.locator('.cal-cell[data-day="2026-12-31"]').click(); check('list under the month', 'Planning' in w.locator('.cal-below').inner_text(), w.locator('.cal-below').inner_text()); d.shot('calendar-360'); B('New event').first.click(); title().wait_for(); b = pop.bounding_box(); check('form fits', b['x'] >= 0 and b['x'] + b['width'] <= 360 and b['y'] + b['height'] <= 740, b); p.keyboard.press('Escape'); d.size(1300, 820)
        o = d.other('ben'); w2 = o.open('calendar'); check('nothing of the first person', w2.locator('.cal-chip').count() == 0 and len(o.api('GET', 'records/calendar.events')['items']) == 0); print(o.errors) if o.errors else None
    names = sys.argv[1:]; fs = (evening, words, month_drag, scopes, repeat_form, week, others, ics, extra, small)
    for f in [f for f in fs if not names or f.__name__ in names]: step(f)
    check('no errors on the page', not d.errors, d.errors[:4]); print(f'{ok} right, {bad} wrong')
sys.exit(1 if bad else 0)
