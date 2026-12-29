"""Engine room: python3 tests/e2e/monitor.py"""
import pathlib, sys, time
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
bad = []
def check(name, ok, more=''):
    print('ok  ' if ok else 'FAIL', name, '' if ok else more); ok or bad.append(name)
with desk(apps=['monitor', 'settings', 'files'], user='ana') as d:
    p = d.page; d.put_file('/', 'a.txt', 'x' * 5000); d.open('files'); m = d.open('monitor'); m.locator('.mo-gauge').first.wait_for(); tab = lambda n: m.get_by_role('tab', name=n).click()
    p.wait_for_timeout(16000); check('four gauges with values', all(x.strip() for x in m.locator('.mo-gauge output').all_inner_texts()) and m.locator('.mo-gauge').count() == 4, str(m.locator('.mo-gauge output').all_inner_texts()))
    r = d.api('GET', 'monitor'); pid = [int(x) for x in __import__('subprocess').run(['pgrep', '-f', 'server/main.js'], capture_output=True, text=True).stdout.split()]; rss = [int(l.split()[1]) * 1024 for q in pid for l in open(f'/proc/{q}/status') if l.startswith('VmRSS')]; check('memory is true', any(abs(x - r['server']['memory']) < 3e7 for x in rss), f"{r['server']['memory']} {rss}")
    check('your files', '5.0 kB' in m.locator('.mo-facts').inner_text() and '1 file' in m.locator('.mo-facts').inner_text(), m.locator('.mo-facts').inner_text()); b = m.locator('.mo-plot').first.bounding_box(); p.mouse.move(b['x'] + b['width'] - 6, b['y'] + 30); p.wait_for_timeout(200); check('reading a moment', m.locator('.mo-cross').count() == 1); d.shot('monitor-day')
    m.get_by_role('button', name='see what takes room').click(); p.locator('.rt-window[data-app=settings] .set-room').wait_for(); check('leads to Storage', True); p.locator('.rt-hole[data-app=monitor]').click()
    tab('Windows'); check('three windows', m.locator('.mo-list li').count() == 3); m.locator('.mo-list li', has_text='Files').get_by_role('button', name='Close').click(); p.wait_for_timeout(300); check('close one from here', p.locator('.rt-window[data-app=files]').count() == 0)
    m.get_by_role('button', name='Close all others').click(); p.get_by_role('button', name='Close them').click(); p.wait_for_timeout(300); check('close the others', p.locator('.rt-window').count() == 1)
    o = d.other('ana', new=False); p.bring_to_front(); d.reload(); m = p.locator('.rt-window[data-app=monitor]'); check('same tab after a reload', m.get_by_role('tab', name='Windows').get_attribute('aria-selected') == 'true'); tab('Signed in'); check('two sessions with open pages', m.locator('.mo-list li').count() == 2 and m.get_by_text('1 page open').count() == 2, m.locator('.mo-body').inner_text())
    m.get_by_role('button', name='Sign out').click(); p.get_by_role('button', name='Sign it out').click(); o.page.locator('.rt-plate').wait_for(); check('the other one is signed out', True)
    d.api('PUT', 'reminders/t1', {'at': int(time.time() * 1000) + 3600000, 'title': 'Water the fern', 'app': 'files'}); d.reload(); tab('Reminders'); m.get_by_text('Water the fern').wait_for(); m.get_by_role('button', name='Cancel Water the fern').click(); m.get_by_text('No reminders are waiting').wait_for(); p.get_by_role('button', name='Undo').click(); m.get_by_text('Water the fern').wait_for(); check('cancel a reminder and take it back', True)
    tab('Errors'); check('no errors is said', m.get_by_text('Nothing went wrong').count() == 1); p.evaluate("setTimeout(() => { throw new Error('Test of the error list'); })"); m.get_by_text('Test of the error list').wait_for(); check('an error shows up', True); m.get_by_role('button', name='Clear the list').click(); check('and can be cleared', m.get_by_text('Nothing went wrong').count() == 1)
    tab('Gauges'); d.size(360, 700); d.lamp(); d.shot('monitor-360-lamp'); check('nothing sticks out at 360', p.evaluate("(() => { const e = document.querySelector('.mo-body'); return e.scrollWidth <= e.clientWidth + 1; })()")); left = [e for e in d.errors if 'Test of the error list' not in e]; check('no errors', not left, str(left[:3]))
print(f'{len(bad)} failed: {bad}' if bad else 'All fine'); sys.exit(1 if bad else 0)
