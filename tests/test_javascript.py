"""Testa funções reais do editor em JavaScriptCore; não substitui teste de navegador."""
from pathlib import Path
import ctypes
import ctypes.util
import json
import os
import unittest

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'


class JavaScriptTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        name = ctypes.util.find_library('javascriptcoregtk-4.1') or ctypes.util.find_library('javascriptcoregtk-6.0')
        if not name:
            raise unittest.SkipTest('JavaScriptCore indisponível; os testes de navegador são a validação principal no CI.')
        cls.js = ctypes.CDLL(name)
        ptr = ctypes.c_void_p
        cls.js.JSGlobalContextCreate.argtypes = [ptr]
        cls.js.JSGlobalContextCreate.restype = ptr
        cls.js.JSGlobalContextRelease.argtypes = [ptr]
        cls.js.JSStringCreateWithUTF8CString.argtypes = [ctypes.c_char_p]
        cls.js.JSStringCreateWithUTF8CString.restype = ptr
        cls.js.JSStringRelease.argtypes = [ptr]
        cls.js.JSEvaluateScript.argtypes = [ptr, ptr, ptr, ptr, ctypes.c_int, ctypes.POINTER(ptr)]
        cls.js.JSEvaluateScript.restype = ptr
        cls.js.JSValueToStringCopy.argtypes = [ptr, ptr, ctypes.POINTER(ptr)]
        cls.js.JSValueToStringCopy.restype = ptr
        cls.js.JSStringGetMaximumUTF8CStringSize.argtypes = [ptr]
        cls.js.JSStringGetMaximumUTF8CStringSize.restype = ctypes.c_size_t
        cls.js.JSStringGetUTF8CString.argtypes = [ptr, ctypes.c_char_p, ctypes.c_size_t]
        cls.js.JSStringGetUTF8CString.restype = ctypes.c_size_t

    def text(self, value):
        string = self.js.JSValueToStringCopy(self.context, value, None)
        size = self.js.JSStringGetMaximumUTF8CStringSize(string)
        buffer = ctypes.create_string_buffer(size)
        self.js.JSStringGetUTF8CString(string, buffer, size)
        self.js.JSStringRelease(string)
        return buffer.value.decode()

    def evaluate(self, source):
        string = self.js.JSStringCreateWithUTF8CString(source.encode())
        error = ctypes.c_void_p()
        try:
            value = self.js.JSEvaluateScript(self.context, string, None, None, 1, ctypes.byref(error))
            if error:
                self.fail(self.text(error))
            return self.text(value)
        finally:
            self.js.JSStringRelease(string)

    def setUp(self):
        self.context = self.js.JSGlobalContextCreate(None)
        mocks = r'''
        globalThis.window=globalThis;globalThis.navigator={};
        globalThis.console={error(){},log(){}};
        const paint=new Proxy({getImageData(){return {data:new Uint8ClampedArray(4)};}}, {get:(o,k)=>o[k]||(()=>{})});
        const elements=new Map();
        function element(id){if(!elements.has(id))elements.set(id,{
          value:id==='penWidth'?'4':id==='eraserWidth'?'19':'65',
          textContent:'',style:{},dataset:{},type:'range',checked:false,
          classList:{add(){},remove(){},toggle(){},contains(){return false;}},
          getContext(){return paint;},getBoundingClientRect(){return {left:10,top:20,width:300,height:220};},
          setPointerCapture(){},releasePointerCapture(){},querySelectorAll(){return [];},
          addEventListener(){},setAttribute(){},remove(){},focus(){}
        });return elements.get(id);}
        let temporaryId=0;globalThis.document={getElementById:element,createElement:()=>element('temporary-'+temporaryId++),
          querySelectorAll:()=>[],querySelector:()=>element('tools'),body:{classList:{toggle(){}},style:{setProperty(){}}}};
        globalThis.Image=class{constructor(){this.complete=true;this.naturalWidth=1;this.naturalHeight=1;}};
        globalThis.confirm=()=>true;
        globalThis.memory=new Map();
        '''
        source = '\n'.join((PUBLIC / name).read_text() for name in ['version.js', 'library.js', 'storage.js', 'pwa.js', 'suggest.js', 'assist.js', 'app.js'])
        source = source.removesuffix('startup();\n')
        self.evaluate(mocks + source + '''
          TouchStore.get=async id=>memory.has(id)?clone(memory.get(id)):null;
          TouchStore.all=async()=>[...memory.values()].map(clone);
          TouchStore.put=async p=>{TouchStore.validateProjects([p]);memory.set(p.id,clone(p));return true;};
          TouchStore.idle=async()=>{};TouchStore.setSetting=async()=>{};
          TouchStore.safetyCopy=async()=>{};
          function assert(ok,message){if(!ok)throw Error(message);}
        ''')

    def tearDown(self):
        self.js.JSGlobalContextRelease(self.context)

    def run_async(self, body):
        self.evaluate('(async()=>{' + body + ';globalThis.testResult="ok";})().catch(e=>globalThis.testResult="FALHA: "+e.message)')
        self.assertEqual(self.evaluate('globalThis.testResult'), 'ok')

    def test_pointer_coordinates_zoom_and_smoothing(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);view={zoom:2,px:20,py:10};
          const p=pointFromEvent({clientX:160,clientY:130,pressure:.75});
          assert(p.x===140&&p.y===105&&p.p===.75,'Coordenadas com zoom');
          const input=[{x:0,y:0,p:.5},{x:10,y:15,p:.7},{x:30,y:0,p:1}],before=JSON.stringify(input);
          const output=smoothNew(input,65);
          assert(JSON.stringify(input)===before,'Suavização modificou pontos brutos');
          assert(output[0].x===0&&output[2].x===30,'Extremidades modificadas');
          assert(output[1].p===.7,'Pressão modificada');
        ''')

    def test_stroke_eraser_undo_redo_and_navigation(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);
          const ev=(id,x,y)=>({pointerId:id,pointerType:'touch',button:0,clientX:x,clientY:y,pressure:.6,preventDefault(){}});
          canvasPointerDown(ev(1,60,70));canvasPointerMove(ev(1,100,100));canvasPointerUp(ev(1,140,130));
          await flushSave();
          assert(project.actions.length===1&&project.actions[0].rawPoints.length===3,'Traço incompleto');
          const recorded=JSON.stringify(project.actions[0]);
          setTool('erase');canvasPointerDown(ev(2,80,80));canvasPointerUp(ev(2,120,100));await flushSave();
          assert(project.actions.length===2&&project.actions[1].type==='erase','Borracha');
          assert(svgArtwork().includes('<mask'),'Máscara SVG');
          performUndo();await flushSave();assert(project.actions.length===1,'Desfazer');
          performRedo();await flushSave();assert(project.actions.length===2,'Refazer');
          assert(JSON.stringify(project.actions[0])===recorded,'Traço anterior modificado');
          await chooseProject(SC_CELLS[1][0]);
          assert(!editedIds.has(activeId),'Abertura marcou célula como editada');
          await chooseProject(SC_CELLS[0][0]);assert(project.actions.length===2,'Persistência simulada');
        ''')

    def test_failed_save_blocks_navigation_and_update(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);const initial=activeId;
          project.notes='teste';const realPut=TouchStore.put;TouchStore.put=async()=>{throw Error('Falha simulada');};
          autoSave();let blocked=false;try{await chooseProject(SC_CELLS[1][0]);}catch{blocked=true;}
          assert(blocked&&activeId===initial&&dirty,'Navegação perdeu edição');
          blocked=false;try{await prepareUpdate();}catch{blocked=true;}
          assert(blocked,'Atualização permitida sem salvar');
          TouchStore.put=realPut;await flushSave();await prepareUpdate();
          assert(!dirty&&!saveError,'Recuperação após falha de gravação');
        ''')

    def test_private_projects_unchanged_on_open(self):
        backup = os.environ.get('TAQUILAB_TEST_BACKUP')
        if not backup:
            self.skipTest('Backup privado externo não fornecido.')
        pack = json.loads(Path(backup).read_text())
        self.evaluate('globalThis.privatePack=' + json.dumps(pack))
        self.run_async('''
          TouchStore.validateProjects(privatePack.projects);
          for(const p of privatePack.projects)memory.set(p.id,clone(p));
          refreshMetadata(await storageAll());
          const before=TouchStore.stable(await storageAll());
          for(const p of privatePack.projects)await chooseProject(p.id);
          assert(TouchStore.stable(await storageAll())===before,'Abertura alterou desenhos');
          assert(activeId===privatePack.projects.at(-1).id,'Último registro');
        ''')

    def test_assisted_selection_accept_undo_and_redo(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);
          const original=TouchStore.stable(project),guide=TouchStore.stable(project.guide);
          beginPreview();assert(preview,'Prévia não abriu');
          assert(TouchStore.stable(project)===original,'Prévia alterou o projeto');
          assert(memory.size===0,'Prévia persistiu desenho');
          selectedParts.clear();acceptProposal();assert(project.actions.length===0,'Aceitou sem seleção');
          selectedParts.add(0);$('assistWidth').value='7';
          const expected=proposal();acceptProposal();await flushSave();
          assert(project.actions.length===1&&project.actions[0].width===7,'Seleção/espessura');
          assert(TouchStore.stable(project.actions)===TouchStore.stable(expected),'Traços diferentes da prévia');
          assert(TouchStore.stable(project.guide)===guide,'Aceitação alterou a referência');
          assert(filled.size===1,'Progresso não atualizado');
          const accepted=TouchStore.stable(project.actions);beginPreview();acceptProposal();
          assert(TouchStore.stable(project.actions)===accepted,'Sobrescreveu desenho existente');
          assert(svgArtwork().includes('stroke-width="7"'),'SVG não inclui sugestão');
          performUndo();await flushSave();assert(!filled.size&&project.actions.length===0,'Desfazer');
          performRedo();await flushSave();assert(filled.size===1,'Refazer progresso');
          assert(TouchStore.stable(project.actions)===accepted,'Refazer alterou coordenadas');
          appLoaded=true;filterPage='todo';renderLibrary();
          assert(libraryMatches.length===770&&!libraryMatches.includes(activeId),'Filtro de pendências');
          await nextAssistedPending();assert(activeId===SC_CELLS[1][0],'Próxima pendência');
        ''')

    def test_assisted_alignment_and_existing_drawings(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);selectedParts=new Set([0]);$('assistWidth').value='4';
          const [u,v]=drafts[activeId][1][0][0];
          for(const rotation of [0,90,-15,180])for(const flipX of [false,true])for(const flipY of [false,true]){
            project.guide={...project.guide,x:123,y:234,scale:3.75,rotation,flipX,flipY};
            const g=project.guide,a=rotation*Math.PI/180,x=v*g.scale*(flipX?-1:1),y=-u*g.scale*(flipY?-1:1);
            const p=proposal()[0].points[0];
            assert(Math.abs(p.x-(g.x+x*Math.cos(a)-y*Math.sin(a)))<.001,'Alinhamento X');
            assert(Math.abs(p.y-(g.y+x*Math.sin(a)+y*Math.cos(a)))<.001,'Alinhamento Y');
          }
          for(const action of [
            {type:'pen',width:3,points:[{x:20,y:20,p:.7}]},
            {type:'erase',width:8,points:[{x:20,y:20,p:.7}]}]){
            project.actions=[action];const before=TouchStore.stable(project);preview=false;
            beginPreview();acceptProposal();
            assert(!preview&&TouchStore.stable(project)===before,'Alterou desenho anterior');
          }
          project.actions=[];project.baseHidden=false;beginPreview();assert(!preview,'Substituiu vetor visível');
        ''')

    def test_smooth_last_preserves_raw_points_pressure_and_undo(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);
          project.actions=[{type:'pen',width:6,pressure:true,annotation:'preserve',
            points:[{x:100,y:100,p:.4},{x:130,y:180,p:.9},{x:180,y:100,p:.6}]}];
          const original=TouchStore.stable(project.actions),raw=clone(project.actions[0].points);
          smoothLastStroke();await flushSave();const edited=TouchStore.stable(project.actions);
          assert(TouchStore.stable(project.actions[0].rawPoints)===TouchStore.stable(raw),'Pontos originais');
          assert(project.actions[0].points[1].p===.9&&project.actions[0].pressure,'Pressão');
          assert(project.actions[0].width===6&&project.actions[0].annotation==='preserve','Propriedades adicionais');
          assert(project.actions[0].points[1].y!==raw[1].y,'Suavização não aplicada');
          performUndo();await flushSave();assert(TouchStore.stable(project.actions)===original,'Desfazer suavização');
          performRedo();await flushSave();assert(TouchStore.stable(project.actions)===edited,'Refazer suavização');
        ''')

    def test_cancelled_pointer_keeps_last_guide_position(self):
        self.run_async('''
          await chooseProject(SC_CELLS[0][0]);setTool('guide');
          const event=(type,x,y)=>({type,pointerId:8,pointerType:'touch',button:0,clientX:x,clientY:y,preventDefault(){}});
          for(const type of ['pointercancel','lostpointercapture']){
            canvasPointerDown(event('pointerdown',60,70));canvasPointerMove(event('pointermove',100,100));
            const before=clone(project.guide);
            canvasPointerUp(event(type,0,0));await flushSave();
            assert(TouchStore.stable(project.guide)===TouchStore.stable(before),'Interrupção do toque deslocou a referência');
          }
          assert(project.actions.length===0,'Mover a foto criou um traço');
        ''')
