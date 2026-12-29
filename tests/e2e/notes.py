"""Notes, tried with real clicks and keys. python3 tests/e2e/notes.py [part ...]"""
import base64, pathlib, re, struct, sys, tempfile, zlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2] / 'tools'))
from try_rolltop import desk
bad = []; only = set(sys.argv[1:])
def png(w=240, h=140, rgb=(160, 69, 38)):
    raw = b''.join(b'\0' + bytes(rgb) * w for _ in range(h)); c = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
    return b'\x89PNG\r\n\x1a\n' + c(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + c(b'IDAT', zlib.compress(raw)) + c(b'IEND', b'')
def ok(name, cond, extra=''):
    print(('ok    ' if cond else 'WRONG ') + name + ('' if cond else f'   {extra}')); cond or bad.append(name)
def run(d):
    p = d.page; k = p.keyboard
    def text(path): r = d.context.request.get(f'{d.host.url}api/files/path?path={path}'); n = r.json().get('node') if r.ok else None; return None if not n else d.context.request.get(f"{d.host.url}api/files/item/{n['id']}/content").text()
    def wait(f, ms=6000):
        for _ in range(ms // 100):
            if f(): return True
            p.wait_for_timeout(100)
        return False
    w = d.open('notes'); ed = w.locator('.nt-sheet .cm-content'); name = w.get_by_label('Name of the note')
    w.get_by_text('Nothing written yet').wait_for(); ok('empty start', True); row = lambda t: w.locator('.nt-row').filter(has=p.locator('b', has_text=re.compile('^' + re.escape(t)))).first
    w.get_by_role('button', name='New note').last.click(); name.wait_for(); p.wait_for_timeout(300)
    k.type('Garden plan', delay=60); k.press('Enter')
    k.type('# Beds', delay=20); k.press('Enter'); k.type('Plant **tomatoes** and *basil* near the [[Compost heap]]. #garden', delay=25); k.press('Enter')
    k.type('- first', delay=20); k.press('Enter'); k.type('second', delay=20); k.press('Enter'); k.press('Tab'); k.type('inner', delay=20); k.press('Enter'); k.press('Enter'); k.press('Enter')
    k.type('- [ ] water', delay=20); k.press('Enter'); k.type('weed', delay=20); k.press('Enter'); k.press('Enter'); p.wait_for_timeout(1500)
    t = text('/Notes/Garden plan.md') or ''; ok('typed text is saved under its name', '- first\n- second\n  - inner\n' in t and '- [ ] water\n- [ ] weed' in t and '[[Compost heap]]' in t, repr(t))
    ok('marks hide, headings show', w.locator('.md-h1').count() == 1 and w.locator('.md-strong').inner_text() == 'tomatoes', w.locator('.md-strong').all_inner_texts())
    w.locator('.md-tick').first.click(); ok('tick a box', wait(lambda: '- [x] water' in (text('/Notes/Garden plan.md') or '')))
    w.locator('.md-link.is-new').click(); p.wait_for_timeout(900); ok('a link to a missing note makes it', name.input_value() == 'Compost heap', name.input_value())
    k.type('Turn it every month. The garden plan says where.', delay=15); p.wait_for_timeout(1300)
    ok('linked from', w.locator('.nt-backs').get_by_role('button', name='Garden plan', exact=True).is_visible())
    w.locator('.nt-backs .nt-line').first.click(); p.wait_for_timeout(500); ok('a line in Linked from opens the place', name.input_value() == 'Garden plan')
    w.get_by_text('Named without a link').click(); w.get_by_role('button', name='Link it').click(); ok('link an unlinked mention', wait(lambda: '[[Garden plan|garden plan]]' in (text('/Notes/Compost heap.md') or '')), text('/Notes/Compost heap.md'))
    # completion, rename with links
    ed.click(); k.press('Control+End'); k.type('See [[comp', delay=60); p.wait_for_timeout(350); d.shot('notes-complete'); k.press('Enter'); k.type(' too', delay=20); ok('completion of [[', wait(lambda: 'See [[Compost heap]] too' in (text('/Notes/Garden plan.md') or '')), text('/Notes/Garden plan.md'))
    row('Compost heap').click(); p.wait_for_timeout(500); name.click(); k.press('Control+a'); k.type('Compost', delay=60); k.press('Enter'); ok('rename keeps the links right', wait(lambda: (text('/Notes/Garden plan.md') or '').count('[[Compost]]') == 2), text('/Notes/Garden plan.md'))
    w.get_by_role('button', name='Back', exact=True).click(); p.wait_for_timeout(400); ok('back', name.input_value() == 'Garden plan', name.input_value())
    # slash, table, undo
    ed.click(); k.press('Control+End'); k.press('Enter'); k.type('/tab', delay=70); p.wait_for_timeout(300); k.press('Enter'); p.wait_for_timeout(500)
    w.locator('.cm-table th').first.click(); k.press('Control+a'); k.type('Plant', delay=30); k.press('Tab'); k.press('Control+a'); k.type('Week', delay=30); k.press('Tab'); k.press('Tab'); k.type('Beans', delay=30); k.press('Tab'); k.type('20', delay=30); p.wait_for_timeout(1200)
    t = text('/Notes/Garden plan.md') or ''; ok('type into a table', re.search(r'\| Plant +\| Week +\| Column 3 +\|', t) and re.search(r'\| Beans +\| 20 +\|', t), t[-300:])
    k.press('Escape'); k.type('after the table', delay=15); p.wait_for_timeout(1000); ok('Escape leaves the table', (text('/Notes/Garden plan.md') or '').rstrip().endswith('after the table'), (text('/Notes/Garden plan.md') or '')[-80:])
    for _ in range(3): k.press('Control+z')
    k.press('Control+Shift+Z'); k.press('Control+y'); k.press('Control+y'); p.wait_for_timeout(300); ok('undo and redo', 'after the table' in ed.inner_text())
    # format buttons
    k.press('Control+End'); k.press('Enter'); k.type('make this bold', delay=15); k.press('Shift+Home'); w.get_by_role('button', name='Bold').click(); w.get_by_label('Kind of line').click(); p.get_by_role('option', name='Quote').click(); ok('format buttons', wait(lambda: '> **make this bold**' in (text('/Notes/Garden plan.md') or '')), (text('/Notes/Garden plan.md') or '')[-80:])
    k.press('End'); k.press('Enter'); k.press('Enter')
    # picture from the computer
    f = pathlib.Path(tempfile.mkdtemp()) / 'shed.png'; f.write_bytes(png()); w.get_by_role('button', name='Picture').click()
    with p.expect_file_chooser() as fc: p.get_by_role('menuitem', name='From this computer').click()
    fc.value.set_files(str(f)); ok('picture', wait(lambda: w.locator('.md-figure img').count() == 1 and '](Pictures/shed.png)' in (text('/Notes/Garden plan.md') or '')), text('/Notes/Garden plan.md')); p.wait_for_timeout(500)
    b64 = base64.b64encode(png(90, 60, (76, 106, 44))).decode(); k.press('Control+End')
    p.evaluate("async b => { const f = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'image.png', {type:'image/png'}); const dt = new DataTransfer(); dt.items.add(f); document.querySelector('.nt-sheet .cm-content').dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true})); }", b64); ok('paste a picture', wait(lambda: 'Pictures/Picture%20' in (text('/Notes/Garden plan.md') or '')))
    p.wait_for_timeout(600); w.locator('.nt-scroll').evaluate('e => e.scrollTop = 0'); d.shot('notes-day')
    # search
    s = w.get_by_label('Search notes'); s.click(); k.type('every month', delay=40); p.wait_for_timeout(300); ok('search', w.locator('.nt-row mark').count() == 2 or w.locator('.nt-row mark').count() == 1, w.locator('.nt-side').inner_text()); w.locator('.nt-row').first.click(); p.wait_for_timeout(500); ok('a hit opens the note at the place', name.input_value() == 'Compost' and p.evaluate('getSelection().toString()') in ('every', 'month', 'every month'), p.evaluate('getSelection().toString()')); s.click(); k.press('Escape')
    # today
    w.get_by_role('button', name='Today', exact=True).first.click(); p.wait_for_timeout(900); ok('day note', w.locator('.nt-head h1').inner_text() == 'Today'); k.type('ring the plumber', delay=30); p.wait_for_timeout(1200); day = p.evaluate("(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}` })()"); ok('day note is a file', '- [ ] ring the plumber' in (text(f'/Notes/Days/{day}.md') or ''), text(f'/Notes/Days/{day}.md'))
    # tags, folders
    w.get_by_role('radio', name='Tags').or_(w.get_by_role('button', name='Tags', exact=True)).first.click(); w.locator('.nt-tags button').first.click(); p.wait_for_timeout(300); ok('tag list', w.get_by_text('1 note found').is_visible()); s.click(); k.press('Escape')
    # template
    w.get_by_role('button', name='More for the list').click(); p.get_by_role('menuitem', name='New note from a template').click(); w.get_by_role('option', name='Meeting').click(); w.get_by_role('button', name='New note', exact=True).last.click(); p.get_by_label('Name of the note').last.fill('Kick-off'); k.press('Enter'); ok('template', wait(lambda: '## Decided' in (text('/Notes/Kick-off.md') or '')), text('/Notes/Kick-off.md')); p.wait_for_timeout(400); k.type('Ana', delay=30); p.wait_for_timeout(1100); ok('cursor at the right place of the template', 'People: Ana' in (text('/Notes/Kick-off.md') or ''), text('/Notes/Kick-off.md'))
    # nobody names it
    k.press('Control+Alt+n'); p.wait_for_timeout(700); ed.click(); k.type('Things to ask the landlord', delay=30); k.press('Enter'); k.type('about the roof', delay=30); ok('a note takes its name from the first line', wait(lambda: text('/Notes/Things to ask the landlord.md') is not None), w.locator('.nt-side').inner_text())
    # slow typing over autosaves, reload in the middle
    for ch in ' one two three four five': k.type(ch); p.wait_for_timeout(300)
    d.reload(); w = p.locator('.rt-window[data-app="notes"]').last; ed = w.locator('.nt-sheet .cm-content'); ed.wait_for(); w.locator('.nt-tabs').get_by_text('Notes', exact=True).click(); ok('slow typing and a reload lose nothing', 'about the roof one two three four five' in ed.inner_text(), ed.inner_text()); name = w.get_by_label('Name of the note')
    # pin, move, trash, undo
    w.get_by_role('button', name='Pin', exact=True).click(); p.wait_for_timeout(500); ok('pin', 'Things to ask' in w.locator('.nt-row').first.inner_text())
    row('Kick-off').click(button='right'); p.get_by_role('menuitem', name='Move to Trash').click(); p.wait_for_timeout(500); gone = w.locator('.nt-row', has_text='Kick-off').count() == 0; p.locator('.rt-toast').get_by_role('button', name='Undo').last.click(); p.wait_for_timeout(800); ok('trash and undo', gone and w.locator('.nt-row', has_text='Kick-off').count() == 1)
    # read, details, map
    row('Garden plan').click(); p.wait_for_timeout(400); k.press('Control+e'); p.wait_for_timeout(300); ok('read', w.locator('.nt-read table').count() == 1 and w.locator('.nt-read img').count() == 2 and w.locator('.nt-read h1').inner_text() == 'Beds'); k.press('Control+e')
    if not w.locator('.nt-details').count(): w.get_by_role('button', name='Details', exact=True).click()
    p.wait_for_timeout(300); ok('details', w.locator('.nt-details').get_by_role('button', name='Beds').is_visible()); d.shot('notes-details')
    w.get_by_role('button', name='Map', exact=True).click(); p.wait_for_timeout(1500); ok('map', 'pins' in w.locator('.nt-map-foot').inner_text(), w.locator('.nt-map-foot').inner_text()); d.shot('notes-map'); w.locator('.nt-map canvas').focus(); k.press('ArrowRight'); k.press('Enter'); p.wait_for_timeout(500); ok('map with keys opens a note', w.locator('.nt-map').count() == 0)
    # export, import
    row('Garden plan').click(); p.wait_for_timeout(300); w.get_by_role('button', name='More for this note').click(); p.get_by_role('menuitem', name='Export').hover(); p.wait_for_timeout(250)
    with p.expect_download() as dl: p.get_by_role('menuitem', name='Web page (.html)').click()
    h = pathlib.Path(dl.value.path()).read_text(); ok('export as a web page', '<strong>tomatoes</strong>' in h and 'data:image/png' in h and '<table>' in h)
    m = f.parent / 'From outside.md'; m.write_text('# Old\r\nText with <script>window.hacked=1</script> and [[Garden plan]]\r\n')
    w.get_by_role('button', name='More for the list').click()
    with p.expect_file_chooser() as fc: p.get_by_role('menuitem', name='Bring in files').click()
    fc.value.set_files(str(m)); p.wait_for_timeout(1200); ok('bring in Markdown', name.input_value() == 'From outside'); k.press('Control+e'); p.wait_for_timeout(200); ok('HTML in a note does not run', p.evaluate('window.hacked') is None and '<script>' in w.locator('.nt-read').inner_text()); k.press('Control+e')
    # two windows with the same note
    p2 = d.tab(); w2 = p2.locator('.rt-window[data-app="notes"]').last; w2.locator('.nt-sheet .cm-content').wait_for(); w.locator('.nt-sheet .cm-content').click(); k.press('Control+End'); k.type('from the first tab', delay=20); ok('a second tab follows', (w2.locator('.cm-line', has_text='from the first tab').wait_for() or True)); p2.close()
    # find and replace
    k.press('Control+f'); p.wait_for_timeout(200); k.type('outside', delay=20) if False else k.type('Text', delay=20); k.press('Enter'); w.get_by_label('Replace with').fill('Words'); w.get_by_role('button', name='Replace all').click(); k.press('Escape'); ok('find and replace', 'Words with' in w.locator('.nt-sheet .cm-content').inner_text(), w.locator('.nt-sheet .cm-content').inner_text())
    def find(t):
        box = w.get_by_label('Search notes'); box.click(); box.fill(t); p.wait_for_timeout(300); w.locator('.nt-row').first.click(); p.wait_for_timeout(200)
        if w.locator('.nt-side').is_visible() and p.viewport_size['width'] > 700: box.fill('')
    # folders: make one, drag a note into it; many notes with long names
    w.get_by_role('button', name='More for the list').click(); p.get_by_role('menuitem', name='New folder').click(); k.type('Work', delay=30); k.press('Enter'); p.wait_for_timeout(700)
    w.locator('.nt-leaf', has_text='Kick-off').drag_to(w.locator('.nt-leaf.is-folder', has_text='Work')); ok('drag a note into a folder', wait(lambda: text('/Notes/Work/Kick-off.md') is not None), w.locator('.nt-side').inner_text())
    for i in range(200): d.put_file('/Notes/Work/Archive', f'Meeting about a rather long subject that goes on and on number {i:03}.md', f'# Point {i}\nSee [[Garden plan]] and [[Meeting about a rather long subject that goes on and on number {(i * 7) % 200:03}]] #work/{i % 5}')
    p.wait_for_timeout(1500); w.locator('.nt-tabs').get_by_text('Notes', exact=True).click(); s = w.get_by_label('Search notes'); s.click(); k.type('number 150', delay=30); p.wait_for_timeout(400); ok('search in 200 notes', w.locator('.nt-row').first.inner_text().startswith('Meeting about') and '150' in w.locator('.nt-row').first.inner_text() + w.locator('.nt-found').inner_text() + (w.locator('.nt-row').first.locator('b').inner_text()), w.locator('.nt-found').inner_text()); k.press('Escape')
    w.get_by_role('button', name='Map', exact=True).click(); p.wait_for_timeout(2500); d.shot('notes-map-many'); find('"Garden plan"'); p.wait_for_timeout(600); ok('many backlinks', 'link here' in w.locator('.nt-status').inner_text(), w.locator('.nt-status').inner_text())
    e = d.other('eve'); r = e.api('GET', 'notes/all'); ok('another person sees none of it', r.get('notes') == [] and r.get('home') is None, str(r)[:200])
    # small, lamplight
    find('"Garden plan"'); d.lamp(); w = p.locator('.rt-window[data-app="notes"]').last; w.locator('.nt-sheet .cm-content').wait_for(); p.wait_for_timeout(500); d.shot('notes-lamp'); d.size(360, 740); p.wait_for_timeout(600)
    if w.locator('.nt-details').count(): w.get_by_role('button', name='Close details').click()
    p.wait_for_timeout(200); d.shot('notes-360'); over = w.locator('.nt-page').evaluate('e => e.scrollWidth - e.clientWidth'); ok('nothing sticks out at 360', over <= 1, over)
    w.get_by_role('button', name='Notes', exact=True).first.click(); p.wait_for_timeout(300); find('Compost'); p.wait_for_timeout(500); ok('list at 360', w.get_by_label('Name of the note').input_value() == 'Compost')
    ok('no errors in the console', not d.errors, d.errors)
def more(d):
    p = d.page; k = p.keyboard; w = d.open('notes'); w.get_by_text('Nothing written yet').wait_for(); ed = w.locator('.nt-sheet .cm-content'); name = w.get_by_label('Name of the note')
    file = lambda path: d.api('GET', f'files/path?path={path}').get('node'); text = lambda path: d.context.request.get(f"{d.host.url}api/files/item/{file(path)['id']}/content").text() if file(path) else None
    w.get_by_role('button', name='New note').last.click(); p.wait_for_timeout(500)
    for i, ch in enumerate('A slow name'): k.type(ch); p.wait_for_timeout(1700 if i in (4, 7) else 300)
    ok('a name typed slowly keeps focus and letters', name.input_value() == 'A slow name' and p.evaluate("document.activeElement.getAttribute('aria-label')") == 'Name of the note', name.input_value()); k.press('Escape'); p.wait_for_timeout(700); ok('Escape keeps the name', file('/Notes/A slow name.md') is not None and name.input_value() == 'A slow name')
    k.type('## Part one', delay=15); k.press('Enter'); k.type('Text.', delay=15); k.press('Enter'); k.type('```js', delay=15); k.press('Enter'); k.type('const a = 1; // [[no link]] #notag', delay=10); k.press('Enter'); k.type('```', delay=15); k.press('Enter'); p.wait_for_timeout(1200); ok('code block', w.locator('.md-codehead').inner_text().startswith('js') and w.locator('.nt-page .md-link').count() == 0, w.locator('.nt-page').inner_text())
    k.press('Control+Alt+n'); p.wait_for_timeout(700); k.type('A slow name', delay=30); k.press('Enter'); p.wait_for_timeout(700); ok('the same name twice is refused in words', w.get_by_text('Another note here already has this name.').is_visible()); name.click(); k.press('Control+a'); k.type('Second', delay=30); k.press('Enter'); p.wait_for_timeout(600)
    k.type('[[A slow name#par', delay=50); p.wait_for_timeout(300); k.press('Enter'); p.wait_for_timeout(1100); ok('link to a heading', '[[A slow name#Part one]]' in (text('/Notes/Second.md') or ''), text('/Notes/Second.md')); k.press('Enter'); w.locator('.md-link').first.hover(); p.wait_for_timeout(700); ok('a card shows the linked note', w.locator('.nt-card').count() == 1); w.locator('.md-link').first.click(); p.wait_for_timeout(600); ok('the link goes there', name.input_value() == 'A slow name')
    w.get_by_role('button', name='More for this note').click(); p.get_by_role('menuitem', name='Save as template').click(); p.wait_for_timeout(200); k.press('Control+a'); k.type('My form'); k.press('Enter'); ok('save as template', bool(p.wait_for_timeout(800) or file('/Notes/Templates/My form.md')))
    w.get_by_role('button', name='More for this note').click(); p.get_by_role('menuitem', name='Move to Trash').click(); p.wait_for_timeout(700); one = name.input_value(); p.locator('.rt-toast').get_by_role('button', name='Undo').last.click(); p.wait_for_timeout(900); ok('throw away the open note and undo', one == 'Second' and name.input_value() == 'A slow name', (one, name.input_value()))
    w.get_by_role('button', name='Today', exact=True).click(); p.wait_for_timeout(800); w.locator('.nt-daybar').get_by_role('button', name='Today').click(); p.locator('[data-day]').first.click(); p.wait_for_timeout(900); ok('another day from the calendar', w.locator('.nt-head h1').inner_text() != 'Today' and len(d.api('GET', 'files/list?in=/Notes/Days')['items']) == 2); d.shot('notes-dayview')
    ed.click(); k.press('Control+End'); k.type('findable walrus', delay=20); p.wait_for_timeout(1300); k.press('Control+k'); p.locator('.rt-find input').fill('walrus'); p.wait_for_timeout(700); p.locator('.rt-find [role=option]', has_text='walrus').first.click(); p.wait_for_timeout(900); print('note   Find opens a note in:', p.locator('.rt-window').last.get_attribute('data-app'), p.locator('.rt-window').count())
    ok('no errors in the console (2)', not d.errors, d.errors)
def rest(d):
    p = d.page; k = p.keyboard; d.put_file('/Photos', 'my shed.png', png(400, 200)); d.put_file('/Notes', 'Other.md', '# Inside\nSome **inner** words\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'); d.put_file('/Notes/Days', '2026-01-02.md', 'old day #garden')
    w = d.open('notes'); ed = w.locator('.nt-sheet .cm-content'); name = w.get_by_label('Name of the note'); text = lambda path: d.context.request.get(f"{d.host.url}api/files/item/{d.api('GET', f'files/path?path={path}')['node']['id']}/content").text()
    w.get_by_role('button', name='New note').last.click(); p.wait_for_timeout(500); k.type('Mixed', delay=30); k.press('Enter'); k.type('![[Other]]', delay=20); p.wait_for_timeout(200); k.press('Enter'); k.type('#garden and more', delay=20); p.wait_for_timeout(300); k.press('Enter'); k.press('Enter'); p.wait_for_timeout(300)
    ok('a note inside a note', w.locator('.md-embed strong').inner_text() == 'inner' and w.locator('.md-embed table').count() == 1)
    w.get_by_role('button', name='Picture', exact=True).click(); p.get_by_role('menuitem', name='From the cabinet').click(); p.wait_for_timeout(700); d.shot('notes-picker'); box = p.locator('.rt-ask'); 
    if box.get_by_text('my shed.png').count() == 0: box.get_by_text('Photos').first.dblclick(); p.wait_for_timeout(500)
    box.get_by_text('my shed.png').first.click(); go = box.get_by_role('button', name='Put it in'); go.click() if go.count() else None; p.wait_for_timeout(1300); ok('picture from the cabinet', w.locator('.md-figure img').count() == 1 and '![](/Photos/my%20shed.png)' in text('/Notes/Mixed.md'), text('/Notes/Mixed.md'))
    f = w.locator('.md-figure'); f.scroll_into_view_if_needed(); f.hover(); b = w.locator('.md-grip').bounding_box(); p.mouse.move(b['x'] + 4, b['y'] + 20); p.mouse.down(); p.mouse.move(b['x'] - 146, b['y'] + 20, steps=5); p.mouse.up(); p.wait_for_timeout(1200); ok('resize a picture', '![|25' in text('/Notes/Mixed.md') or '![|24' in text('/Notes/Mixed.md'), text('/Notes/Mixed.md')); d.shot('notes-mixed')
    ed.click(position={'x': 300, 'y': 5}); k.press('Control+End'); w.get_by_role('button', name='Link to a web page').click(); p.wait_for_timeout(200); k.type('example.org/a b'); k.press('Enter'); p.wait_for_timeout(1200); ok('web link', '[example.org/a b](https://example.org/a%20b)' in text('/Notes/Mixed.md'), text('/Notes/Mixed.md')[-90:]); k.press('Enter')
    w.locator('.cm-line .md-tag').first.click(); p.wait_for_timeout(300); ok('a tag in the text lists its notes', w.get_by_text('2 notes found').is_visible(), w.locator('.nt-found').inner_text() if w.locator('.nt-found').count() else ''); w.get_by_role('button', name='Empty the search').click()
    p.evaluate("window.printed = 0; new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach((n) => { if (n.className === 'nt-print') window.printed = n.srcdoc.length; }))).observe(document.body, { childList: true })"); w.get_by_role('button', name='More for this note').click(); p.get_by_role('menuitem', name='Print').click(); p.wait_for_timeout(900); ok('print', p.evaluate('window.printed') > 800)
    name.click(); k.press('End'); k.type(' things', delay=30); d.reload(); p.wait_for_timeout(500); w = p.locator('.rt-window[data-app="notes"]').last; ok('a reload while typing the name keeps it', w.get_by_label('Name of the note').input_value() == 'Mixed things', w.get_by_label('Name of the note').input_value())
    ok('no errors in the console (3)', not d.errors, d.errors)
for part in (run, more, rest):
  if only and part.__name__ not in only: continue
  with desk(apps=['notes', 'files'], user='ana', width=1300, height=860) as d:
    try: part(d)
    except Exception as e: d.shot('notes-stopped'); bad.append('stopped'); print('STOPPED', str(e)[:900])
print('All right' if not bad else f'{len(bad)} wrong: {bad}'); sys.exit(1 if bad else 0)
