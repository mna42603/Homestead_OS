'use strict';
// V9 living atlas: a separate, north-up cartographic rendering of the same UTM grid.
let atlasDirty=true, atlasBase=null, atlasModel=null, atlasTheme='', atlasZoom=1, atlasPan=[0,0], atlasTransform=null, atlasLast=0, paperCache=new Map();
const atlasCanvas=$('livingAtlas'), actx=atlasCanvas.getContext('2d');
function atlasReset(){atlasZoom=1;atlasPan=[0,0];atlasLast=0;}
function atlasLayout(m,w,h,zoom,pan){let win=atlasWindow(w,h),bb=limits(m.rings),bw=bb[2]-bb[0],bh=bb[3]-bb[1],ew=m.dx*m.w,eh=m.dy*m.h,cx=(bb[0]+bb[2])/2,cy=(bb[1]+bb[3])/2,ex=m.x0-m.dx/2+ew/2,ey=m.y1+m.dy/2-eh/2;
 let base=Math.min(win.width/(bw+2*FOCUS_M),win.height/(bh+2*FOCUS_M)),minScale=Math.max(win.width/ew,win.height/eh)*1.005,scale=Math.max(minScale,base*zoom),ox=w/2+pan[0],oy=(win.top+win.bot)/2+pan[1];
 // Bound panning to the downloaded coverage, not the farm boundary. The raster
 // remains behind the entire viewport even when zoomed out or the screen rotates.
 let minOx=win.border+5+win.width-(ex+ew/2-cx)*scale,maxOx=win.border+5-(ex-ew/2-cx)*scale;
 let minOy=win.bot-(cy-ey+eh/2)*scale,maxOy=win.top-(cy-ey-eh/2)*scale;
 ox=Math.max(minOx,Math.min(maxOx,ox));oy=Math.max(minOy,Math.min(maxOy,oy));return {scale,cx,cy,ox,oy,base,minScale,win};}
function atlasArea(){if(!model)return;atlasZoom=.001;atlasPan=[0,0];atlasLast=0;}

function atlasPaper(key){if(paperCache.has(key))return paperCache.get(key);let c=document.createElement('canvas');c.width=c.height=640;let g=c.getContext('2d'),p=paperStyles[key],r=rng(4182+key.charCodeAt(0)),im=g.createImageData(640,640),stains=Array.from({length:25},()=>[r()*640,r()*640,30+r()*125,5+r()*18]);for(let y=0;y<640;y++)for(let x=0;x<640;x++){let n=(y*640+x)*4,e=Math.min(x,y,639-x,639-y),v=22*Math.exp(-e/15)+(r()-.5)*13+3*Math.sin(x*.12)*Math.sin(y*.041);for(let [a,b,rad,q] of stains){let d=((x-a)**2+(y-b)**2)/rad**2;if(d<2)v+=q*Math.exp(-d*2);}for(let j=0;j<3;j++)im.data[n+j]=p.paper[j]-v*(j===2?1.3:1);im.data[n+3]=255;}g.putImageData(im,0,0);g.fillStyle='#69452138';for(let i=0;i<950;i++){g.beginPath();g.ellipse(r()*640,r()*640,r()*1.5+.2,r()*.8+.2,r()*6.28,0,6.28);g.fill();}paperCache.set(key,c);return c;}
function atlasRaster(){let key=$('theme').value;if(!model||!isPaper())return;if(!atlasDirty&&atlasBase&&atlasModel===model&&atlasTheme===key)return;let c=paperTexture(key,true),g=c.getContext('2d'),m=model,p=paperStyles[key];let pos=(x,y)=>[(x-(m.x0-m.dx/2))/(m.dx*m.w)*c.width,(m.y1+m.dy/2-y)/(m.dy*m.h)*c.height];
// Engrave actual contour segments into the paper, before live assets and water.
if(contour&&$('contours').checked){let a=contour.geometry.attributes.position.array;g.beginPath();for(let i=0;i<a.length;i+=6){let u=pos(a[i]+m.cx,m.cy-a[i+2]),v=pos(a[i+3]+m.cx,m.cy-a[i+5]);g.moveTo(...u);g.lineTo(...v);}g.strokeStyle=p.ink+'88';g.lineWidth=1.25;g.stroke();}
// Draw the continuous real raster to the frame; no parcel-shaped masking or fading.
atlasBase=c;atlasModel=m;atlasTheme=key;atlasDirty=false;}
function atlasDraw(now){if(!isPaper())return;if(now-atlasLast<45)return;atlasLast=now;let w=$('view').clientWidth,h=$('view').clientHeight;if(!w||!h)return;let d=Math.min(devicePixelRatio||1,2);if(atlasCanvas.width!==Math.round(w*d)||atlasCanvas.height!==Math.round(h*d)){atlasCanvas.width=Math.round(w*d);atlasCanvas.height=Math.round(h*d);}let g=actx,p=paperStyles[$('theme').value],key=$('theme').value;g.setTransform(d,0,0,d,0,0);g.clearRect(0,0,w,h);g.drawImage(atlasPaper(key),0,0,w,h);let border=Math.max(13,Math.min(w,h)*.035);g.strokeStyle=p.frame;g.lineWidth=1;g.strokeRect(border,border,w-2*border,h-2*border);g.strokeRect(border+4,border+4,w-2*border-8,h-2*border-8);
const compact=w<600, titleH=Math.min(h*.19,compact?116:135),footH=Math.min(70,h*.13),top=titleH+12,bot=h-footH-12;g.fillStyle=p.ink;g.textAlign='center';g.textBaseline='middle';g.font=key==='greek'?`bold ${Math.min(44,w*.065)}px Georgia,serif`:`${key==='fantasy'?'bold italic':'italic'} ${Math.min(compact?30:48,w*.068)}px "URW Chancery L","Apple Chancery","Segoe Script",Georgia,serif`;g.fillText(model?.sample?'Sample Valley':(model?.name||'Living Atlas'),w/2,top*.51,w-2*border-32);g.font=`italic ${compact?12:16}px Georgia`;g.fillText(p.sub,w/2,top*.76);atlasOrnament(g,key,w,top);
if(!model){atlasTransform=null;return;}atlasRaster();let m=model,{scale,cx,cy,ox,oy,base,minScale}=atlasLayout(m,w,h,atlasZoom,atlasPan);atlasZoom=scale/base;atlasPan=[ox-w/2,oy-(top+bot)/2];atlasTransform={scale,cx,cy,ox,oy,base,minScale};let pt=(x,y)=>[ox+(x-cx)*scale,oy-(y-cy)*scale],inv=(x,y)=>[cx+(x-ox)/scale,cy-(y-oy)/scale];
function path(c){g.beginPath();c.forEach((v,i)=>{let a=pt(...v);i?g.lineTo(...a):g.moveTo(...a);});}function inkLine(c,color,width,dash=[]){path(c);g.strokeStyle=color;g.lineWidth=width;g.lineJoin=g.lineCap='round';g.setLineDash(dash);g.stroke();g.setLineDash([]);}const labelBoxes=[];function label(c,text,offset=-10){if(!text)return;let [x,y]=pt(...c);const size=compact?13:16;g.font=`italic ${size}px "URW Chancery L","Apple Chancery","Segoe Script",Georgia,serif`;const width=Math.min(g.measureText(text).width,w-2*border-24),half=width/2+5;let yy=y+offset;const overlaps=(q)=>labelBoxes.some(b=>Math.abs(b.x-x)<b.half+half&&Math.abs(b.y-q)<size+5);const candidates=[yy, y-offset,yy-size-5,yy+size+5];yy=candidates.find(q=>q>=top+size&&q<=bot-size&&!overlaps(q));if(yy===undefined||x-half<border+6||x+half>w-border-6)return;labelBoxes.push({x,y:yy,half});g.textAlign='center';g.lineWidth=3.4;g.strokeStyle='#f0d9a9e8';g.strokeText(text,x,yy,width);g.fillStyle=p.ink;g.fillText(text,x,yy,width);}
g.save();g.beginPath();g.rect(border+5,top,w-2*border-10,Math.max(1,bot-top));g.clip();let [ix,iy]=pt(m.x0-m.dx/2,m.y1+m.dy/2);if(atlasBase)g.drawImage(atlasBase,ix,iy,m.dx*m.w*scale,m.dy*m.h*scale);
if($('water').checked){for(let reach of creekPaths){let c=reach.points;if(c.length<2)continue;let width=Math.max(2,Number($('waterWidth').value)/FT*scale);inkLine(c,'#9b8b6650',width+7);inkLine(c,'#89754e70',width+4);inkLine(c,atlasInks[key].bank,width+2);inkLine(c,atlasInks[key].river,width);inkLine(c,'#b7d5c8',Math.max(.7,width*.18));g.save();g.lineDashOffset=-waterTime*6;inkLine(c,'#f4e5c2ce',Math.max(.7,width*.20),[Math.max(2,width*.7),Math.max(5,width*1.8)]);g.restore();}}
if($('boundary').checked)for(let r of m.rings){let c=[...r,r[0]];inkLine(c,'#ead5a5',3.8);inkLine(c,p.ink,1.8,[7,3,1,3]);}
// Render mapped footprints as illustrated roof shapes. No house or shop location is guessed.
function building(r,name){let center=[r.reduce((n,q)=>n+q[0],0)/r.length,r.reduce((n,q)=>n+q[1],0)/r.length];let corners=r.map(q=>pt(...q));g.save();g.lineJoin='round';g.beginPath();corners.forEach((q,i)=>i?g.lineTo(q[0]+3,q[1]+5):g.moveTo(q[0]+3,q[1]+5));g.closePath();g.fillStyle='#5c3b2c66';g.fill();path(r);g.closePath();g.fillStyle='#b09a72';g.fill();g.strokeStyle=p.ink;g.lineWidth=1.3;g.stroke();g.clip();inkRoof(g,key,corners);g.restore();if(name)label(center,name,-12);}
for(let r of footprints){if(!homeRect||!r.some(q=>inside(...q,[homeRect])))building(r,'');}if(homeRect&&$('showHome').checked)building(homeRect,'Our home');
function feature(a){let geom=a.geometry,c=geom.type==='Point'?[geom.coordinates]:geom.type==='Polygon'?geom.coordinates[0]:geom.coordinates;let pts;try{pts=model.sample?c:c.map(toGrid);}catch(e){return;}let type=a.properties.type;if(geom.type==='Point'&&['Tree','Spring','Treehouse','Creek crossing'].includes(type)){let [x,y]=pt(...pts[0]);g.save();g.translate(x,y);g.strokeStyle=p.ink;g.fillStyle='#cfb482';g.lineWidth=1.3;if(type==='Tree'){g.beginPath();g.moveTo(0,-12);g.lineTo(-8,5);g.lineTo(8,5);g.closePath();g.fill();g.stroke();g.beginPath();g.moveTo(0,5);g.lineTo(0,10);g.stroke();}else if(type==='Spring'){g.strokeStyle='#527e85';for(let r of [3,7,11]){g.beginPath();g.arc(0,0,r,0,6.283);g.stroke();}}else if(type==='Treehouse'){g.fillRect(-6,-5,12,9);g.strokeRect(-6,-5,12,9);g.beginPath();g.moveTo(-9,-5);g.lineTo(0,-12);g.lineTo(9,-5);g.closePath();g.stroke();g.beginPath();g.moveTo(-4,4);g.lineTo(-6,12);g.moveTo(4,4);g.lineTo(6,12);g.stroke();}else{g.beginPath();g.moveTo(-8,-4);g.lineTo(8,-4);g.moveTo(-8,4);g.lineTo(8,4);g.stroke();}g.restore();}else if(geom.type==='Point'){let [x,y]=pt(...pts[0]);g.fillStyle='#f7d992';g.strokeStyle=p.ink;g.lineWidth=1.5;g.beginPath();g.arc(x,y,4.4,0,Math.PI*2);g.fill();g.stroke();}else if(geom.type==='LineString' && ['Trail','ATV trail','Bridge','Zipline'].includes(type)){
  g.save();
  if(type==='Bridge'){
    inkLine(pts,p.ink,8);
    inkLine(pts,'#d9b879',5.5);
    g.lineCap='butt';
    path(pts);
    g.strokeStyle='#74502e';
    g.lineWidth=5.5;
    g.setLineDash([1,4]);
    g.stroke();
  }else if(type==='Zipline'){
    inkLine(pts,'#fae5b9',3);
    inkLine(pts,p.ink,1.4,[9,3,2,3]);
    for(const end of [pts[0],pts[pts.length-1]]){
      const [x,y]=pt(...end);
      g.beginPath();g.arc(x,y,3,0,Math.PI*2);
      g.fillStyle='#edd49d';g.fill();g.stroke();
    }
  }else{
    const wide=type==='ATV trail';
    inkLine(pts,'#68432280',wide?6:4);
    inkLine(pts,'#f4d89f',wide?4.5:3);
    inkLine(pts,'#80512e',wide?2:1.3,wide?[6,4]:[2,4]);
  }
  g.restore();
}else if(type==='Building'&&geom.type==='Polygon'){building(pts,'');}else{let col=type==='Water line'?'#386e83':type==='Electrical line'?'#9c5524':p.ink;if(geom.type==='Polygon'){path(pts);g.closePath();g.fillStyle='#b4a45b30';g.fill();}inkLine(pts,col,type==='Fence'?1.8:2,[5,3]);if(type==='Fence'){for(let i=1;i<pts.length;i++){let a=pt(...pts[i-1]),b=pt(...pts[i]),dist=Math.hypot(b[0]-a[0],b[1]-a[1]);for(let n=0;n<dist;n+=10){let t=n/dist,x=a[0]+(b[0]-a[0])*t,y=a[1]+(b[1]-a[1])*t;g.beginPath();g.moveTo(x,y+2);g.lineTo(x,y-4);g.stroke();}}}}label(pts[Math.floor((pts.length-1)/2)],a.properties.name,geom.type==='Point'?-11:-7);}
if($('showAssets').checked){for(let a of assets)feature(a);if(draft.length){let pts=draft.map(v=>toGrid(v.c));inkLine(pts,'#d37d24',2,[4,3]);for(let p of pts){let [x,y]=pt(...p);g.fillStyle='#d37d24';g.beginPath();g.arc(x,y,3,0,6.283);g.fill();}}if(currentFix()){let [x,y]=pt(...toGrid(gpsFix.c));g.beginPath();g.arc(x,y,Math.max(4,gpsFix.accuracy*scale),0,6.283);g.fillStyle='#407acc30';g.fill();g.beginPath();g.arc(x,y,4.5,0,6.283);g.fillStyle='#3479bc';g.fill();g.strokeStyle='white';g.stroke();}}
if($('water').checked&&tracePoints.length)inkLine(tracePoints,'#a44a2e',2,[4,3]);if(points.length){let pts=points.map(q=>[q.x+m.cx,m.cy-q.z]);inkLine(pts,'#ad632e',2);for(let c of pts){let [x,y]=pt(...c);g.fillStyle='#ad632e';g.beginPath();g.arc(x,y,4,0,6.283);g.fill();}}if($('water').checked){let seen=new Set();for(let r of creekPaths){if(seen.has(r.name)||!r.points.length)continue;seen.add(r.name);label(r.points[Math.floor(r.points.length/2)],r.name==='Unnamed stream'?'Creek':r.name,13);}}g.restore();
// Fixed north-up compass and an accurate scale bar for the atlas projection.
drawWindRose(g,key,w-border-34,top+36);
let fts=[25,50,100,200,500,1000],feet=fts.find(f=>f/FT*scale>=45)||1000,len=feet/FT*scale;if(len<w*.55){let x=border+15,y=h-footH*.62;g.fillStyle=p.ink;for(let j=0;j<4;j++){g.fillStyle=j%2?'#f0d8a6':p.ink;g.fillRect(x+len*j/4,y,len/4,5);}g.strokeStyle=p.ink;g.strokeRect(x,y,len,5);g.font='italic 12px Georgia';g.fillStyle=p.ink;g.textAlign='left';g.fillText(feet+' ft',x,y-9);}g.font='italic 11px Georgia';g.textAlign='right';g.fillStyle=p.ink;g.fillText(acresOf(m.rings).toFixed(2)+(m.sample?' sample acres':m.source==='geojson'?' imported acres':' GIS acres'),w-border-12,h-footH*.72);g.fillText(m.sample?'Fictional landscape · illustration':'Illustrated · not a survey',w-border-12,h-footH*.45);
}
function paperFrame(now){if(isPaper())atlasDraw(now);}
function atlasZoomAt(f,x,y){let old=atlasZoom;atlasZoom=Math.max(atlasTransform?atlasTransform.minScale/atlasTransform.base:.05,Math.min(12,atlasZoom*f));let ratio=atlasZoom/old,t=atlasTransform;if(t){atlasPan[0]+=(x-t.ox)*(1-ratio);atlasPan[1]+=(y-t.oy)*(1-ratio);}atlasLast=0;}
let atlasPointers=new Map(),atlasTap=null,atlasGesture=false;
function localAtlas(e){let r=atlasCanvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];}
atlasCanvas.addEventListener('pointerdown',e=>{let q=localAtlas(e);atlasCanvas.setPointerCapture(e.pointerId);atlasPointers.set(e.pointerId,q);if(atlasPointers.size===1){atlasTap=q;atlasGesture=false;}else atlasGesture=true;});
atlasCanvas.addEventListener('pointermove',e=>{if(!atlasPointers.has(e.pointerId))return;let a=atlasPointers.get(e.pointerId),b=localAtlas(e);if(atlasPointers.size===1){if(atlasTap&&Math.hypot(b[0]-atlasTap[0],b[1]-atlasTap[1])>5)atlasGesture=true;if(atlasGesture){atlasPan[0]+=b[0]-a[0];atlasPan[1]+=b[1]-a[1];}}else{let q=[...atlasPointers].find(([id])=>id!==e.pointerId)?.[1];if(q){let x=Math.hypot(a[0]-q[0],a[1]-q[1]),y=Math.hypot(b[0]-q[0],b[1]-q[1]);if(x>2)atlasZoomAt(y/x,(b[0]+q[0])/2,(b[1]+q[1])/2);}}atlasPointers.set(e.pointerId,b);});
atlasCanvas.addEventListener('pointerup',e=>{let q=localAtlas(e);atlasPointers.delete(e.pointerId);if(!atlasGesture&&atlasTap&&model&&!model.sample&&atlasTransform){let t=atlasTransform,x=t.cx+(q[0]-t.ox)/t.scale,y=t.cy-(q[1]-t.oy)/t.scale;if(x>=model.x0&&x<=model.x0+(model.w-1)*model.dx&&y<=model.y1&&y>=model.y1-(model.h-1)*model.dy)handleGroundPick(point(x,y,heightAt(x,y)));}if(!atlasPointers.size)atlasTap=null;});
atlasCanvas.addEventListener('pointercancel',e=>{atlasPointers.delete(e.pointerId);atlasGesture=true;});atlasCanvas.addEventListener('wheel',e=>{e.preventDefault();atlasZoomAt(Math.exp(-e.deltaY*.001),...localAtlas(e));},{passive:false});
$('atlasFit').onclick=atlasReset;$('atlasArea').onclick=atlasArea;$('atlasPlus').onclick=()=>atlasZoomAt(1.3,atlasCanvas.clientWidth/2,atlasCanvas.clientHeight/2);$('atlasMinus').onclick=()=>atlasZoomAt(1/1.3,atlasCanvas.clientWidth/2,atlasCanvas.clientHeight/2);
for(let id of ['contours','trees','density','waterWidth','interval'])$(id).addEventListener('change',()=>{atlasDirty=true;});
$('panelToggle').onclick=()=>{let on=document.body.classList.toggle('controls-open');$('panelToggle').setAttribute('aria-expanded',String(on));$('panelToggle').textContent=on?'Hide controls':'Map controls';};
document.body.classList.add('controls-open');$('panelToggle').setAttribute('aria-expanded','true');$('panelToggle').textContent='Hide controls';if(matchMedia('(max-width:720px)').matches){document.body.classList.remove('controls-open');$('panelToggle').setAttribute('aria-expanded','false');$('panelToggle').textContent='Map controls';}
// Preview paper before any data is loaded; never display fabricated geography in the live atlas.
$('quickLoad').onclick=()=>{document.body.classList.add('controls-open');$('panelToggle').setAttribute('aria-expanded','true');$('panelToggle').textContent='Hide controls';$('propertyName').focus();};
$('theme').addEventListener('change',()=>{$('atlasReference').hidden=!isPaper();$('pick').textContent=isPaper()?'Drag to pan · pinch to zoom · tap to map':'Drag to orbit · scroll/pinch to zoom · right drag/two fingers to pan';});
$('pick').textContent='Drag to pan · pinch to zoom · tap to map';

