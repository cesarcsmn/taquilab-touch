"""Compara os pixels e as transformações com o renderizador recuperado do APK 0.4."""
from pathlib import Path
import io
import json
import os
import shutil
import subprocess
import tarfile
import unittest

import test_browser
from test_browser import local_site, fixture
from validate import ROOT, PUBLIC, version


class ReferenceTests(unittest.TestCase):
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

    def compare_renderer(self, profile):
        helper = self.helper()
        with local_site() as (root, site, url):
            context = helper.open_context(root, profile)
            try:
                page = context.new_page()
                helper.ready(page, url)
                page.add_script_tag(path=str(ROOT / 'tests/original_touch_04.js'))
                result = page.evaluate("""async()=>{
                  const original=createOriginalTouch04(SC_CELLS);
                  const same=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
                  // Compare the visible result through identical canvas readback paths.
                  // WebKit may premultiply a cached canvas after it is used on screen;
                  // direct getImageData on that backing and a fresh putImageData backing
                  // can round RGB differently although drawImage renders the same pixels.
                  // https://developer.mozilla.org/en-US/docs/Web/API/CanvasRenderingContext2D/putImageData#data_loss_due_to_browser_optimization
                  const renderedPixels=bitmap=>{
                    const surface=document.createElement('canvas');surface.width=bitmap.width;surface.height=bitmap.height;
                    const context=surface.getContext('2d',{willReadFrequently:true});context.drawImage(bitmap,0,0);
                    return context.getImageData(0,0,surface.width,surface.height).data;
                  };
                  let bitmaps=0,readbackDifferences=0;
                  for(const cell of SC_CELLS){
                    const a=ghostImageForCell(cell),b=original.ghostImageForCell(cell);
                    await Promise.all([a.decode(),b.decode()]);
                    if(a.naturalWidth!==cell[5]||a.naturalHeight!==cell[6])throw Error('Dimensão original: '+cell[0]);
                    if(TouchStore.stable(initialGuide(cell))!==TouchStore.stable(original.initialGuide(cell)))throw Error('Enquadramento inicial: '+cell[0]);
                    for(const trim of [true,false]){
                      const actual=makeInkGuide(cell,trim),expected=original.makeInkGuide(cell,trim);
                      if(actual.width!==cell[5]||actual.height!==cell[6])throw Error('O recorte mudou de tamanho');
                      const rawActual=actual.getContext('2d').getImageData(0,0,actual.width,actual.height).data;
                      const rawExpected=expected.getContext('2d').getImageData(0,0,expected.width,expected.height).data;
                      if(!same(rawActual,rawExpected))readbackDifferences++;
                      const x=renderedPixels(actual),y=renderedPixels(expected);
                      if(!same(x,y)){
                        const differences=[];
                        for(let i=0;i<x.length&&differences.length<8;i++)if(x[i]!==y[i])differences.push([i,x[i],y[i]]);
                        throw Error('Pixels renderizados diferentes do APK: '+cell[0]+' / '+trim+' / '+JSON.stringify(differences));
                      }
                      bitmaps++;
                    }
                  }
                  const target=SC_CELLS.find(c=>c[0]==='p79_r05_c04_FE-VE__EI');
                  await chooseProject(target[0]);
                  const before=TouchStore.stable(project);
                  const left=document.createElement('canvas'),right=document.createElement('canvas');
                  left.width=right.width=1200;left.height=right.height=880;
                  const l=left.getContext('2d',{willReadFrequently:true}),r=right.getContext('2d',{willReadFrequently:true});
                  const examples=[initialGuide(target),
                    {x:300,y:220,scale:4.3478,rotation:90,flipX:false,flipY:false,opacity:.48,visible:true,trim:true},
                    {x:193.25,y:211.5,scale:2.75,rotation:-35,flipX:true,flipY:true,opacity:.73,visible:true,trim:false},
                    {x:300,y:220,scale:4.3478,rotation:270,flipX:true,flipY:false,opacity:0,visible:true,trim:true},
                    {...initialGuide(target),visible:false}];
                  let compositions=0;
                  for(const guide of examples){
                    for(const camera of [{zoom:1,px:0,py:0},{zoom:1.5,px:23,py:-17}]){
                      project.guide=clone(guide);original.select(target[0],guide);
                      for(const c of [l,r]){c.setTransform(1,0,0,1,0,0);c.clearRect(0,0,1200,880);c.setTransform(2*camera.zoom,0,0,2*camera.zoom,2*camera.px,2*camera.py);}
                      drawGuide(l);original.drawGuide(r);
                      if(!same(l.getImageData(0,0,1200,880).data,r.getImageData(0,0,1200,880).data))throw Error('Transformação ou opacidade diferente do APK');
                      compositions++;
                    }
                  }
                  project=JSON.parse(before);view={zoom:1,px:0,py:0};
                  for(const operation of ['rotleft','rotright','fineleft','fineright','flipx','flipy','smaller','larger','center']){
                    const guide=clone(examples[2]);project.guide=guide;original.select(target[0],guide);
                    transformGuide(operation);original.transformGuide(operation);await flushSave();
                    if(TouchStore.stable(project.guide)!==TouchStore.stable(original.guide))throw Error('Comando diferente do APK: '+operation);
                    if(project.actions.length)throw Error('Transformar a guia alterou os traços');
                  }
                  // Pointer movement shifts the photo in 600×440 coordinates even with zoom.
                  project.guide=clone(examples[1]);const prior=clone(project.guide);view={zoom:2,px:13,py:9};setTool('guide');
                  const box=canvas.getBoundingClientRect();
                  const ev=(x,y)=>({pointerId:41,pointerType:'touch',button:0,clientX:x,clientY:y,preventDefault(){}});
                  canvasPointerDown(ev(box.left,box.top));canvasPointerMove(ev(box.left+box.width/30,box.top+box.height/22));finishPointer();await flushSave();
                  if(project.guide.x!==prior.x+10||project.guide.y!==prior.y+10)throw Error('Mover foto não respeitou o zoom');
                  performUndo();await flushSave();
                  if(TouchStore.stable(project.guide)!==TouchStore.stable(prior))throw Error('Desfazer alterou os ajustes originais da foto');
                  for(const type of ['pointercancel','lostpointercapture']){
                    canvasPointerDown(ev(box.left,box.top));canvasPointerMove(ev(box.left+20,box.top+20));
                    const position=TouchStore.stable(project.guide);
                    canvasPointerUp({...ev(0,0),type});await flushSave();
                    if(TouchStore.stable(project.guide)!==position)throw Error('Toque interrompido deslocou a foto');
                  }
                  return {bitmaps,compositions,operations:9,cancelledPointers:2,stage:[STAGE.w,STAGE.h],readbackDifferences};
                }""")
                readback_differences = result.pop('readbackDifferences')
                if readback_differences:
                    print(f'{profile}: {readback_differences} raw canvas readbacks differed; every rendered pixel matched the original.')
                self.assertEqual(result, {'bitmaps': 1542, 'compositions': 10, 'operations': 9, 'cancelledPointers': 2, 'stage': [600, 440]})
            finally:
                context.close()

    def test_original_04_pixels_and_transformations_chromium(self):
        self.compare_renderer('desktop')

    def test_original_04_pixels_and_transformations_webkit(self):
        self.compare_renderer('iphone')

    def test_upgrade_from_061_preserves_every_project(self):
        self.check_upgrade('v0.6.1', '0.6.1')

    def test_upgrade_from_062_preserves_every_project(self):
        self.check_upgrade('backup-pre-v0.7', '0.6.2')

    def check_upgrade(self, tag, previous_version):
        helper = self.helper()
        old = subprocess.check_output(['git', '-c', f'safe.directory={ROOT}', 'archive', tag, 'public'], cwd=ROOT)
        with local_site() as (root, site, url):
            shutil.rmtree(site)
            site.mkdir()
            with tarfile.open(fileobj=io.BytesIO(old)) as archive:
                for member in archive.getmembers():
                    if member.isfile():
                        name = Path(member.name).relative_to('public')
                        (site / name).write_bytes(archive.extractfile(member).read())
            context = helper.open_context(root, 'desktop')
            try:
                page = context.new_page()
                page.on('dialog', lambda dialog: dialog.accept())
                helper.ready(page, url)
                self.assertEqual(page.evaluate('APP_VERSION'), previous_version)
                pack = fixture()
                page.locator('#jsonFile').set_input_files({'name': 'copia-local.json', 'mimeType': 'application/json', 'buffer': json.dumps(pack).encode()})
                page.wait_for_function('editedIds.size===389 && !interactionBusy')
                # Also preserve a record saved by 0.6.1 without a guide and with its legacy base.
                page.evaluate("""async()=>{
                  const cell=SC_CELLS.find(c=>c[0]==='p79_r05_c05_FE-VE__XE-JE');
                  const extra=newCellProject(cell);extra.notes='Edição temporária após a importação';
                  extra.metadata={preserveExtension:true};
                  await storagePut(extra);refreshMetadata(await storageAll());
                  await chooseProject('p79_r05_c04_FE-VE__EI');
                }""")
                before = {p['id']: p for p in page.evaluate('storageAll()')}
                self.assertEqual(len(before), 390)
                target = page.evaluate('activeId')
                for file in PUBLIC.iterdir():
                    shutil.copy2(file, site / file.name)
                page.evaluate('pwaRegistration.update()')
                page.wait_for_function('pwaRegistration.waiting && !document.getElementById("updateNotice").hidden', timeout=30000)
                pending = page.evaluate("""()=>{
                  project.notes+=' · alteração pendente antes da atualização';
                  autoSave();const value=clone(project);void applyPwaUpdate();return value;
                }""")
                before[target] = pending
                page.wait_for_function('(v)=>typeof APP_VERSION!=="undefined" && APP_VERSION===v && typeof appLoaded!=="undefined" && appLoaded && project', arg=version(), timeout=30000)
                self.assertEqual(page.evaluate('activeId'), target)
                self.assertEqual({p['id']: p for p in page.evaluate('storageAll()')}, before)
                page.wait_for_function('makeInkGuide(referenceCell(),currentGuide().trim)!==null')
                self.assertEqual(page.evaluate('Array.from(makeInkGuide(referenceCell()).getContext("2d").getImageData(0,0,1,1).data)'), [0, 0, 0, 0])
                self.assertEqual(page.evaluate('(async()=> (await TouchStore.latestSafety()).reason)()'), 'antes-da-atualizacao')
            finally:
                context.close()
