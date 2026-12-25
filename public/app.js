'use strict';

// TaquiLab Touch: original PDF crops rendered as blue bitmap guides, as in APK 0.4.
// User edits are non-destructive SVG paths + masks, and are separate from the scanned source.
const $ = id => document.getElementById(id);
const STAGE={w:600,h:440,ratio:2};
const tableById = new Map(SC_CELLS.map(c=>[c[0],c]));
const sourceImageCache=new Map();
let project=null,activeId=null,tool='pen',actions=[],undo=[],redo=[],working=null,activePointer=null;
let view={zoom:1,px:0,py:0}, db=null, memoryStorage=false, appLoaded=false, pressureEnabled=false, onlyStylus=false;
let filterPage='all', filterText='', listLimit=42, editedIds=new Set(), customIds=[];
const volatileProjects=new Map();
const projectMeta=new Map();
let selectionQueue=Promise.resolve();
const canvas=$('drawCanvas'),ctx=canvas.getContext('2d',{alpha:true});
const artCanvas=document.createElement('canvas');artCanvas.width=1200;artCanvas.height=880;
const art=artCanvas.getContext('2d',{alpha:true,willReadFrequently:false});
const ghostCache=new Map(),guideInkCache=new Map();
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const round=(v,n=2)=>Math.round(v*10**n)/10**n;
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function status(message){$('status').textContent=message;}
function normalize(s){return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();}
function getCell(id){return tableById.get(id)||null;}
function labelForCell(c){return `Pág. ${c[2]} · ${c[3]} → ${c[4]}`;}
function currentTitle(){return project?.name||'Novo taquigrama';}
function baseMarkup(c){return `<svg xmlns="http://www.w3.org/2000/svg" width="${c[5]}" height="${c[6]}" viewBox="0 0 ${c[5]} ${c[6]}"><path d="${c[7]}" fill="#18383d" fill-rule="evenodd"/></svg>`;}
function makeBase(c){const scale=clamp(Math.min(340/c[5],310/c[6]),2.7,5.6);return {kind:'table',w:c[5],h:c[6],d:c[7],mode:'fill',x:round((600-c[5]*scale)/2),y:round((440-c[6]*scale)/2),scale:round(scale,4),rotation:0,lineWidth:2.7};}
function initialGuide(c){const s=clamp(Math.min(385/c[5],300/c[6]),1,7);return {x:300,y:220,scale:round(s,4),rotation:0,flipX:false,flipY:false,opacity:.48,visible:true,trim:true};}
function newCellProject(c){return {schema:'taquilab.touch.project.v1',id:c[0],name:`${c[3]} → ${c[4]}`,source:{kind:'scolastico-table',page:c[2],row:c[3],col:c[4],table:c[1]},base:makeBase(c),baseHidden:true,guide:initialGuide(c),smoothing:65,actions:[],notes:'',updatedAt:null};}
function newBlankProject(id,name){return {schema:'taquilab.touch.project.v1',id,name,source:{kind:'personal'},base:null,baseHidden:false,actions:[],notes:'',updatedAt:null};}
function clone(o){return JSON.parse(JSON.stringify(o));}
function snapshot(){return JSON.stringify({actions:project.actions,base:project.base,baseHidden:project.baseHidden,guide:project.guide,smoothing:project.smoothing});}
function pushUndo(){undo.push(snapshot());if(undo.length>65)undo.shift();redo=[];updateUndoButtons();}
function restoreSnapshot(s){const v=JSON.parse(s);project.actions=v.actions;project.base=v.base;project.baseHidden=v.baseHidden;project.guide=v.guide;project.smoothing=v.smoothing;syncGuide();renderBase();drawScene();updateUndoButtons();autoSave();}
function updateUndoButtons(){$('undo').disabled=!undo.length;$('redo').disabled=!redo.length;}
function performUndo(){if(!undo.length)return;redo.push(snapshot());restoreSnapshot(undo.pop());status('Alteração desfeita.');}
function performRedo(){if(!redo.length)return;undo.push(snapshot());restoreSnapshot(redo.pop());status('Alteração refeita.');}

let dirty=false,revision=0,savePromise=Promise.resolve(),saveError=null;
function reportError(error){console.error(error);status(error.message||String(error));$('saveLabel').textContent=dirty?'Falha ao salvar — exporte um backup':'Verifique o aviso';}
function autoSave(){
 if(!project)return;
 countProject(project);assistUI();
 dirty=true;revision++;project.updatedAt=new Date().toISOString();
 const item=clone(project),rev=revision;
 $('saveLabel').textContent='Salvando…';
 savePromise=savePromise.catch(()=>{}).then(()=>storagePut(item)).then(()=>{
  if(project?.id===item.id&&revision===rev){dirty=false;saveError=null;$('saveLabel').textContent='Salvo e verificado neste aparelho';}
  editedIds.add(item.id);if(!getCell(item.id)&&!customIds.includes(item.id))customIds.unshift(item.id);renderLibrary();
 }).catch(error=>{saveError=error;reportError(error);throw error;});
 savePromise.catch(()=>{});
 return savePromise;
}
function finishPointer(){if(activePointer!==null)canvasPointerUp({pointerId:activePointer,preventDefault(){}});}
async function flushSave(){
 finishPointer();
 try{await savePromise;}catch(error){if(!dirty)throw error;}
 if(project&&dirty){const p=clone(project),rev=revision;await storagePut(p);if(project?.id===p.id&&revision===rev){dirty=false;saveError=null;savePromise=Promise.resolve();editedIds.add(p.id);$('saveLabel').textContent='Salvo e verificado neste aparelho';}}
 await TouchStore.idle();
 if(dirty||saveError)throw saveError||Error('Há alterações ainda não persistidas.');
}
function chooseProject(id){selectionQueue=selectionQueue.catch(()=>{}).then(()=>selectProject(id));return selectionQueue;}
async function selectProject(id){if(activeId===id)return;await flushSave();let p=await storageGet(id);const c=getCell(id);if(!p)p=c?newCellProject(c):newBlankProject(id, 'Novo taquigrama');
 preview=false;selectedParts.clear();activeId=id;project=p;dirty=false;assistUI();syncGuide();undo=[];redo=[];actions=project.actions;view={zoom:1,px:0,py:0};updateUndoButtons();updateHeader();renderBase();drawScene();renderLibrary();cxSyncActive();$('library').classList.remove('mobile-open');$('libOpen').textContent='Biblioteca';$('status').textContent='Redesenhe sobre o recorte do PDF. A borracha preserva a referência azul.';await TouchStore.setSetting('activeProject',id);}
function referenceCell(){return getCell(activeId)||getCell(project?.source?.fromProject)||
 (activeId?.startsWith('recovered:')&&project?.source?.kind==='scolastico-table'?
 SC_CELLS.find(c=>c[2]===project.source.page&&c[3]===project.source.row&&c[4]===project.source.col):null);}
function defaultGuide(){const c=referenceCell();return c?initialGuide(c):{x:300,y:220,scale:4,rotation:0,flipX:false,flipY:false,opacity:.48,visible:false,trim:true};}
function currentGuide(){return project?.guide||(referenceCell()?initialGuide(referenceCell()):null);}
function syncGuide(){if(!project)return;const g=project.guide||defaultGuide();for(const [id,key] of Object.entries({guideVisible:'visible',guideTrim:'trim',guideOpacity:'opacity',guideRotation:'rotation',guideScale:'scale',guideX:'x',guideY:'y',guideFlipX:'flipX',guideFlipY:'flipY'})){const el=$(id);if(el.type==='checkbox')el.checked=key==='trim'?g[key]!==false:!!g[key];else el.value=g[key];}$('smoothing').value=project.smoothing??65;$('smoothingLabel').textContent=(project.smoothing??65)+'%';$('ghost').checked=!!g.visible;$('ghost').disabled=!referenceCell();$('reference').style.transform=`rotate(${g.rotation||0}deg) scale(${g.flipX?-1:1},${g.flipY?-1:1})`;document.querySelectorAll('[data-guide]').forEach(b=>b.disabled=!referenceCell());}
function bindGuide(){for(const [id,key] of Object.entries({guideVisible:'visible',guideTrim:'trim',guideOpacity:'opacity',guideRotation:'rotation',guideScale:'scale',guideX:'x',guideY:'y',guideFlipX:'flipX',guideFlipY:'flipY'})){const el=$(id);el.addEventListener('pointerdown',()=>{if(project)pushUndo();});el.addEventListener('keydown',()=>{if(project)pushUndo();});el.addEventListener('input',()=>{if(!project)return;if(!project.guide)project.guide=defaultGuide();project.guide[key]=el.type==='checkbox'?el.checked:Number(el.value);syncGuide();drawScene();autoSave();});}$('guideReset').onclick=()=>transformGuide('center');$('smoothing').addEventListener('pointerdown',()=>{if(project)pushUndo();});$('smoothing').addEventListener('keydown',()=>{if(project)pushUndo();});$('smoothing').oninput=()=>{if(!project)return;project.smoothing=Number($('smoothing').value);$('smoothingLabel').textContent=project.smoothing+'%';autoSave();};}
function smoothNew(points,strength){let out=points.map(p=>({...p}));const alpha=Number(strength)/100*.5;for(let pass=0;pass<3;pass++){const old=out;out=old.map((p,i)=>i===0||i===old.length-1?p:{...p,x:round(p.x*(1-2*alpha)+alpha*(old[i-1].x+old[i+1].x),3),y:round(p.y*(1-2*alpha)+alpha*(old[i-1].y+old[i+1].y),3)});}return out;}
function smoothLastStroke(){
 if(!project||!TouchStore.writable||interactionBusy||activePointer!==null)return;
 let index=project.actions.length-1;while(index>=0&&project.actions[index].type!=='pen')index--;
 if(index<0)return status('Faça um traço antes de aplicar a suavização.');
 pushUndo();const action=project.actions[index];action.rawPoints=action.rawPoints||clone(action.points);
 action.smooth=project.smoothing??65;action.points=smoothNew(action.rawPoints,action.smooth);
 drawScene();autoSave();status('Último traço suavizado. Os pontos originais continuam no JSON; você pode desfazer.');
}
function updateHeader(){const c=referenceCell();$('artName').textContent=project.name;$('artSource').textContent=c?`Scolástico · pág. ${c[2]} · linha ${c[3]} · coluna ${c[4]}`:project.source?.kind==='import'?'Importação de calibração':project.source?.kind==='contextual-variant'?'Variação contextual editável':'Desenho pessoal';
 $('reference').src=c?c[8]:'';$('reference').style.display=c?'block':'none';$('referenceMessage').textContent=c?'Original da célula, preservado para comparar.':'Desenho sem referência escaneada.';$('originTag').textContent=c?(project.actions.length?'Traços registrados · revisão humana':!project.baseHidden?'Vetor antigo visível · referência preservada':editedIds.has(activeId)?'Registro sem traço · referência do PDF':'Referência do PDF · sem registro salvo'):project.contextVariant?(project.contextVariant.isDefault?'Variação padrão deste contexto':'Variação contextual'):'Projeto pessoal';$('saveLabel').textContent='Pronto';$('nameEdit').value=project.name;$('notesEdit').value=project.notes||'';}
function imageFromSvg(base){if(!base)return null;const key=[base.kind,base.w,base.h,base.d,base.mode,base.lineWidth].join('|');if(sourceImageCache.has(key))return sourceImageCache.get(key);
 const shape=base.mode==='stroke'?`<path d="${esc(base.d)}" fill="none" stroke="#18383d" stroke-width="${Number(base.lineWidth)||2.7}" stroke-linecap="round" stroke-linejoin="round"/>`:`<path d="${esc(base.d)}" fill="#18383d" fill-rule="evenodd"/>`;
 const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${base.w}" height="${base.h}" viewBox="0 0 ${base.w} ${base.h}">${shape}</svg>`;
 const img=new Image();img.onload=()=>drawScene();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);sourceImageCache.set(key,img);return img;}
function renderBase(){if(project?.base&&!project.baseHidden)imageFromSvg(project.base);}
function drawBase(ctx0){const b=project?.base;if(!b||project.baseHidden)return;const img=imageFromSvg(b);if(!img?.complete||!img.naturalWidth)return;ctx0.save();ctx0.translate(b.x,b.y);ctx0.rotate((b.rotation||0)*Math.PI/180);ctx0.scale(b.scale,b.scale);ctx0.drawImage(img,0,0,b.w,b.h);ctx0.restore();}
function smoothCanvasPath(c,pts){if(!pts.length)return;c.beginPath();c.moveTo(pts[0].x,pts[0].y);if(pts.length===1){c.lineTo(pts[0].x+.01,pts[0].y+.01);return;}
 for(let i=1;i<pts.length-1;i++){const mid={x:(pts[i].x+pts[i+1].x)/2,y:(pts[i].y+pts[i+1].y)/2};c.quadraticCurveTo(pts[i].x,pts[i].y,mid.x,mid.y);}c.lineTo(pts[pts.length-1].x,pts[pts.length-1].y);}
function applyAction(c,a){if(!a.points?.length)return;c.save();c.lineCap='round';c.lineJoin='round';c.globalCompositeOperation=a.type==='erase'?'destination-out':'source-over';c.strokeStyle=a.type==='erase'?'#000':'#15393f';c.fillStyle=c.strokeStyle;
 if(a.pressure&&a.points.length>1){const pts=a.points;for(let i=1;i<pts.length;i++){const p=pts[i-1],q=pts[i],pressure=clamp(((p.p||.5)+(q.p||.5))/2,.1,1);c.lineWidth=a.width*(.45+pressure*.9);c.beginPath();c.moveTo(p.x,p.y);c.lineTo(q.x,q.y);c.stroke();}}else{c.lineWidth=a.width;smoothCanvasPath(c,a.points);c.stroke();}c.restore();}
function drawArtwork(){if(!project)return;art.setTransform(1,0,0,1,0,0);art.clearRect(0,0,artCanvas.width,artCanvas.height);art.setTransform(2,0,0,2,0,0);drawBase(art);for(const act of project.actions)applyAction(art,act);if(working)applyAction(art,working);}
function ghostImageForCell(c){if(!c)return null;if(!ghostCache.has(c[0])){const img=new Image();img.onload=()=>{makeInkGuide(c);drawScene();};ghostCache.set(c[0],img);img.src=c[8];}return ghostCache.get(c[0]);}
// The paper is made transparent, leaving only the source's ink in blue.
// This is a visual guide, never part of the user's SVG stroke export.
function makeInkGuide(c,trim=true){if(!c)return null;const cacheKey=c[0]+'|'+(trim?'trim':'full');const cached=guideInkCache.get(cacheKey);if(cached)return cached;
 const img=ghostImageForCell(c);if(!img?.complete||!img.naturalWidth)return null;
 const cn=document.createElement('canvas');cn.width=img.naturalWidth;cn.height=img.naturalHeight;
 const ct=cn.getContext('2d',{willReadFrequently:true});ct.drawImage(img,0,0);
 const pixels=ct.getImageData(0,0,cn.width,cn.height),dat=pixels.data;
 for(let j=0;j<dat.length;j+=4){const lum=.2126*dat[j]+.7152*dat[j+1]+.0722*dat[j+2];
   const px=(j/4)%cn.width,py=Math.floor((j/4)/cn.width);
   const mx=Math.max(2,Math.round(cn.width*.055)),my=Math.max(2,Math.round(cn.height*.045));
   const atFrame=trim&&(px<mx||py<my||px>=cn.width-mx||py>=cn.height-my);
   dat[j]=17;dat[j+1]=115;dat[j+2]=168;dat[j+3]=atFrame?0:Math.round(clamp((221-lum)*4,0,255)*(dat[j+3]/255));}
 ct.putImageData(pixels,0,0);guideInkCache.set(cacheKey,cn);return cn;
}
function drawGuide(c){const cell=referenceCell(),g=currentGuide();if(!cell||!g||!g.visible)return;
 const img=makeInkGuide(cell,g.trim!==false);if(!img)return;
 c.save();c.globalAlpha=clamp(g.opacity??.48,.05,1);c.translate(g.x,g.y);c.rotate((g.rotation||0)*Math.PI/180);
 c.scale(g.scale*(g.flipX?-1:1),g.scale*(g.flipY?-1:1));c.drawImage(img,-cell[5]/2,-cell[6]/2,cell[5],cell[6]);c.restore();
}
function transformGuide(type){const g=currentGuide();if(!g){status('Este taquigrama não possui foto de referência.');return;}pushUndo();project.guide=g;
 if(type==='rotleft')g.rotation=(g.rotation||0)-90;
 if(type==='rotright')g.rotation=(g.rotation||0)+90;
 if(type==='fineleft')g.rotation=(g.rotation||0)-5;
 if(type==='fineright')g.rotation=(g.rotation||0)+5;
 if(type==='flipx')g.flipX=!g.flipX;
 if(type==='flipy')g.flipY=!g.flipY;
 if(type==='smaller')g.scale=round(clamp(g.scale/1.15,.2,25),4);
 if(type==='larger')g.scale=round(clamp(g.scale*1.15,.2,25),4);
 if(type==='center'){const cell=referenceCell();const z=initialGuide(cell);g.x=z.x;g.y=z.y;g.scale=z.scale;}
 g.rotation=((g.rotation%360)+360)%360;
 syncGuide();drawScene();autoSave();}
function drawScene(){if(!project)return;drawArtwork();ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);ctx.setTransform(2*view.zoom,0,0,2*view.zoom,2*view.px,2*view.py);
 drawGuide(ctx);ctx.drawImage(artCanvas,0,0,600,440);paintPreview();}
function pointFromEvent(e){const r=canvas.getBoundingClientRect();let x=(e.clientX-r.left)*600/r.width,y=(e.clientY-r.top)*440/r.height;return {x:round((x-view.px)/view.zoom,3),y:round((y-view.py)/view.zoom,3),p:e.pressure&&e.pressure>0?round(e.pressure,3):.5};}
function canvasPointerDown(e){if(!project||!TouchStore.writable||interactionBusy)return;if(onlyStylus&&e.pointerType!=='pen')return;if(activePointer!==null||e.button>0)return;activePointer=e.pointerId;try{canvas.setPointerCapture(e.pointerId);}catch{}e.preventDefault();
 const p=pointFromEvent(e);working=null;
 if(tool==='hand'){working={type:'hand',sx:e.clientX,sy:e.clientY,px:view.px,py:view.py};return;}
 if(tool==='guide'){const g=currentGuide();if(!g){activePointer=null;return status('Não há recorte de referência neste projeto.');}pushUndo();project.guide=g;working={type:'guide',sx:e.clientX,sy:e.clientY,gx:g.x,gy:g.y};return;}
 if(tool==='move'){pushUndo();working={type:'move',sx:p.x,sy:p.y,bx:project.base?.x||0,by:project.base?.y||0};return;}
 pushUndo();working={type:tool==='erase'?'erase':'pen',points:[p],width:tool==='erase'?Number($('eraserWidth').value):Number($('penWidth').value),pressure:tool==='pen'&&pressureEnabled};drawScene();}
function canvasPointerMove(e){if(activePointer!==e.pointerId||!working)return;e.preventDefault();if(working.type==='hand'){const r=canvas.getBoundingClientRect();view.px=working.px+(e.clientX-working.sx)*600/r.width;view.py=working.py+(e.clientY-working.sy)*440/r.height;drawScene();return;}
 if(working.type==='move'){if(!project.base)return;const p=pointFromEvent(e);project.base.x=round(working.bx+p.x-working.sx);project.base.y=round(working.by+p.y-working.sy);drawScene();return;}
 if(working.type==='guide'){const r=canvas.getBoundingClientRect(),g=project.guide;g.x=round(working.gx+(e.clientX-working.sx)*600/(r.width*view.zoom));g.y=round(working.gy+(e.clientY-working.sy)*440/(r.height*view.zoom));syncGuide();drawScene();return;}
 const events=e.getCoalescedEvents?.()||[];for(const ev of events.length?events:[e]){const p=pointFromEvent(ev),pts=working.points,q=pts[pts.length-1];if(Math.hypot(q.x-p.x,q.y-p.y)>=.65)pts.push(p);}drawScene();}
function canvasPointerUp(e){if(activePointer!==e.pointerId)return;if(e.type!=='pointercancel'&&e.type!=='lostpointercapture'&&Number.isFinite(e.clientX)&&Number.isFinite(e.clientY))canvasPointerMove(e);e.preventDefault();activePointer=null;try{canvas.releasePointerCapture(e.pointerId);}catch{}if(!working)return;const w=working;working=null;if(w.type==='hand'){drawScene();return;}if(w.type==='move'||w.type==='guide'){drawScene();autoSave();return;}w.rawPoints=w.points.map(p=>({...p}));w.smooth=project.smoothing??65;if(w.type==='pen')w.points=smoothNew(w.rawPoints,w.smooth);project.actions.push(w);drawScene();autoSave();status(w.type==='erase'?'Trecho apagado — você pode desfazer.':'Traço registrado e editável.');}
function setTool(t){tool=t;for(const x of document.querySelectorAll('[data-tool]'))x.classList.toggle('active',x.dataset.tool===t);$('paper').classList.toggle('mode-erase',t==='erase');$('paper').classList.toggle('mode-hand',t==='hand'||t==='move'||t==='guide');$('canvasTool').textContent=({pen:'Desenhar',erase:'Apagar trechos',hand:'Mover tela',move:'Mover vetor antigo',guide:'Mover referência'}[t]);}
function saveNotes(){if(!project)return;project.name=$('nameEdit').value.trim()||project.name;project.notes=$('notesEdit').value;updateHeader();autoSave();renderLibrary();}
function transformBase(type){if(!project.base){status('Este desenho não possui vetor de referência para transformar.');return;}pushUndo();const b=project.base;
 if(type==='rotleft')b.rotation=(b.rotation||0)-15;
 if(type==='rotright')b.rotation=(b.rotation||0)+15;
 if(type==='larger')b.scale=round(b.scale*1.12,4);
 if(type==='smaller')b.scale=round(b.scale/1.12,4);
 drawScene();autoSave();}
function changeView(d){view.zoom=clamp(round(view.zoom*d,3),.5,4);drawScene();$('zoomValue').textContent=Math.round(view.zoom*100)+'%';}
function clearCanvasAction(){if(!project||!confirm('Apagar o desenho atual? O histórico de desfazer ainda poderá recuperá-lo.'))return;pushUndo();project.actions=[];project.baseHidden=true;drawScene();autoSave();status('Desenho limpo. Use Desfazer para recuperar.');}
function restoreOriginal(){if(!project||!confirm('Mostrar o vetor automático antigo e limpar seus traços neste projeto? Use apenas para consulta. Você poderá desfazer.'))return;pushUndo();const c=getCell(activeId);project.base=c?makeBase(c):null;project.baseHidden=false;project.actions=[];renderBase();drawScene();autoSave();status('Vetor antigo disponível para consulta. O recorte do PDF permanece na guia.');}
function toggleBase(){if(!project?.base)return;pushUndo();project.baseHidden=!project.baseHidden;drawScene();autoSave();status(project.baseHidden?'Vetor original oculto.':'Vetor original visível.');}

// SVG export preserves base contour as vectors and destructive erasure as SVG masks.
function pathFromPoints(pts){if(!pts?.length)return '';const p=pts;let s=`M ${round(p[0].x)} ${round(p[0].y)}`;if(p.length===1)return s+` l 0.02 0.02`;
 for(let i=1;i<p.length-1;i++){const mid={x:(p[i].x+p[i+1].x)/2,y:(p[i].y+p[i+1].y)/2};s+=` Q ${round(p[i].x)} ${round(p[i].y)} ${round(mid.x)} ${round(mid.y)}`;}
 s+=` L ${round(p[p.length-1].x)} ${round(p[p.length-1].y)}`;return s;}
function svgStroke(a,color){if(a.pressure){return a.points.slice(1).map((p,i)=>{const q=a.points[i],pres=clamp((p.p+q.p)/2,.1,1);return `<path d="M ${round(q.x)} ${round(q.y)} L ${round(p.x)} ${round(p.y)}" fill="none" stroke="${color}" stroke-width="${round(a.width*(.45+pres*.9))}" stroke-linecap="round"/>`}).join('');}
 return `<path d="${pathFromPoints(a.points)}" fill="none" stroke="${color}" stroke-width="${a.width}" stroke-linecap="round" stroke-linejoin="round"/>`;}
function svgArtwork(){if(!project)return '';const p=project,b=p.base,drawables=[];if(b&&!p.baseHidden){const shape=b.mode==='stroke'?`<path d="${esc(b.d)}" fill="none" stroke="#15393f" stroke-width="${b.lineWidth||2.7}" stroke-linecap="round" stroke-linejoin="round"/>`:`<path d="${esc(b.d)}" fill="#15393f" fill-rule="evenodd"/>`;
 drawables.push({idx:-1,svg:`<g transform="translate(${round(b.x)} ${round(b.y)}) rotate(${round(b.rotation||0)}) scale(${round(b.scale,4)})">${shape}</g>`});}
 p.actions.forEach((a,i)=>{if(a.type==='pen')drawables.push({idx:i,svg:svgStroke(a,'#15393f')});});
 const defs=[],pieces=[];drawables.forEach((a,j)=>{const erasers=p.actions.slice(a.idx+1).filter(x=>x.type==='erase');const id='m'+j;
 if(erasers.length){defs.push(`<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-50" y="-50" width="700" height="540"><rect x="-50" y="-50" width="700" height="540" fill="#fff"/>${erasers.map(x=>svgStroke(x,'#000')).join('')}</mask>`);pieces.push(`<g mask="url(#${id})">${a.svg}</g>`);}else pieces.push(a.svg);});
 return `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="600" height="440" viewBox="0 0 600 440"><title>${esc(p.name)}</title><desc>TaquiLab Touch · gestos vetoriais editáveis · ${esc(p.source?.kind||'')}</desc><defs>${defs.join('')}</defs>${pieces.join('')}</svg>`;}
function filename(ext){const name=(project?.name||'taquigrama').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9-]+/g,'-').slice(0,35)||'taquigrama';return `taquilab_${name}_${Date.now()}.${ext}`;}
async function shareOrDownload(blob,name){try{if(navigator.canShare&&navigator.share){const f=new File([blob],name,{type:blob.type});if(navigator.canShare({files:[f]})){await navigator.share({files:[f],title:'TaquiLab Touch'});status('Arquivo enviado à folha de compartilhamento.');return;}}}catch(err){if(err.name==='AbortError')return;}
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),18000);status('Arquivo preparado para salvar ou compartilhar.');}
async function exportSvg(){const blob=new Blob([svgArtwork()],{type:'image/svg+xml'});await shareOrDownload(blob,filename('svg'));}
async function exportPng(){drawArtwork();const blob=await new Promise(resolve=>artCanvas.toBlob(resolve,'image/png'));if(blob)await shareOrDownload(blob,filename('png'));}
async function exportCompare(){
 finishPointer();const image=ghostImageForCell(referenceCell());if(image?.decode)await image.decode();
 drawArtwork();const output=document.createElement('canvas');output.width=1200;output.height=880;
 const context=output.getContext('2d');context.fillStyle='#fffefa';context.fillRect(0,0,1200,880);
 context.setTransform(2,0,0,2,0,0);drawGuide(context);context.setTransform(1,0,0,1,0,0);context.drawImage(artCanvas,0,0);
 const blob=await new Promise(resolve=>output.toBlob(resolve,'image/png'));if(blob)await shareOrDownload(blob,filename('png'));
}
async function exportProject(){if(!project)return;finishPointer();await flushSave();await shareOrDownload(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}),filename('json'));}
async function exportAll(){
 finishPointer();let persisted=true;try{await flushSave();}catch{persisted=false;}
 const projects=await storageAll();
 if(project&&dirty){const i=projects.findIndex(p=>p.id===project.id);if(i<0)projects.push(clone(project));else projects[i]=clone(project);}
 const pack={schema:'taquilab.touch.bundle.v1',version:APP_VERSION,source:'TaquiLab Touch · Scolástico · PWA',exportedAt:new Date().toISOString(),projects};
 await shareOrDownload(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}),'taquilab_touch_backup_'+Date.now()+'.json');
 status(`Backup de ${projects.length} projeto(s) preparado.${persisted?'':' Inclui alterações pendentes que não foram gravadas no aparelho.'}`);
}
async function recoverBackup(){
 const pack=await TouchStore.latestSafety();if(!pack)return status('Ainda não há cópias de segurança neste aparelho.');
 await shareOrDownload(new Blob([JSON.stringify(pack,null,2)],{type:'application/json'}),'taquilab_touch_recuperacao_'+Date.now()+'.json');
 status('Cópia anterior preparada. Importe o JSON para restaurar os projetos desejados.');
}
function svgDFromCommands(cmds){return cmds.map(c=>{const p=c.slice(1).map(x=>Number(x));if(c[0]==='M'&&p.length===2)return `M ${p.join(' ')}`;if(c[0]==='L'&&p.length===2)return `L ${p.join(' ')}`;if(c[0]==='C'&&p.length===6)return `C ${p.join(' ')}`;if(c[0]==='Q'&&p.length===4)return `Q ${p.join(' ')}`;return ''}).join(' ');}
function importedCalibration(cal){const d=svgDFromCommands(cal.commands||[]);if(!d)return null;const nums=cal.commands.flatMap(c=>c.slice(1));const X=[],Y=[];cal.commands.forEach(c=>{for(let j=1;j<c.length;j+=2){if(Number.isFinite(c[j])&&Number.isFinite(c[j+1])){X.push(c[j]);Y.push(c[j+1]);}}});
 const minx=X.reduce((a,b)=>Math.min(a,b),Infinity),maxx=X.reduce((a,b)=>Math.max(a,b),-Infinity),miny=Y.reduce((a,b)=>Math.min(a,b),Infinity),maxy=Y.reduce((a,b)=>Math.max(a,b),-Infinity),w=maxx-minx+12,h=maxy-miny+12;
 const localD=cal.commands.map(c=>{const op=c[0];return op+' '+c.slice(1).map((v,i)=>round(v-(i%2?miny:minx)+6,3)).join(' ');}).join(' ');
 const scale=clamp(Math.min(420/w,310/h),.4,3.6),id='import-'+(cal.key||cal.word||'gesto')+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,5);
 const p=newBlankProject(id,cal.word||cal.key||'Calibração importada');p.source={kind:'import',originalSchema:cal.schema||'taquilab.calibration.v3'};p.base={kind:'import',w,h,d:localD,mode:'stroke',lineWidth:cal.metrics?.thickness||2.8,x:round((600-w*scale)/2),y:round((440-h*scale)/2),scale:round(scale,4),rotation:0};p.notes=cal.source||'Importado';return p;}
let interactionBusy=false;
function setBusy(busy){if(busy)document.activeElement?.blur();interactionBusy=busy;assistUI();document.body.classList.toggle('is-busy',busy);$('drawCanvas').setAttribute('aria-busy',String(busy));}
async function importFile(file){
 if(interactionBusy)return;setBusy(true);
 try{
  const data=JSON.parse(await file.text());let arr=[];
  if(data.schema==='taquilab.touch.bundle.v1'&&Array.isArray(data.projects))arr=data.projects;
  else if(data.schema==='taquilab.touch.project.v1')arr=[data];
  else if(data.schema==='taquilab.calibration.v3')arr=[importedCalibration(data)].filter(Boolean);
  else if(data.schema==='taquilab.gesture-library.v1')arr=Object.values(data.calibrations||{}).map(importedCalibration).filter(Boolean);
  else if(data.schema==='taquilab.scolastico-links.v1'){
   for(const [key,val] of Object.entries(data.storedLinks||{})){
    const pts=val.points||[];if(pts.length<2)continue;
    const p=newBlankProject('import-link-'+key+'-'+Date.now().toString(36),val.name||key);
    p.source={kind:'import',originalSchema:data.schema};p.actions=[{type:'pen',points:pts.map(p=>({x:p.x,y:p.y,p:p.p??.5})),width:val.width||4,pressure:false}];
    p.notes=val.notes||'';arr.push(p);
   }
  }else throw Error('Formato desconhecido. Aceito: backup Touch, calibração v3, biblioteca ou ligações Scolástico.');
  TouchStore.validateProjects(arr);
  await selectionQueue.catch(()=>{});await flushSave();
  const before=await storageAll(),ids=new Set(before.map(p=>p.id));
  const conflicts=arr.filter(p=>ids.has(p.id));
  // First confirmation imports only missing IDs. Overwriting needs its own explicit choice.
  if(!confirm(`Importar ${arr.length} projeto(s)? ${conflicts.length} já existe(m). Uma cópia de segurança será salva neste aparelho antes da importação.`))return;
  const replace=conflicts.length?confirm(`Há ${conflicts.length} identificador(es) existente(s). OK: substituir pelos dados do arquivo. Cancelar: manter as edições atuais e importar somente os ausentes.`):false;
  const all=await TouchStore.import(arr,!replace);
  refreshMetadata(all);activeId=null;project=null;
  const latest=arr.filter(p=>!ids.has(p.id)||replace).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))[0];
  const target=latest?.id||before[0]?.id||SC_CELLS[0][0];
  await chooseProject(target);renderLibrary();
  const count=arr.filter(p=>replace||!ids.has(p.id)).length;
  status(`${count} projeto(s) importado(s); ${all.length} salvo(s). Cópia anterior disponível em Recuperar cópia de segurança.`);
 }catch(error){reportError(error instanceof SyntaxError?Error('JSON inválido. Nenhuma alteração foi importada.'):error);}
 finally{setBusy(false);}
}
function refreshMetadata(all){
 filled.clear();all.forEach(countProject);assistUI();
 projectMeta.clear();for(const p of all)projectMeta.set(p.id,{name:p.name,contextVariant:p.contextVariant});
 editedIds=new Set(all.map(p=>p.id));customIds=all.filter(p=>!getCell(p.id)).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||'')).map(p=>p.id);
}

let libraryMatches=[];
function renderLibrary(){if(!appLoaded)return;const q=normalize(filterText),p=filterPage;
 libraryMatches=[...customIds,...SC_CELLS.map(c=>c[0])].filter((id,idx,arr)=>arr.indexOf(id)===idx&&((p==='all'||(p==='mine'&&!getCell(id))||(p==='todo'&&getCell(id)&&!filled.has(id))||(p==='edited'&&editedIds.has(id))||(p==='pending'&&getCell(id)&&!editedIds.has(id))||(getCell(id)?.[1]===p))) );
 if(q)libraryMatches=libraryMatches.filter(id=>{const c=getCell(id);const s=c?labelForCell(c):(projectMeta.get(id)?.name||id);return normalize(s).includes(q);});
 $('libCount').textContent=`${libraryMatches.length} disponíveis · ${editedIds.size} com alterações salvas`;
 $('libraryList').innerHTML=libraryMatches.slice(0,listLimit).map(id=>{const c=getCell(id),vp=projectMeta.get(id),label=c?`${c[3]} → ${c[4]}`:(vp?.name||id.replace(/^new:/,'Novo · '));const png=c?`<img src="${c[8]}" alt="Sinal original" loading="lazy"/>`:'<span class="letters">✒</span>';
 return `<button type="button" class="lib-item${id===activeId?' selected':''}" data-cell="${esc(id)}">${png}<span><b>${esc(label)}</b><small>${c?`Scolástico · pág. ${c[2]}`:id.startsWith('recovered:')?'Recuperado de outro armazenamento':'Criado por você'}${editedIds.has(id)?' · editado':''}</small></span></button>`;}).join('');
 $('loadMore').hidden=libraryMatches.length<=listLimit;
 $('libraryList').querySelectorAll('[data-cell]').forEach(b=>b.onclick=()=>chooseProject(b.dataset.cell).catch(reportError));}
function openLibrary(){const x=$('library');const flag=!x.classList.contains('mobile-open');x.classList.toggle('mobile-open',flag);$('libOpen').textContent=flag?'Fechar':'Biblioteca';}
async function createNew(){await flushSave();const id='new:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,5);const name=prompt('Nome do novo taquigrama:','Meu novo taquigrama');if(name===null)return;const p=newBlankProject(id,name.trim()||'Meu novo taquigrama');await storagePut(p);customIds.unshift(id);editedIds.add(id);await chooseProject(id);status('Novo taquigrama pronto para desenhar.');}
function updateFocusLayout(){const tools=document.querySelector('.tools');document.body.style.setProperty('--focus-tools',Math.ceil(tools.getBoundingClientRect().bottom+12)+'px');drawScene();}
function setupEvents(){bindGuide();setupAssist();window.addEventListener('resize',updateFocusLayout);if('ResizeObserver' in window)new ResizeObserver(updateFocusLayout).observe(document.querySelector('.tools'));for(const eventType of ['click','keydown','beforeinput','input'])document.addEventListener(eventType,e=>{if(interactionBusy&&!e.target.closest('#updateNotice')){e.preventDefault();e.stopImmediatePropagation();}},true);function goCell(dir,pending=false){const list=SC_CELLS;let i=list.findIndex(c=>c[0]===activeId);for(let j=i+dir;j>=0&&j<list.length;j+=dir){if(!pending||!editedIds.has(list[j][0]))return chooseProject(list[j][0]);}status('Não há outra célula nesta direção.');}$('prevCell').onclick=()=>goCell(-1);$('nextCell').onclick=()=>goCell(1);$('nextPending').onclick=()=>goCell(1,true);document.querySelectorAll('[data-tool]').forEach(b=>b.addEventListener('click',()=>setTool(b.dataset.tool)));
 canvas.addEventListener('pointerdown',canvasPointerDown,{passive:false});canvas.addEventListener('pointermove',canvasPointerMove,{passive:false});canvas.addEventListener('pointerup',canvasPointerUp,{passive:false});canvas.addEventListener('pointercancel',canvasPointerUp,{passive:false});canvas.addEventListener('lostpointercapture',canvasPointerUp,{passive:false});canvas.addEventListener('contextmenu',e=>e.preventDefault());
 $('libOpen').onclick=openLibrary;$('newDrawing').onclick=createNew;$('undo').onclick=performUndo;$('redo').onclick=performRedo;
 $('penWidth').oninput=()=>{$('penWidthLabel').textContent=$('penWidth').value;};$('eraserWidth').oninput=()=>{$('eraserWidthLabel').textContent=$('eraserWidth').value;};
 $('pressure').onchange=e=>pressureEnabled=e.target.checked;$('penOnly').onchange=e=>onlyStylus=e.target.checked;
 $('ghost').onchange=e=>{if(!project||!referenceCell())return;pushUndo();if(!project.guide)project.guide=defaultGuide();project.guide.visible=e.target.checked;syncGuide();drawScene();autoSave();};
 $('zoomIn').onclick=()=>changeView(1.2);$('zoomOut').onclick=()=>changeView(1/1.2);$('zoomReset').onclick=()=>{view={zoom:1,px:0,py:0};drawScene();$('zoomValue').textContent='100%';};
 document.querySelectorAll('[data-transform]').forEach(b=>b.onclick=()=>transformBase(b.dataset.transform));document.querySelectorAll('[data-guide]').forEach(b=>b.onclick=()=>transformGuide(b.dataset.guide));
 $('toggleBase').onclick=toggleBase;$('clearAll').onclick=clearCanvasAction;$('resetOriginal').onclick=restoreOriginal;$('smoothLast').onclick=smoothLastStroke;
 $('showFocus').onclick=()=>{const on=document.body.classList.toggle('focus-mode');$('showFocus').textContent=on?'Sair da tela cheia':'Ampliar tela';updateFocusLayout();};
 $('exportSvg').onclick=exportSvg;$('exportPng').onclick=exportPng;$('exportCompare').onclick=exportCompare;$('exportJson').onclick=exportProject;$('exportAll').onclick=exportAll;
 $('importJson').onclick=()=>$('jsonFile').click();$('importJsonBottom').onclick=()=>$('jsonFile').click();$('recoverBackup').onclick=recoverBackup;$('persistentStorage').onclick=requestPersistentStorage;$('jsonFile').onchange=async e=>{const f=e.target.files?.[0];if(f)await importFile(f);e.target.value='';};
 $('search').oninput=e=>{filterText=e.target.value;listLimit=42;renderLibrary();};$('tableFilter').onchange=e=>{filterPage=e.target.value;listLimit=42;renderLibrary();};$('loadMore').onclick=()=>{listLimit+=42;renderLibrary();};
 $('rename').onclick=()=>{$('editModal').classList.add('show');$('nameEdit').focus();};$('cancelEdit').onclick=()=>$('editModal').classList.remove('show');$('saveEdit').onclick=()=>{saveNotes();$('editModal').classList.remove('show');};
 window.addEventListener('keydown',e=>{if(interactionBusy)return;const tag=document.activeElement?.tagName;if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?performRedo():performUndo();}else if(e.key.toLowerCase()==='e')setTool('erase');else if(e.key.toLowerCase()==='p')setTool('pen');});
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushSave().catch(reportError);});window.addEventListener('pagehide',()=>{flushSave().catch(reportError);});window.addEventListener('beforeunload',e=>{if(dirty||activePointer!==null){e.preventDefault();e.returnValue='';}});
 document.querySelectorAll('button,input,select').forEach(el=>{for(const key of ['onclick','onchange']){const handler=el[key];if(handler)el[key]=function(e){try{const value=handler.call(this,e);if(value?.catch)value.catch(reportError);return value;}catch(error){reportError(error);}};}});
}

// CONTEXTUAL VARIANT MANAGER v0.5
// Projects remain normal Touch projects, so old backups still import.
const CX_TOKENS=[...new Set(SC_CELLS.flatMap(c=>[c[3],c[4]]).filter(t=>t!=='inicial'))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
let cxSelectedSource=null;
function cxTokens(text){
 return text.toUpperCase().trim().split(/[\s,;>+→|]+/).filter(Boolean);
}
function cxKey(prefix,next){return cxTokens(prefix).join('|')+'::'+next.toUpperCase().trim()}
function cxContextOf(p){return p?.contextVariant||null}
async function cxAll(){
 const all=await Promise.all([...projectMeta].filter(([id,p])=>p.contextVariant?.key).map(([id])=>storageGet(id)));
 return all.filter(p=>p?.contextVariant?.key);
}
function cxCurrentPrefix(){
 return $('cxPrefix').value.trim().toUpperCase().replace(/\s+/g,' ');
}
function cxCurrentNext(){return $('cxNext').value}
function cxLabel(p){
 const v=p.contextVariant||{};
 return (v.label||p.name)+(v.isDefault?' ★ padrão':'');
}
async function cxRefresh(){
 if(!appLoaded)return;
 const prefix=cxCurrentPrefix(),next=cxCurrentNext(),all=await cxAll(),key=cxKey(prefix,next);
 const matches=all.filter(p=>p.contextVariant.key===key);
 $('cxVariants').innerHTML=matches.length?matches.map(p=>`<option value="${esc(p.id)}">${esc(cxLabel(p))}</option>`).join(''):'<option value="">Nenhuma versão criada</option>';
 if(matches.some(p=>p.id===activeId))$('cxVariants').value=activeId;
 $('cxOpen').disabled=!matches.length;
 $('cxDefault').disabled=!matches.length;
 $('cxContinue').disabled=!matches.length;
 $('cxMatrix').innerHTML=CX_TOKENS.map(t=>{
  const group=all.filter(p=>p.contextVariant.key===cxKey(prefix,t));
  return `<button type="button" data-cxnext="${esc(t)}" class="${t===next?'selected':''}"><b>${esc(t)}</b><small>${group.length?group.length+' versão(ões)':'sem versão'}${group.some(p=>p.contextVariant.isDefault)?' ★':''}</small></button>`;
 }).join('');
 $('cxMatrix').querySelectorAll('[data-cxnext]').forEach(b=>b.onclick=()=>{$('cxNext').value=b.dataset.cxnext;cxRefresh().catch(reportError)});
 $('cxHint').textContent=matches.length?`${matches.length} versão(ões) para ${prefix||'…'} → ${next}. ★ indica o padrão. Escolha e abra para editar no canvas.`:`Ainda não há versões para ${prefix||'…'} → ${next}. Crie uma a partir do desenho atual.`;
}
async function cxCreate(){
 const prefix=cxCurrentPrefix(),next=cxCurrentNext();
 if(!prefix){status('Informe o prefixo, por exemplo S O.');$('cxPrefix').focus();return}
 await flushSave();
 const name=$('cxVariantName').value.trim()||`Forma ${next} · ${new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'})}`;
 const all=await cxAll(),key=cxKey(prefix,next);
 const sourceProject=(cxSelectedSource&&cxSelectedSource!==activeId)?await storageGet(cxSelectedSource):null;
 const base=clone(sourceProject||project||newBlankProject('tmp','Gesto'));
 const id='ctx:'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,7);
 base.id=id;base.name=`${prefix} → ${next} · ${name}`;
 base.source={kind:'contextual-variant',fromProject:project?.id||null};
 base.contextVariant={schema:'taquilab.touch.context.v1',prefix:cxTokens(prefix),next,key,label:name,isDefault:!all.some(p=>p.contextVariant.key===key&&p.contextVariant.isDefault),parentId:project?.id||null,createdAt:new Date().toISOString()};
 base.updatedAt=null;
 await storagePut(base);
 customIds.unshift(id);editedIds.add(id);
 await chooseProject(id);cxSelectedSource=null;
 await cxRefresh();
 status(`Variação “${name}” criada. Redesenhe o círculo e as ligações; depois escolha se será o padrão.`);
}
async function cxOpen(){
 const id=$('cxVariants').value;if(!id)return;
 await chooseProject(id);await cxRefresh().catch(reportError);
}
async function cxDefault(){
 const id=$('cxVariants').value;if(!id)return;
 await flushSave();
 const all=await cxAll(),chosen=all.find(p=>p.id===id);if(!chosen)return;
 for(const p of all.filter(p=>p.contextVariant.key===chosen.contextVariant.key)){
  p.contextVariant.isDefault=p.id===id;
  await storagePut(p);
  if(project?.id===p.id)project.contextVariant.isDefault=p.id===id;
 }
 await cxRefresh();
 status(`Padrão definido para ${chosen.contextVariant.prefix.join(' ')} → ${chosen.contextVariant.next}. Não altera outros contextos.`);
}
async function cxContinue(){
 const id=$('cxVariants').value;if(!id)return;
 const all=await cxAll(),p=all.find(x=>x.id===id);if(!p)return;
 const seq=[...p.contextVariant.prefix,p.contextVariant.next].join(' ');
 $('cxPrefix').value=seq;
 // Continue from the selected shape, not a generic source cell.
 await chooseProject(id);
 await cxRefresh();
 status(`Prefixo agora é ${seq}. Escolha qual sinal virá depois e crie uma nova versão.`);
}
function cxSyncActive(){
 if(!project)return;
 const v=project.contextVariant;
 if(v){$('cxPrefix').value=v.prefix.join(' ');$('cxNext').value=v.next;cxSelectedSource=project.id}
 cxRefresh().catch(reportError);
}
function cxInit(){
 $('cxNext').innerHTML=CX_TOKENS.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
 $('cxPrefix').value='S O';$('cxNext').value='A';
 $('cxPrefix').addEventListener('input',()=>cxRefresh().catch(reportError));
 $('cxNext').addEventListener('change',()=>cxRefresh().catch(reportError));
 $('cxCreate').onclick=()=>cxCreate().catch(reportError);
 $('cxOpen').onclick=()=>cxOpen().catch(reportError);
 $('cxDefault').onclick=()=>cxDefault().catch(reportError);
 $('cxContinue').onclick=()=>cxContinue().catch(reportError);
 $('cxSO').onclick=async()=>{
  const cell=SC_CELLS.find(c=>c[3]==='O'&&c[4]==='SSE/ZE');
  if(!cell)return status('A combinação S→O não foi encontrada na tabela.');
  await chooseProject(cell[0]);$('cxPrefix').value='S O';await cxRefresh();
  status('S→O carregado da tabela. Escolha o próximo sinal e crie uma variante; ajuste o círculo no editor.');
 };
 $('cxFromActive').onclick=()=>{cxSelectedSource=activeId;status('O desenho atual será copiado para a próxima variação criada. O original não será alterado.');};
 cxRefresh().catch(reportError);
}

async function startup(){
 try{
  canvas.width=1200;canvas.height=880;setupEvents();await dbReady();
  const all=await storageAll();refreshMetadata(all);
  appLoaded=true;cxInit();renderLibrary();
  const savedId=await TouchStore.getSetting('activeProject');
  const latest=all.filter(p=>getCell(p.id)).sort((a,b)=>(b.updatedAt||'').localeCompare(a.updatedAt||''))[0]?.id;
  await chooseProject((savedId&&(getCell(savedId)||all.some(p=>p.id===savedId)))?savedId:latest||SC_CELLS[0][0]);
  setTool('pen');await setupPwa();
  if(!TouchStore.writable){document.querySelectorAll('.tools button,.controls button,.controls input,.context-panel button,#newDrawing,#importJson,#importJsonBottom').forEach(el=>el.disabled=true);status('Somente leitura: outra janela está editando. Feche-a e reabra este aplicativo.');}
  else if(!all.length)status('Biblioteca pronta. Importe seu backup JSON para continuar seus desenhos neste aparelho.');
  if(location.protocol==='file:')status('Abra pelo endereço HTTPS ou pelo servidor local. Instalação e modo offline requerem HTTPS ou localhost.');
 }catch(error){
  reportError(error);document.querySelectorAll('.tools button,.controls button,.controls input,.context-panel button,#newDrawing,#importJson,#importJsonBottom').forEach(el=>el.disabled=true);
 }
}
startup();
