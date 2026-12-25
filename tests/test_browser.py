"""Testes em perfis isolados. Backup pessoal é opcional e nunca vai para o Git."""
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import os
import shutil
import sys
import tempfile
import threading
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from validate import PUBLIC, library, version


def fixture():
    supplied = os.environ.get('TAQUILAB_TEST_BACKUP')
    if supplied:
        result = json.loads(Path(supplied).read_text())
        assert len(result['projects']) == 389
        return result
    projects = []
    cells = library()
    target = next(cell for cell in cells if cell[0] == 'p79_r05_c04_FE-VE__EI')
    for cell in cells[:388] + [target]:
        projects.append({
            'schema': 'taquilab.touch.project.v1', 'id': cell[0],
            'name': f'{cell[3]} → {cell[4]}',
            'source': {'kind': 'scolastico-table', 'page': cell[2], 'row': cell[3], 'col': cell[4], 'table': cell[1]},
            'base': {'kind': 'table', 'w': cell[5], 'h': cell[6], 'd': cell[7], 'mode': 'fill', 'x': 180, 'y': 120, 'scale': 3, 'rotation': 15},
            'baseHidden': False,
            'guide': {'x': 300, 'y': 220, 'scale': 4.3478, 'rotation': 90, 'flipX': True, 'flipY': False, 'opacity': .48, 'visible': True, 'trim': True},
            'smoothing': 65,
            'actions': [{'type': 'pen', 'points': [{'x': 100.125, 'y': 120.25, 'p': .7}, {'x': 150.75, 'y': 170.5, 'p': .9}],
                         'rawPoints': [{'x': 100.125, 'y': 120.25, 'p': .7}, {'x': 150.75, 'y': 170.5, 'p': .9}], 'width': 11, 'pressure': True, 'smooth': 65}],
            'notes': 'Registro sintético de teste; não é desenho pessoal.',
            'metadata': {'extensionPreserved': True}, 'updatedAt': '2026-12-03T23:12:55.586Z'
        })
    return {'schema': 'taquilab.touch.bundle.v1', 'version': '0.6.2', 'projects': projects}


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


@contextmanager
def local_site():
    with tempfile.TemporaryDirectory(prefix='taquilab-browser-') as folder:
        root = Path(folder)
        site = root / 'www' / 'taquilab-touch'
        shutil.copytree(PUBLIC, site)
        handler = partial(QuietHandler, directory=str(root / 'www'))
        server = ThreadingHTTPServer(('127.0.0.1', 0), handler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield root, site, f'http://127.0.0.1:{server.server_port}/taquilab-touch/'
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        try:
            from playwright.sync_api import sync_playwright
        except ImportError as error:
            raise RuntimeError('Playwright indisponível. Instale requirements-test.txt e os navegadores para executar estes testes.') from error
        cls.playwright = sync_playwright().start()

    @classmethod
    def tearDownClass(cls):
        if hasattr(cls, 'playwright'):
            cls.playwright.stop()

    def open_context(self, root, profile):
        options = {'headless': True, 'accept_downloads': True}
        if profile == 'desktop':
            engine = self.playwright.chromium
            options['viewport'] = {'width': 1366, 'height': 900}
        elif profile == 'iphone':
            engine = self.playwright.webkit
            options.update({k: v for k, v in self.playwright.devices['iPhone 13'].items() if k != 'default_browser_type'})
        else:
            engine = self.playwright.chromium
            options.update({k: v for k, v in self.playwright.devices['Pixel 5'].items() if k != 'default_browser_type'})
        if profile != 'iphone' and os.environ.get('CHROMIUM_EXECUTABLE'):
            options['executable_path'] = os.environ['CHROMIUM_EXECUTABLE']
        context = engine.launch_persistent_context(str(root / ('profile-' + profile)), **options)
        context.set_default_timeout(30000)
        context.add_init_script("Object.defineProperty(navigator,'canShare',{value:()=>false,configurable:true});")
        return context

    def ready(self, page, url):
        page.goto(url, wait_until='load')
        page.wait_for_function('typeof appLoaded!=="undefined" && appLoaded && project && activeId', timeout=30000)
        page.wait_for_function('pwaRegistration && pwaRegistration.active', timeout=30000)
        page.wait_for_function('navigator.serviceWorker.controller', timeout=30000)
        page.wait_for_function("document.getElementById('installHelp').textContent.includes('offline')", timeout=30000)

    def draw(self, page, pointer_type, erase=False):
        page.locator('[data-tool="erase"' + ']' if erase else '[data-tool="pen"]').click()
        page.locator('#drawCanvas').scroll_into_view_if_needed()
        page.evaluate("""({pointerType,erase})=>{
          const canvas=document.getElementById('drawCanvas'),r=canvas.getBoundingClientRect();
          const event=(type,x,y,buttons)=>canvas.dispatchEvent(new PointerEvent(type,{
            pointerId:17,pointerType,isPrimary:true,bubbles:true,cancelable:true,
            clientX:r.left+x*r.width/600,clientY:r.top+y*r.height/440,
            pressure:.7,button:0,buttons
          }));
          const pts=erase?[[170,140],[200,140],[230,140]]:[[100,100],[140,116],[180,132],[220,148],[260,164],[300,180]];
          event('pointerdown',...pts[0],1);for(const p of pts.slice(1))event('pointermove',...p,1);event('pointerup',...pts.at(-1),0);
        }""", {'pointerType': pointer_type, 'erase': erase})
        page.evaluate('flushSave()')

    def scenario(self, profile):
        original = fixture()
        expected = {p['id']: p for p in original['projects']}
        errors = []
        with local_site() as (root, site, url):
            context = self.open_context(root, profile)
            try:
                page = context.new_page()
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('dialog', lambda dialog: dialog.accept())
                self.ready(page, url)
                self.assertEqual(page.evaluate('(async()=> (await storageAll()).length)()'), 0)
                page.locator('#jsonFile').set_input_files({'name': 'teste-importacao.json', 'mimeType': 'application/json', 'buffer': json.dumps(original).encode()})
                page.wait_for_function('editedIds.size===389 && !interactionBusy')
                actual = page.evaluate('storageAll()')
                self.assertEqual({p['id']: p for p in actual}, expected)
                target = 'p79_r05_c04_FE-VE__EI'
                page.evaluate('(id)=>chooseProject(id)', target)
                self.assertEqual(page.locator('#artName').inner_text(), 'FE/VE → EI')
                # Opening every imported project must not alter timestamps, guides or drawings.
                page.evaluate('chooseProject(SC_CELLS[0][0])')
                page.evaluate('(id)=>chooseProject(id)', target)
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, expected)
                page.locator('#nextPending').click()
                page.wait_for_function("activeId==='p79_r05_c05_FE-VE__XE-JE'")
                pending = page.evaluate('activeId')
                self.assertFalse(page.evaluate('editedIds.has(activeId)'))
                # Coordinate invariance at two orientations, a narrow viewport and zoom.
                for viewport in [{'width': 390, 'height': 844}, {'width': 844, 'height': 390}]:
                    page.set_viewport_size(viewport)
                    self.assertAlmostEqual(page.locator('#drawCanvas').evaluate('(c)=>c.clientWidth/c.clientHeight'), 600/440, delta=.015)
                    point = page.evaluate("(()=>{view={zoom:2,px:20,py:10};const r=canvas.getBoundingClientRect();return pointFromEvent({clientX:r.left+r.width/2,clientY:r.top+r.height/2,pressure:.5});})()")
                    self.assertEqual((point['x'], point['y']), (140, 105))
                page.evaluate('view={zoom:1,px:0,py:0};drawScene()')
                pointer = 'mouse' if profile == 'desktop' else 'touch'
                scroll = page.evaluate('scrollY')
                self.draw(page, pointer)
                self.assertEqual(page.evaluate('project.actions.length'), 1)
                self.assertEqual(page.evaluate('project.actions[0].rawPoints.length'), 6)
                first = page.evaluate('project.actions[0].rawPoints[0]')
                self.assertAlmostEqual(first['x'], 100, delta=.05)
                self.assertAlmostEqual(first['y'], 100, delta=.05)
                self.assertGreater(page.evaluate('art.getImageData(400,280,1,1).data[3]'), 0)
                self.draw(page, 'pen', erase=True)
                self.assertEqual(page.evaluate('project.actions.at(-1).type'), 'erase')
                self.assertEqual(page.evaluate('art.getImageData(400,280,1,1).data[3]'), 0)
                self.assertIn('<mask', page.evaluate('svgArtwork()'))
                page.locator('#undo').click();page.evaluate('flushSave()')
                self.assertEqual(page.evaluate('project.actions.length'), 1)
                self.assertGreater(page.evaluate('art.getImageData(400,280,1,1).data[3]'), 0)
                page.locator('#redo').click();page.evaluate('flushSave()')
                self.assertEqual(page.evaluate('project.actions.length'), 2)
                self.assertEqual(page.evaluate('art.getImageData(400,280,1,1).data[3]'), 0)
                page.locator('#showFocus').click()
                self.assertAlmostEqual(page.locator('#drawCanvas').evaluate('(c)=>c.getBoundingClientRect().width/c.getBoundingClientRect().height'), 600/440, delta=.015)
                page.locator('#showFocus').click()
                # A failed save blocks navigation and safe updates; the drawing remains in memory.
                page.evaluate("()=>{window.realPut=TouchStore.put;TouchStore.put=()=>Promise.reject(Error('Falha simulada de armazenamento'));}")
                self.draw_failure(page, pointer)
                self.assertFalse(page.evaluate("(async()=>{try{await chooseProject(SC_CELLS[0][0]);return true;}catch{return false;}})()"))
                self.assertEqual(page.evaluate('activeId'), pending)
                self.assertFalse(page.evaluate('(async()=>{try{await prepareUpdate();return true;}catch{return false;}})()'))
                page.evaluate('TouchStore.put=window.realPut;flushSave()')
                before = {p['id']: p for p in page.evaluate('storageAll()')}
                self.assertEqual(len(before), 390)
                for key, value in expected.items():
                    self.assertEqual(before[key], value)
                # Invalid backup must be atomic and preserve every existing record.
                invalid = {'schema': 'taquilab.touch.bundle.v1', 'projects': [original['projects'][0], {'id': 'invalid'}]}
                page.locator('#jsonFile').set_input_files({'name': 'invalido.json', 'mimeType': 'application/json', 'buffer': json.dumps(invalid).encode()})
                page.wait_for_function("!interactionBusy && document.getElementById('status').textContent.includes('inválido')")
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                with page.expect_download() as download:
                    page.locator('#exportAll').click()
                exported = json.loads(Path(download.value.path()).read_text())
                self.assertEqual({p['id']: p for p in exported['projects']}, before)
                page.locator('#jsonFile').set_input_files({'name': 'reimportacao.json', 'mimeType': 'application/json', 'buffer': json.dumps(exported).encode()})
                page.wait_for_function("!interactionBusy && document.getElementById('status').textContent.includes('390 projeto(s) importado(s)')")
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                context.close()
                context = self.open_context(root, profile)
                page = context.new_page();page.on('pageerror', lambda error: errors.append(str(error)))
                self.ready(page, url)
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                context.set_offline(True);page.reload(wait_until='load')
                page.wait_for_function('appLoaded && project')
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                context.set_offline(False)
                # The update must preserve caches from other applications/scopes.
                page.evaluate("""async()=>{
                  await caches.open('unrelated-app');
                  await caches.open('taquilab-touch:https://example.org/another/:0.6.2');
                  await caches.open('taquilab-07-'+pwaRegistration.scope);
                  await (await caches.open('taquilab-touch-v0.6-20261203')).put(new URL('./index.html',pwaRegistration.scope),new Response('legacy'));
                }""")
                # Install a distinct release in the temporary HTTP directory.
                test_version = version() + '-teste'
                for filename in ['index.html', 'manifest.webmanifest', 'version.js', 'sw.js']:
                    path = site / filename
                    path.write_text(path.read_text().replace(version(), test_version))
                page.evaluate('pwaRegistration.update()')
                page.wait_for_function('pwaRegistration.waiting && !document.getElementById("updateNotice").hidden', timeout=30000)
                last_id = page.evaluate('activeId')
                page.locator('#applyUpdate').click()
                page.wait_for_function('(v)=>typeof APP_VERSION!=="undefined" && APP_VERSION===v && typeof appLoaded!=="undefined" && appLoaded && project', arg=test_version, timeout=30000)
                self.assertEqual(page.evaluate('activeId'), last_id)
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                cache_keys = page.evaluate('caches.keys()')
                self.assertIn('unrelated-app', cache_keys)
                self.assertIn('taquilab-touch:https://example.org/another/:0.6.2', cache_keys)
                self.assertNotIn('taquilab-touch-v0.6-20261203', cache_keys)
                scope = page.evaluate('pwaRegistration.scope')
                self.assertNotIn('taquilab-07-' + scope, cache_keys)
                self.assertEqual([key for key in cache_keys if key.startswith('taquilab-touch:' + scope)], ['taquilab-touch:' + scope + ':' + test_version])
                self.assertEqual(errors, [])
            finally:
                context.close()

    def draw_failure(self, page, pointer):
        page.locator('[data-tool="pen"]').click()
        page.evaluate("""(pointerType)=>{
          const r=canvas.getBoundingClientRect();
          for(const type of ['pointerdown','pointerup'])canvas.dispatchEvent(new PointerEvent(type,{pointerId:18,pointerType,button:0,bubbles:true,cancelable:true,clientX:r.left+r.width/3,clientY:r.top+r.height/3}));
        }""", pointer)
        page.wait_for_function('dirty && saveError')

    def test_desktop(self):
        self.scenario('desktop')

    def test_iphone_webkit(self):
        self.scenario('iphone')

    def test_android_chromium(self):
        self.scenario('android')
