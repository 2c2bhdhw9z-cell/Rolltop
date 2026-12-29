"""Try Rolltop in a real browser. See docs/SDK.md, 'Trying your work'.

    with desk(apps=['notes'], user='ana') as d:
        w = d.open('notes'); ...; d.shot('name'); assert not d.errors
"""
import contextlib, fcntl, json, os, pathlib, re, shutil, signal, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.sync_api import sync_playwright
ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'tests' / 'shots'
SLOTS = int(os.environ.get('ROLLTOP_SLOTS', '4'))

@contextlib.contextmanager
def browser_slot():
    d = pathlib.Path('/tmp/rolltop-slots'); d.mkdir(exist_ok=True); t0 = time.time()
    while True:
        for i in range(SLOTS):
            f = open(d / f'{i}.lock', 'w')
            try:
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except OSError:
                f.close(); continue
            try:
                yield i
            finally:
                f.close()
            return
        if time.time() - t0 > 900: raise RuntimeError('No free browser slot for 15 minutes')
        time.sleep(1)

def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

class Desk:
    """One browser context (one person, one browser) looking at the desk."""
    def __init__(self, host, user=None, password='secret-desk', width=1300, height=820, touch=False, light='day', timezone='Europe/Berlin', new=True, **ctx):
        self.host = host; self.user = user; self.password = password; self.errors = []
        self.context = host.browser.new_context(viewport={'width': width, 'height': height}, has_touch=touch, is_mobile=touch, timezone_id=timezone, locale='en-GB', accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'], **ctx)
        self.context.set_default_timeout(8000)
        self.page = self.context.new_page(); self._watch(self.page)
        if user:
            r = self.api('POST', 'auth/register' if new else 'auth/login', {'username': user, 'password': password, 'displayName': user.capitalize()})
            assert 'user' in r, r
            self.api('PATCH', 'settings', {'desk.toured': True, 'desk.light': 'lamp' if light == 'lamp' else 'day'})
        self.page.goto(host.url)
        if user: self.page.wait_for_selector('.rt-desk', timeout=15000); self.page.wait_for_timeout(300)
    def _watch(self, page):
        page.on('console', lambda m: self.errors.append(f'console: {m.text}') if m.type == 'error' and 'status of 4' not in m.text else None)
        page.on('pageerror', lambda e: self.errors.append(f'page: {e}'))
        page.on('response', lambda r: self.errors.append(f'{r.status} {r.request.method} {r.url}') if r.status >= 500 else None)
    def api(self, method, path, body=None):
        """Only for preparing data. Features are tried with clicks."""
        r = self.context.request.fetch(f'{self.host.url}api/{path}', method=method, data=json.dumps(body) if body is not None else None, headers={'Content-Type': 'application/json'})
        try: return r.json()
        except Exception: return {'status': r.status, 'text': r.text()[:300]}
    def put_file(self, folder, name, data):
        """Puts a file into the person's cabinet, e.g. put_file('/Documents', 'a.md', '# Hi')."""
        self.api('POST', 'files/ensure', {'path': folder}); data = data.encode() if isinstance(data, str) else data
        from urllib.parse import quote
        return self.context.request.fetch(f'{self.host.url}api/files/create?in={quote(folder)}&name={quote(name)}', method='POST', data=data, headers={'Content-Type': 'application/octet-stream'}).json()['node']
    def open(self, app, label=None):
        """Opens an app the way a person does: Ctrl+K, its name, Enter. Returns its window."""
        name = label or self.host.names.get(app, app); before = self.page.locator('.rt-window').count()
        self.page.keyboard.press('Control+k'); box = self.page.locator('.rt-find input'); box.wait_for()
        box.fill(name); opt = self.page.locator('.rt-find [role=option][data-app="%s"]' % app).first; opt.wait_for(); opt.click()
        w = self.page.locator(f'.rt-window[data-app="{app}"]').last; w.wait_for(); w.locator('.rt-window-body > *:not(.rt-window-wait)').first.wait_for(timeout=15000); self.page.wait_for_timeout(200); return w
    def shot(self, name, target=None):
        SHOTS.mkdir(parents=True, exist_ok=True); p = SHOTS / f'{name}.png'; (target or self.page).screenshot(path=str(p)); print('shot', p); return p
    def lamp(self, on=True): self.api('PATCH', 'settings', {'desk.light': 'lamp' if on else 'day'}); self.page.reload(); self.page.wait_for_selector('.rt-desk'); self.page.wait_for_timeout(500)
    def reload(self): self.page.reload(); self.page.wait_for_selector('.rt-desk'); self.page.wait_for_timeout(700)
    def size(self, width, height): self.page.set_viewport_size({'width': width, 'height': height}); self.page.wait_for_timeout(300)
    def resize_window(self, w, width, height):
        """Drags the window's bottom right corner until it has this size."""
        b = w.bounding_box(); x, y = b['x'] + b['width'] - 3, b['y'] + b['height'] - 3; m = self.page.mouse
        m.move(x, y); m.down(); m.move(b['x'] + width - 3, b['y'] + height - 3, steps=6); m.up(); self.page.wait_for_timeout(250)
    def other(self, user, **kw):
        """Another person in another browser."""
        d = Desk(self.host, user, **kw); self.host.desks.append(d); return d
    def tab(self):
        """A second tab of the same person in the same browser."""
        p = self.context.new_page(); self._watch(p); p.goto(self.host.url); p.wait_for_selector('.rt-desk'); return p

class Host:
    def __init__(self): self.desks = []; self.names = {}

@contextlib.contextmanager
def desk(apps=None, user='ana', keep=False, chrome_args=(), env=None, **kw):
    """Builds the shell plus `apps` (all when None), starts a server with empty data, opens a browser."""
    tmp = pathlib.Path(tempfile.mkdtemp(prefix='rolltop-')); h = Host(); proc = None
    with browser_slot():
        try:
            cmd = ['node', 'tools/build.mjs', f'--out={tmp}/dist'] + ([f'--apps={",".join(apps)}'] if apps is not None else [])
            b = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, timeout=180)
            if b.returncode or b.stderr.strip(): print(b.stdout, b.stderr, file=sys.stderr)
            if b.returncode: raise SystemExit('The build failed')
            for m in (ROOT / 'web/apps').glob('*/manifest.ts'):
                n = re.search(r"name:\s*(['\"`])(.*?)\1", m.read_text()); h.names[m.parent.name] = n.group(2) if n else m.parent.name
            port = free_port(); log = open(tmp / 'server.log', 'w')
            proc = subprocess.Popen(['node', 'server/main.js'], cwd=ROOT, stdout=log, stderr=log, env={**os.environ, 'PORT': str(port), 'DATA_DIR': f'{tmp}/data', 'DIST_DIR': f'{tmp}/dist', **(env or {})})
            h.url = f'http://127.0.0.1:{port}/'; h.tmp = tmp
            for _ in range(100):
                try: urllib.request.urlopen(h.url + 'api/health', timeout=1); break
                except Exception:
                    if proc.poll() is not None: break
                    time.sleep(0.1)
            else: raise SystemExit('The server did not start')
            if proc.poll() is not None: raise SystemExit('The server stopped: ' + (tmp / 'server.log').read_text()[-3000:])
            with sync_playwright() as p:
                h.browser = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', *chrome_args])
                try:
                    d = Desk(h, user, **kw); h.desks.append(d); d.log = lambda: (tmp / 'server.log').read_text(); yield d
                    for x in h.desks:
                        if x.errors: print(f'ERRORS seen by {x.user}:', *dict.fromkeys(x.errors), sep='\n  ')
                finally: h.browser.close()
        finally:
            if proc and proc.poll() is None:
                proc.send_signal(signal.SIGTERM)
                try: proc.wait(5)
                except Exception: proc.kill()
            if not keep: shutil.rmtree(tmp, ignore_errors=True)
