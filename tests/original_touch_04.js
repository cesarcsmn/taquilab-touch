'use strict';
// Original TaquiLab Touch 0.4 APK renderer, retained as a compatibility oracle.
// Original assets/app.js SHA-256: 7dee09e0dc627d418f4c7e9d14fc0936a3ad5479c6974b3a2141f8cd073d98ad
function createOriginalTouch04(cells){
 const tableById=new Map(cells.map(c=>[c[0],c]));
 const getCell=id=>tableById.get(id)||null;
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const round=(v,n=2)=>Math.round(v*10**n)/10**n;
 const ghostCache=new Map(),guideInkCache=new Map();
 let activeId=null,project=null;
 function drawScene(){}
 function pushUndo(){}
 function syncGuideUI(){}
 function autoSave(){}
 function status(){}
function initialGuide(c){const s=clamp(Math.min(385/c[5],300/c[6]),1,7);return {x:300,y:220,scale:round(s,4),rotation:0,flipX:false,flipY:false,opacity:.48,visible:true,trim:true};}
function ghostImageForCell(c){if(!c)return null;if(!ghostCache.has(c[0])){const img=new Image();img.src=c[8];img.onload=()=>{makeInkGuide(c);drawScene();};ghostCache.set(c[0],img);}return ghostCache.get(c[0]);}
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
function drawGuide(c){const cell=getCell(activeId),g=project?.guide;if(!cell||!g||!g.visible)return;
 const img=makeInkGuide(cell,g.trim!==false);if(!img)return;
 c.save();c.globalAlpha=clamp(g.opacity??.48,.05,1);c.translate(g.x,g.y);c.rotate((g.rotation||0)*Math.PI/180);
 c.scale(g.scale*(g.flipX?-1:1),g.scale*(g.flipY?-1:1));c.drawImage(img,-cell[5]/2,-cell[6]/2,cell[5],cell[6]);c.restore();
}
function transformGuide(type){const g=project?.guide;if(!g){status('Este taquigrama não possui foto de referência.');return;}pushUndo();
 if(type==='rotleft')g.rotation=(g.rotation||0)-90;
 if(type==='rotright')g.rotation=(g.rotation||0)+90;
 if(type==='fineleft')g.rotation=(g.rotation||0)-5;
 if(type==='fineright')g.rotation=(g.rotation||0)+5;
 if(type==='flipx')g.flipX=!g.flipX;
 if(type==='flipy')g.flipY=!g.flipY;
 if(type==='smaller')g.scale=round(clamp(g.scale/1.15,.2,25),4);
 if(type==='larger')g.scale=round(clamp(g.scale*1.15,.2,25),4);
 if(type==='center'){const cell=getCell(activeId);const z=initialGuide(cell);g.x=z.x;g.y=z.y;g.scale=z.scale;}
 g.rotation=((g.rotation%360)+360)%360;
 syncGuideUI();drawScene();autoSave();}
return {initialGuide,ghostImageForCell,makeInkGuide,drawGuide,transformGuide,
 select(id,guide){activeId=id;project={guide:JSON.parse(JSON.stringify(guide))};},
 get guide(){return project.guide;}};
}
