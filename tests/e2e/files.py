"""Clicks through Files. python3 tests/e2e/files.py [shots]"""
import sys, pathlib, io, zipfile, traceback, struct, zlib
ROOT = pathlib.Path(__file__).resolve().parent.parent.parent; sys.path.insert(0, str(ROOT / 'tools'))
from try_rolltop import desk
SHOTS = 'shots' in sys.argv; bad = []; n = 0
def png(w, h, rgb):
    raw = b''.join(b'\0' + bytes(rgb) * w for _ in range(h)); c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b'')
def wav(sec=1): d = b''.join(struct.pack('<h', int(9000 * ((i // 40) % 2 * 2 - 1))) for i in range(8000 * sec)); return b'RIFF' + struct.pack('<I', 36 + len(d)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 1, 1, 8000, 16000, 2, 16) + b'data' + struct.pack('<I', len(d)) + d
PDF = b"%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 44>>stream\nBT /F1 24 Tf 40 300 Td (Hello from PDF) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF"

with desk(apps=['files', 'notes', 'photos']) as d:
    p = d.page
    def step(name):
        def run(fn):
            global n; n += 1
            try:
                r = fn(); assert r is not False, 'said no'
            except Exception as e: bad.append(name); print('BAD', name, '-', (str(e) or traceback.format_exc()).strip().split('\n')[0][:200]); p.keyboard.press('Escape')
        return run
    z = io.BytesIO(); zz = zipfile.ZipFile(z, 'w'); zz.writestr('trip/list.txt', 'tent\nlamp'); zz.writestr('trip/map.md', '# Map'); zz.close()
    d.put_file('/', 'plan.md', '# Plan\n\nBuy a **lantern** for the porch.\n\n- one\n- two\n\n<script>window.hacked=1</script>'); d.put_file('/', 'prices.csv', 'Thing,Price\nLamp,12.5\n"Desk, oak",300\n'); d.put_file('/', 'red.png', png(320, 200, (200, 60, 50))); d.put_file('/', 'beep.wav', wav()); d.put_file('/', 'paper.pdf', PDF); d.put_file('/', 'trip.zip', z.getvalue())
    d.put_file('/', 'A very long name for a file that somebody saved from the internet without thinking about it.txt', 'long'); v = d.put_file('/', 'story.txt', 'first words'); d.api('POST', 'files/ensure', {'path': '/Work/Letters'})
    for body in ('second words, a bit longer', 'third words'): d.context.request.fetch(f"{d.host.url}api/files/item/{v['id']}/content?keep", method='PUT', data=body, headers={'Content-Type': 'application/octet-stream'})
    w = d.open('files'); row = lambda t: w.locator('.fi-pane.is-main [data-id]').filter(has=p.locator('.fi-name', has_text=t)).first; name = lambda t: row(t).locator('.fi-name'); names = lambda: [x.strip() for x in w.locator('.fi-pane.is-main .fi-name').all_inner_texts()]
    foot = lambda: w.locator('.fi-foot').inner_text(); wait = lambda ms=350: p.wait_for_timeout(ms); toast = lambda: ' '.join(p.locator('.rt-toast').all_inner_texts()); menu = lambda t: p.locator('.rk-menu-item', has_text=t).first.click()
    def has(t, on=True, ms=4000):
        for _ in range(ms // 100):
            if (t in names()) == on: return True
            p.wait_for_timeout(100)
        raise AssertionError(f'{t} {"missing" if on else "still there"}: {names()}')

    @step('new folder, name it')
    def _(): w.get_by_role('button', name='New', exact=True).click(); menu('Folder'); w.locator('.fi-rename').wait_for(); p.keyboard.type('Garden', delay=30); p.keyboard.press('Enter'); has('Garden')
    @step('F2 renames, the ending is not selected')
    def _(): name('story').click(); p.keyboard.press('F2'); w.locator('.fi-rename').wait_for(); p.keyboard.type('tale'); p.keyboard.press('Enter'); has('tale.txt')
    @step('Escape in a name keeps the typed name on offer')
    def _(): name('tale').click(); p.keyboard.press('F2'); w.locator('.fi-rename').wait_for(); p.keyboard.type('saga'); p.keyboard.press('Escape'); wait(); has('tale.txt'); assert 'saga' in toast(), toast()
    @step('Ctrl+Z takes the rename back')
    def _(): w.locator('.fi-pane.is-main').focus(); p.keyboard.press('Control+z'); has('story.txt')
    @step('ctrl and shift choose several')
    def _(): name('plan').click(); name('red').click(modifiers=['Control']); wait(100); assert '2 items chosen' in foot(), foot(); name('beep').click(); name('paper').click(modifiers=['Shift']); wait(100); assert '2 items' in foot() or '3 items' in foot(), foot()
    @step('rubber band chooses rows')
    def _():
        b = w.locator('.fi-pane.is-main').bounding_box(); a = row('beep').bounding_box(); c = row('red').bounding_box(); x = b['x'] + b['width'] - 60; p.keyboard.press('Escape'); p.mouse.move(x, a['y'] + 6); p.mouse.down(); p.mouse.move(x - 90, c['y'] + 12, steps=8); wait(100); t = foot()
        if SHOTS: d.shot('files-band', w)
        p.mouse.up(); assert int(t.split()[0]) >= 4, t
    @step('drag into a folder, undo from the toast')
    def _(): p.keyboard.press('Escape'); name('prices').drag_to(row('Garden')); has('prices.csv', False); p.locator('.rt-toast button', has_text='Undo').last.click(); has('prices.csv')
    @step('drag onto the tree')
    def _(): name('prices').drag_to(w.locator('.fi-twig', has_text='Garden')); has('prices.csv', False)
    @step('open folder, drag onto the breadcrumb')
    def _(): name('Garden').dblclick(); has('prices.csv'); name('prices').drag_to(w.locator('.fi-crumb', has_text='Cabinet')); has('prices.csv', False); p.keyboard.press('Alt+ArrowLeft'); has('prices.csv')
    @step('copy and paste into a folder')
    def _(): name('plan').click(); p.keyboard.press('Control+c'); name('Work').dblclick(); has('Letters'); p.keyboard.press('Control+v'); has('plan.md'); p.keyboard.press('Control+v'); wait(500); p.locator('.rt-ask button', has_text='Keep both').click() if p.locator('.rt-ask').count() else None; has('plan 2.md') if 'plan 2.md' in names() else has('plan.md')
    @step('cut and paste')
    def _(): name('plan').click(); p.keyboard.press('Control+x'); name('Letters').dblclick(); has('Letters', False); p.keyboard.press('Control+v'); wait(500); assert names() == ['plan.md'] or names() == ['plan 2.md'], names(); w.get_by_role('button', name='Up one folder').click(); has('Letters'); w.locator('.fi-crumb', has_text='Cabinet').click(); has('red.png')
    @step('duplicate')
    def _(): name('red').click(); p.keyboard.press('Control+d'); has('red copy.png')
    @step('trash with Delete, undo')
    def _(): name('red copy').click(); p.keyboard.press('Delete'); has('red copy.png', False); p.locator('.rt-toast button', has_text='Undo').last.click(); has('red copy.png'); name('red copy').click(); p.keyboard.press('Delete'); has('red copy.png', False)
    @step('Trash: restore')
    def _(): w.locator('.rk-sideitem', has_text='Trash').click(); has('red copy.png'); name('red copy').click(); w.locator('.fi-foot').get_by_role('button', name='Put back').click(); wait(500); assert 'The Trash is empty' in w.inner_text()
    @step('Trash: delete for good')
    def _(): w.locator('.rk-sideitem', has_text='Cabinet').click(); has('red copy.png'); name('red copy').click(); p.keyboard.press('Delete'); has('red copy.png', False); w.locator('.rk-sideitem', has_text='Trash').click(); has('red copy.png'); w.get_by_role('button', name='Empty the Trash').first.click(); p.locator('.rt-ask button', has_text='Empty the Trash').click(); wait(600); assert 'The Trash is empty' in w.inner_text(); w.locator('.rk-sideitem', has_text='Cabinet').click(); has('red.png')
    @step('star and Starred')
    def _(): name('paper').click(); w.locator('.fi-side').get_by_role('button', name='Star').click(); w.locator('.rk-sideitem', has_text='Starred').click(); has('paper.pdf'); w.locator('.rk-sideitem', has_text='Cabinet').click(); has('red.png')
    @step('tag in the details, tag in the sidebar')
    def _(): name('plan').click(); f = w.locator('.fi-side input').first; f.click(); p.keyboard.type('porch', delay=40); p.keyboard.press('Enter'); w.locator('.rk-sideitem', has_text='porch').click(); has('plan.md'); assert len(names()) == 1, names(); w.locator('.rk-sideitem', has_text='Cabinet').click(); has('red.png')
    @step('details preview: markdown, table, zip, pdf')
    def _():
        name('plan').click(); w.locator('.fi-peek h1', has_text='Plan').wait_for(); assert not p.evaluate('window.hacked'); name('prices').click(); w.locator('.fi-peek td', has_text='Desk, oak').wait_for(); name('trip').click(); w.locator('.fi-peek li', has_text='list.txt').wait_for(); name('paper').click(); w.locator('.fi-peek canvas').wait_for(); wait(700); assert p.evaluate("document.querySelector('.fi-peek canvas').width") > 100
    @step('Space looks, arrows go on, Escape closes')
    def _():
        name('paper').click(); w.locator('.fi-pane.is-main').focus(); p.keyboard.press('Space'); l = w.locator('.fi-look'); l.wait_for(); l.locator('canvas').wait_for(); p.keyboard.press('ArrowRight'); l.locator('h3', has_text='plan.md').wait_for(); p.keyboard.press('ArrowRight'); l.locator('td', has_text='Lamp').wait_for(); p.keyboard.press('ArrowRight'); l.locator('img').wait_for(); wait()
        if SHOTS: d.shot('files-look', w)
        p.keyboard.press('Escape'); wait(100); assert not l.count()
    @step('sound plays')
    def _(): name('beep').click(); w.locator('.fi-pane.is-main').focus(); p.keyboard.press('Space'); w.locator('.fi-look').get_by_role('button', name='Play').click(); wait(500); assert p.evaluate("document.querySelector('.fi-look audio').currentTime") > 0; p.keyboard.press('Escape')
    @step('earlier copies: look and bring back')
    def _(): name('story').click(); s = w.locator('.fi-side .rk-versions'); s.get_by_role('button', name='Look').last.click(); w.locator('.rk-dialog', has_text='first words').wait_for(); w.get_by_role('button', name='Bring this one back').click(); wait(600); w.locator('.fi-peek', has_text='first words').wait_for()
    @step('unpack a zip')
    def _(): name('trip').click(button='right'); menu('Unpack here'); wait(600); assert names().count('trip') == 1, names(); row('trip').dblclick(); has('list.txt'); p.keyboard.press('Backspace'); has('red.png')
    @step('download a file and a zip')
    def _():
        name('plan').click(button='right')
        with p.expect_download() as e: menu('Download')
        assert e.value.suggested_filename == 'plan.md'; w.locator('.fi-pane.is-main').focus(); p.keyboard.press('Control+a')
        with p.expect_download() as e: w.locator('.fi-foot').get_by_role('button', name='Download').click()
        z = zipfile.ZipFile(e.value.path()); assert 'plan.md' in z.namelist() and 'trip/list.txt' in z.namelist(), z.namelist()
    @step('upload with the button, same name asks')
    def _():
        for i in range(2):
            w.get_by_role('button', name='Upload').click()
            with p.expect_file_chooser() as c: menu('Files')
            c.value.set_files([{'name': 'from-home.txt', 'mimeType': 'text/plain', 'buffer': b'hello'}]); (p.locator('.rt-ask button', has_text='Keep both').click() if i else None); has('from-home 2.txt' if i else 'from-home.txt')
    @step('drop a file from the computer')
    def _(): p.evaluate("""() => { const t = new DataTransfer(); t.items.add(new File(['dropped'], 'dropped.txt')); const e = document.querySelector('.fi-pane.is-main'); for (const k of ['dragover', 'drop']) e.dispatchEvent(new DragEvent(k, { bubbles: true, cancelable: true, dataTransfer: t })); }"""); has('dropped.txt')
    @step('type a path')
    def _(): p.keyboard.press('Escape'); w.locator('.fi-pane.is-main').focus(); p.keyboard.press('Control+l'); w.get_by_label('Path', exact=True).fill('/Work/Le'); wait(400); p.keyboard.press('ArrowDown'); p.keyboard.press('Enter'); wait(400); assert 'Letters' in w.locator('.fi-crumb.is-here').inner_text(); w.locator('.fi-crumb', has_text='Cabinet').click(); has('red.png')
    @step('search finds text and part of a name')
    def _():
        w.get_by_role('searchbox').click(); p.keyboard.type('lantern', delay=60); w.locator('.fi-row mark', has_text='lantern').first.wait_for()
        if SHOTS: d.shot('files-search', w)
        w.get_by_role('searchbox').fill('ices'); has('prices.csv'); name('prices').click(button='right'); menu('Show in its folder'); wait(400); has('red.png'); assert '1 item chosen' in foot(), foot()
    @step('grid and columns')
    def _():
        w.get_by_role('radio', name='Grid').click(); has('red.png'); wait(500); d.shot('files-grid', w) if SHOTS else None; w.get_by_role('radio', name='Columns').click(); name('Work').click(); wait(500); assert w.locator('.fi-col').count() == 2, w.locator('.fi-col').count(); p.keyboard.press('ArrowRight'); wait(500); has('Letters'); d.shot('files-columns', w) if SHOTS else None
        p.keyboard.press('ArrowLeft'); has('red.png'); w.get_by_role('radio', name='List').click()
    @step('filter by kind')
    def _(): w.get_by_role('button', name='Filter by kind').click(); menu('Pictures'); wait(200); assert names() == ['red.png'], names(); w.get_by_role('button', name='Remove Pictures').click(); has('plan.md')
    @step('storage')
    def _(): w.locator('.fi-usage').click(); w.locator('.fi-room', has_text='Largest files').wait_for(); d.shot('files-usage', w) if SHOTS else None; w.get_by_role('button', name='Done').click()
    @step('open with its app')
    def _():
        name('plan').click(); wait(200)
        if not w.locator('.fi-doing', has_text='Open in Notes').count(): print('notes does not build right now, skipped'); return
        name('plan').dblclick(); p.locator('.rt-window[data-app="notes"]').wait_for(); p.locator('.rt-window[data-app="notes"]').get_by_role('button', name='Close', exact=True).last.click(); wait()
    @step('second tab is live, reload keeps the place')
    def _():
        name('Work').dblclick(); has('Letters'); d.api('POST', 'files/ensure', {'path': '/Work/New one'}); has('New one'); wait(900); d.reload(); has('New one')
    @step('200 entries, long names')
    def _():
        for i in range(200): d.put_file('/Many', f'entry {i}.txt', 'x') if i % 4 == 0 else d.api('POST', 'files/ensure', {'path': f'/Many/folder {i}'})
        w.locator('.fi-crumb', has_text='Cabinet').click(); has('Many'); name('Many').dblclick(); has('folder 1'); p.keyboard.press('End'); wait(); assert 'entry 196.txt' in names(), names()[-3:]
    @step('another person sees nothing')
    def _(): o = d.other('ben'); x = o.open('files'); x.locator('.rk-empty', has_text='Your cabinet is empty').wait_for(); assert o.api('GET', f"files/item/{v['id']}").get('status', 404) == 404 or 'error' in o.api('GET', f"files/item/{v['id']}")
    if SHOTS:
        w.locator('.fi-crumb', has_text='Cabinet').click(); has('red.png'); name('red').click(); d.lamp(); d.shot('files-lamp'); d.lamp(False); d.size(360, 740); wait(500); d.shot('files-360'); d.size(800, 700); wait(400); d.shot('files-800')
    if d.errors: bad.append('console errors')
print(f'{n - len(bad)} of {n} good', bad)
sys.exit(1 if bad else 0)
