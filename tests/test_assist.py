"""Real IndexedDB migration and assisted editing in isolated browser profiles."""
from pathlib import Path
import copy
import json
import unittest
import test_browser
from test_browser import fixture, local_site


class AssistTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from playwright.sync_api import sync_playwright
        cls.playwright = sync_playwright().start()

    @classmethod
    def tearDownClass(cls):
        cls.playwright.stop()

    def helper(self):
        helper = test_browser.BrowserTests('test_desktop')
        helper.playwright = self.playwright
        return helper

    def scenario(self, profile):
        helper = self.helper()
        pack = fixture()
        primary = copy.deepcopy(pack['projects'][:2])
        conflict = copy.deepcopy(primary[0])
        conflict['notes'] = 'Different synthetic drawing from assist07'
        conflict['actions'][0]['points'][0]['x'] = 37.375
        secondary = [conflict, copy.deepcopy(primary[1]), copy.deepcopy(pack['projects'][2])]
        fallback = copy.deepcopy(pack['projects'][3:5])
        errors = []
        with local_site() as (root, site, url):
            (site / 'bootstrap.html').write_text('<!doctype html><link rel="icon" href="./icon-192.png"><title>Isolated test</title>')
            context = helper.open_context(root, profile)
            try:
                page = context.new_page()
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
                page.on('response', lambda response: errors.append(f'HTTP {response.status}: {response.url}') if response.status >= 400 else None)
                page.goto(url + 'bootstrap.html')
                page.evaluate('''async ({primary,secondary,fallback})=>{
                  async function seed(name,projects){
                    const db=await new Promise((resolve,reject)=>{
                      const r=indexedDB.open(name,1);
                      r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});
                      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
                    });
                    await new Promise((resolve,reject)=>{
                      const tx=db.transaction('projects','readwrite');projects.forEach(p=>tx.objectStore('projects').put(p));
                      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);
                    });db.close();
                  }
                  await seed('taquilab-touch-0.1',primary);await seed('taquilab-assist07',secondary);
                  localStorage.setItem('taquilab.touch.'+fallback[0].id,JSON.stringify(fallback[0]));
                  localStorage.setItem('taquilab.assist07.'+fallback[1].id,JSON.stringify(fallback[1]));
                  localStorage.setItem('unrelated-app','preserve-me');
                }''', {'primary': primary, 'secondary': secondary, 'fallback': fallback})
                helper.ready(page, url)
                actual = {p['id']: p for p in page.evaluate('storageAll()')}
                self.assertEqual(len(actual), 6)
                for project in primary + secondary[2:] + fallback:
                    self.assertEqual(actual[project['id']], project)
                recovered_id = next(key for key in actual if key.startswith('recovered:assist07:'))
                recovered = dict(actual[recovered_id], id=conflict['id'])
                self.assertEqual(recovered, conflict)
                page.evaluate('(id)=>chooseProject(id)', recovered_id)
                self.assertTrue(page.evaluate('!!referenceCell()'))
                self.assertFalse(page.evaluate('preview'))
                if not page.locator('#tableFilter').is_visible():
                    page.locator('#libOpen').click()
                page.locator('#tableFilter').select_option('todo')
                self.assertEqual(page.evaluate('libraryMatches.length'), 766)
                self.assertEqual(page.evaluate('filled.size'), 5)
                safety_id = page.evaluate('(async()=> (await TouchStore.latestSafety()).id)()')
                page.reload(wait_until='load');page.wait_for_function('appLoaded && project')
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, actual)
                self.assertEqual(page.evaluate('(async()=> (await TouchStore.latestSafety()).id)()'), safety_id)
                # An edited migrated project must not cause stale sources to be imported again.
                page.evaluate('''async id=>{await chooseProject(id);project.notes+=' · edited after migration';autoSave();await flushSave();}''', recovered_id)
                page.evaluate('''async id=>{await chooseProject(id);project.notes+=' · edited after migration';autoSave();await flushSave();}''', secondary[2]['id'])
                actual = {p['id']: p for p in page.evaluate('storageAll()')}
                page.reload(wait_until='load');page.wait_for_function('appLoaded && project')
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, actual)
                source = page.evaluate('''async()=>{
                  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('taquilab-assist07');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
                  const items=await new Promise((resolve,reject)=>{const r=db.transaction('projects').objectStore('projects').getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
                  db.close();return items;
                }''')
                self.assertEqual({p['id']: p for p in source}, {p['id']: p for p in secondary})
                for prefix, project in zip(['taquilab.touch.', 'taquilab.assist07.'], fallback):
                    self.assertEqual(json.loads(page.evaluate('(k)=>localStorage.getItem(k)', prefix + project['id'])), project)
                self.assertEqual(page.evaluate("localStorage.getItem('unrelated-app')"), 'preserve-me')
                page.evaluate('nextAssistedPending()')
                self.assertFalse(page.evaluate('filled.has(activeId)'))
                before = page.evaluate('TouchStore.stable(project)')
                before_store = page.evaluate('storageAll()')
                page.locator('#tryIt').click()
                self.assertTrue(page.evaluate('preview'))
                self.assertEqual(page.evaluate('TouchStore.stable(project)'), before)
                self.assertEqual(page.evaluate('storageAll()'), before_store)
                page.locator('#parts input').evaluate_all('(inputs)=>inputs.forEach(input=>{input.checked=false;input.dispatchEvent(new Event("change",{bubbles:true}));})')
                self.assertTrue(page.locator('#acceptIt').is_disabled())
                page.locator('#parts input').first.check()
                page.locator('#assistWidth').evaluate("el=>{el.value='8';el.dispatchEvent(new Event('input',{bubbles:true}));}")
                expected = page.evaluate('proposal()')
                page.locator('#acceptIt').click();page.evaluate('flushSave()')
                self.assertEqual(page.evaluate('project.actions'), expected)
                self.assertEqual(page.evaluate('filled.size'), 6)
                self.assertTrue(page.locator('#tryIt').is_disabled())
                page.locator('#undo').click();page.evaluate('flushSave()')
                self.assertEqual(page.evaluate('project.actions'), [])
                self.assertEqual(page.evaluate('filled.size'), 5)
                page.locator('#redo').click();page.evaluate('flushSave()')
                self.assertEqual(page.evaluate('project.actions'), expected)
                self.assertEqual(page.evaluate('filled.size'), 6)
                for button, extension in [('exportSvg', 'svg'), ('exportPng', 'png'), ('exportCompare', 'png'), ('exportAll', 'json')]:
                    with page.expect_download() as download:
                        page.locator('#' + button).click()
                    content = Path(download.value.path()).read_bytes()
                    if extension == 'svg':
                        self.assertIn(b'<svg', content);self.assertIn(b'stroke-width="8"', content)
                    elif extension == 'png':
                        self.assertTrue(content.startswith(b'\x89PNG\r\n\x1a\n'))
                    else:
                        exported = json.loads(content)
                        current = {p['id']: p for p in page.evaluate('storageAll()')}
                        self.assertEqual({p['id']: p for p in exported['projects']}, current)
                        for key, value in actual.items():
                            self.assertEqual(current[key], value)
                # Keep foreign caches while removing only this app's old caches.
                page.evaluate('''async()=>{
                  await caches.open('unrelated-app');
                  await caches.open('taquilab-touch:https://example.org/another-app/:0.6.2');
                }''')
                context.set_offline(True);page.reload(wait_until='load');page.wait_for_function('appLoaded && project')
                self.assertEqual(page.evaluate('project.actions'), expected)
                self.assertEqual(page.evaluate('APP_VERSION'), '0.7')
                self.assertTrue(page.evaluate("(async()=> (await caches.keys()).includes('unrelated-app'))()"))
                self.assertEqual(errors, [])
            finally:
                context.close()

    def test_desktop_migration_and_assistance(self):
        self.scenario('desktop')

    def test_iphone_migration_and_assistance(self):
        self.scenario('iphone')

    def test_android_migration_and_assistance(self):
        self.scenario('android')

    def test_failed_migration_keeps_sources_and_can_retry(self):
        helper = self.helper()
        original, legacy = copy.deepcopy(fixture()['projects'][:2])
        with local_site() as (root, site, url):
            (site / 'bootstrap.html').write_text('<!doctype html><link rel="icon" href="./icon-192.png"><title>Isolated test</title>')
            context = helper.open_context(root, 'desktop')
            try:
                page = context.new_page();page.goto(url + 'bootstrap.html')
                page.evaluate('''async ({original,legacy})=>{
                  for(const [name,item] of [['taquilab-touch-0.1',original],['taquilab-assist07',legacy]]){
                    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);
                      r.onupgradeneeded=()=>r.result.createObjectStore('projects',{keyPath:'id'});
                      r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
                    await new Promise((resolve,reject)=>{const tx=db.transaction('projects','readwrite');
                      tx.objectStore('projects').put(item);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error)});
                    db.close();
                  }
                  localStorage.setItem('synthetic-fail-migration','yes');
                }''', {'original': original, 'legacy': legacy})
                page.add_init_script('''const realIDBPut=IDBObjectStore.prototype.put;
                  IDBObjectStore.prototype.put=function(...args){
                    if(this.name==='projects'&&this.transaction.db.name==='taquilab-touch-0.1'&&
                       localStorage.getItem('synthetic-fail-migration'))throw new DOMException('Synthetic quota failure','QuotaExceededError');
                    return realIDBPut.apply(this,args);
                  };''')
                page.goto(url)
                page.wait_for_function("document.getElementById('status').textContent.includes('Synthetic quota failure')")
                self.assertEqual(page.evaluate('storageAll()'), [original])
                safety = page.evaluate('TouchStore.latestSafety()')
                self.assertEqual(safety['legacySource']['projects'], [legacy])
                self.assertEqual({p['id']: p for p in safety['projects']}, {p['id']: p for p in [original, legacy]})
                page.evaluate("localStorage.removeItem('synthetic-fail-migration')")
                page.reload(wait_until='load');page.wait_for_function('appLoaded && project')
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, {p['id']: p for p in [original, legacy]})
            finally:
                context.close()
