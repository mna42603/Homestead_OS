'use strict';
// Parchment cartography uses the same DEM and coordinates. Mockups supply decorative borders and a separate reference preview only.
const paperStyles={
 asia:{paper:[241,216,163],ink:'#51463a',wash:'#79826a',water:'#657f80',frame:'#796047',title:'Haven Creek Farm',sub:'The ink-wash atlas',ornament:'雲',tree:'pine'},
 greek:{paper:[242,211,151],ink:'#674326',wash:'#92915a',water:'#658b92',frame:'#82532d',title:'Haven Creek Farm',sub:'The classical atlas',ornament:'❧',tree:'olive'},
 fantasy:{paper:[235,207,158],ink:'#493421',wash:'#71815b',water:'#748b85',frame:'#705134',title:'Haven Creek Farm',sub:'An atlas of the homestead',ornament:'✧',tree:'oak'}
};
const isPaper=()=>Object.hasOwn(paperStyles,$('theme').value);
const atlasArt={"asia":"art/asia.webp","greek":"art/greek.webp","fantasy":"art/fantasy.webp"};
$('atlasReference').onclick=()=>{const a=atlasArt[$('theme').value];if(a){$('atlasArt').src=a;$('atlasDialog').showModal();}};$('closeAtlas').onclick=()=>$('atlasDialog').close();

let paperKey=null,paperDirty=true,paperLast=0;
// Illustrated tree stamps: branching ink strokes, overlapping irregular foliage, and hand stippling.
const inkStampCache=new Map();
function atlasTree(key,variant){const id=key+variant;if(inkStampCache.has(id))return inkStampCache.get(id);const c=document.createElement('canvas');c.width=c.height=144;const x=c.getContext('2d'),r=rng(8191+variant*772+key.charCodeAt(0));const p=paperStyles[key];x.translate(72,110);x.lineCap='round';x.lineJoin='round';const pal=key==='asia'?['#283e30','#465742','#68714a','#84916c','#a2a075']:key==='greek'?['#3b4027','#555934','#737342','#96915b','#b0a471']:['#313b22','#4e5a30','#65723c','#8a8e48','#b6a35a'];
 x.fillStyle='#72552b22';x.beginPath();x.ellipse(7,5,48,8,-.06,0,Math.PI*2);x.fill();x.strokeStyle='#49351f';x.lineWidth=3.2;x.beginPath();x.moveTo(-3,4);x.quadraticCurveTo(2,-23,-3,-58);x.stroke();x.lineWidth=1.2;
 for(let k=0;k<13;k++){let a=(r()-.5)*2.5,yy=-22-r()*38,xx=Math.sin(a)*(17+r()*27);x.beginPath();x.moveTo(-2,-12-r()*18);x.quadraticCurveTo(xx*.3,yy*.65,xx,yy);x.stroke();}
 const pine=key==='asia'&&variant%3===0;
 for(let i=0;i<28;i++){let a=i*2.399,rad=Math.sqrt(r()),cx=Math.cos(a)*rad*43,cy=-51+Math.sin(a)*rad*31;if(pine){cy=-15-r()*73;cx=(r()-.5)*95*(1+(cy/105));}let rx=9+r()*13,ry=6+r()*9;x.beginPath();for(let j=0;j<18;j++){let t=j*Math.PI/9,q=.76+r()*.36,xx=cx+Math.cos(t)*rx*q,yy=cy+Math.sin(t)*ry*q;j?x.lineTo(xx,yy):x.moveTo(xx,yy);}x.closePath();x.fillStyle=pal[Math.floor(r()*pal.length)];x.fill();x.strokeStyle='#3d3625';x.lineWidth=.65;x.stroke();for(let n=0;n<8;n++){let xx=cx+(r()-.5)*rx*1.5,yy=cy+(r()-.5)*ry*1.5;x.strokeStyle=r()<.5?'#c7b77d99':'#292e20aa';x.lineWidth=.65;x.beginPath();x.moveTo(xx,yy);x.quadraticCurveTo(xx+2,yy-3,xx+4,yy-1);x.stroke();}}
 inkStampCache.set(id,c);return c;}
function treeInk(ctx,x,y,r,kind,seed,ink,wash){const key=$('theme').value,stamp=atlasTree(key,Math.abs(seed)%10),size=Math.max(13,r*6.6);ctx.drawImage(stamp,x-size/2,y-size*.79,size,size);}
function paperTexture(key,asCanvas=false){const p=paperStyles[key],m=model,c=document.createElement('canvas'),ratio=m.w/m.h;c.width=Math.max(380,Math.round(2400*Math.min(1,ratio)));c.height=Math.max(380,Math.round(2400*Math.min(1,1/ratio)));const ctx=c.getContext('2d'),w=c.width,h=c.height,rand=rng(4001+key.charCodeAt(0)),im=ctx.createImageData(w,h),data=im.data;let src=null;try{if(texture?.image){const a=document.createElement('canvas');a.width=w;a.height=h;const ac=a.getContext('2d',{willReadFrequently:true});ac.drawImage(texture.image,0,0,w,h);src=ac.getImageData(0,0,w,h).data;}}catch(e){}const spots=Array.from({length:26},()=>[rand(),rand(),.015+rand()*.10,4+rand()*15]);const ageMap=new Float32Array(80*80);for(let j=0;j<80;j++)for(let i=0;i<80;i++){let u=i/79,v=j/79,age=0;for(const [x,y,r,s] of spots){const d=((u-x)**2+(v-y)**2)/(r*r);if(d<4)age+=s*Math.exp(-d*1.8);}ageMap[j*80+i]=age;}
 const meadow=key==='asia'?[198,186,125]:key==='greek'?[209,183,104]:[196,179,107],woods=key==='asia'?[119,130,87]:key==='greek'?[137,136,78]:[112,124,68],stone=[211,190,143];
 // Blend land cover before laying down the fine paper grain and pen work.
 const relief = new Float32Array(m.w*m.h);
 for(let y=0;y<m.h;y++) for(let x=0;x<m.w;x++){
   const n=y*m.w+x;
   const gx=(m.data[n+(x<m.w-1?1:0)]-m.data[n-(x?1:0)])/(2*m.dx);
   const gy=(m.data[n+(y<m.h-1?m.w:0)]-m.data[n-(y?m.w:0)])/(2*m.dy);
   relief[n]=Math.max(-16,Math.min(23,(gx+gy)*37));
 }
 const waterInk=[115,146,142];
 for(let j=0;j<h;j++) for(let i=0;i<w;i++){
   const u=i/(w-1),v=j/(h-1),k=(j*w+i)*4;
   const edge=Math.min(u,v,1-u,1-v);
   const age=19*Math.exp(-edge*45)+washSample(ageMap,80,80,u,v)*.65
     +3*Math.sin(u*17+v*11)+2*Math.sin(u*49-v*32)+(rand()-.5)*15;
   const shade=washSample(relief,m.w,m.h,u,v);
   let green=0,wood=0,water=0;
   if(src){
     const r=src[k],g=src[k+1],b=src[k+2];
     green=washRamp(Math.min(g-r*.94,g-b*1.08));
     wood=washRamp((119.5-(.299*r+.587*g+.114*b))*.38);
     water=washRamp(Math.min(b-r*1.12,b-g*.98));
   }
   for(let q=0;q<3;q++){
     const paper=p.paper[q];
     let pigment=paper;
     if(src){
       const field=meadow[q]+(woods[q]-meadow[q])*wood;
       const earth=paper+(stone[q]-paper)*.48;
       pigment=earth+(paper+(field-paper)*(.79+wood*.17)-earth)*green;
       pigment+=(paper+(waterInk[q]-paper)*.43-pigment)*water;
     }
     data[k+q]=pigment-age*(q===2?1.25:1)-shade;
   }
   data[k+3]=255;
 }
 ctx.putImageData(im,0,0);const meter=w/(m.dx*m.w);ctx.lineCap='round';// Engraved slope hachures and tiny grass marks follow the actual elevation raster.
 for(let j=2;j<m.h-2;j+=3)for(let i=2;i<m.w-2;i+=3){let gx=(m.data[j*m.w+i+1]-m.data[j*m.w+i-1])/(2*m.dx),gy=(m.data[(j+1)*m.w+i]-m.data[(j-1)*m.w+i])/(2*m.dy),s=Math.hypot(gx,gy),x=i/m.w*w+(rand()-.5)*3,y=j/m.h*h+(rand()-.5)*3;if(rand()>.67)continue;ctx.strokeStyle=s>.12?'rgba(83,55,28,.28)':'rgba(112,92,45,.21)';ctx.lineWidth=.5+rand()*.35;let ln=Math.min(12,2+s*17);ctx.beginPath();if(s>.08){ctx.moveTo(x,y);ctx.quadraticCurveTo(x-gx/s*ln*.45+1,y-gy/s*ln*.55,x-gx/s*ln,y-gy/s*ln);}else{ctx.moveTo(x-2,y);ctx.quadraticCurveTo(x-1,y-2,x,y);ctx.lineTo(x+2,y-2);}ctx.stroke();}
 // Inked outlines are calculated from real coordinates, never from the concept map.
 if($('trees').checked){let half=Number($('waterWidth').value)/FT/2,density=Number($('density').value);for(const t of canopyCandidates.filter(t=>!treeHidden(t)&&t.rank<density*t.score&&distanceToCreek(t.x,t.y)>half+1.1).sort((a,b)=>a.rank-b.rank).slice(0,6500).sort((a,b)=>b.y-a.y)){if(homeRect&&inside(t.x,t.y,[homeRect]))continue;let x=(t.x-(m.x0-m.dx/2))/(m.dx*m.w)*w,y=(m.y1+m.dy/2-t.y)/(m.dy*m.h)*h;treeInk(ctx,x,y,Math.max(3.4,t.r*meter*.70),p.tree,t.seed,p.ink,p.wash);}}
 if(asCanvas)return c;const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);return tex;}
function updatePaper(){atlasDirty=true;}
function markPaper(){paperDirty=true;if(isPaper()&&model)updatePaper();}
function oldPaperFrame(now){const el=$('paperLabels');if(!isPaper()||!model||!group||!renderer){el.style.display='none';return;}el.style.display='block';if(now-paperLast<45)return;paperLast=now;const w=$('view').clientWidth,h=$('view').clientHeight,dpr=Math.min(devicePixelRatio||1,2);if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);}const ctx=el.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);const p=paperStyles[$('theme').value];ctx.lineJoin='round';ctx.textAlign='center';ctx.textBaseline='middle';const taken=[];drawAtlasDetails(ctx,w,h,p);
 function label(x,y,name,dy=0,priority=false){if(!name)return;const q=point(x,y,heightAt(x,y)+3);q.y*=group.scale.y;q.project(camera);if(q.z>1||q.z< -1)return;let sx=(q.x+1)*w/2,sy=(1-q.y)*h/2+dy;if(sx<20||sx>w-20||sy<58||sy>h-38)return;ctx.font=(priority?'italic bold 18px ':'italic 15px ')+'"URW Chancery L", "Apple Chancery", "Segoe Script", cursive, Georgia, serif';const tw=ctx.measureText(name).width+8;if(!priority&&taken.some(a=>Math.abs(a.x-sx)<(a.w+tw)/2&&Math.abs(a.y-sy)<20))return;taken.push({x:sx,y:sy,w:tw});ctx.strokeStyle='rgba(239,219,174,.94)';ctx.lineWidth=3.4;ctx.strokeText(name,sx,sy);ctx.fillStyle=p.ink;ctx.fillText(name,sx,sy);}
 if(homeRect&&$('showHome').checked){let x=homeRect.reduce((a,b)=>a+b[0],0)/4,y=homeRect.reduce((a,b)=>a+b[1],0)/4;label(x,y,'Our home',-16,true);}
 if($('showAssets').checked)for(const a of assets){const g=a.geometry,cs=g.type==='Point'?[g.coordinates]:g.type==='Polygon'?g.coordinates[0]:g.coordinates;const c=cs[Math.floor((cs.length-1)/2)];if(!c)continue;try{const [x,y]=toGrid(c);label(x,y,a.properties.name,-11);}catch(e){}}
 if($('water').checked){const seen=new Set();for(const r of creekPaths){if(!r.points.length||seen.has(r.name))continue;seen.add(r.name);const [x,y]=r.points[Math.floor(r.points.length/2)];label(x,y,r.name==='Unnamed stream'?'Creek':r.name,15);}}
 const a=controls.getAzimuthalAngle(),cx=w-55,cy=Math.min(110,h*.29);ctx.font='italic 13px Georgia';ctx.fillStyle=p.ink;ctx.fillText('N',cx+Math.sin(a)*33,cy-Math.cos(a)*33);
}
function drawAtlasDetails(ctx,w,h,p){
 const project=(x,y,lift=.7)=>{const v=point(x,y,heightAt(x,y)+lift);v.y*=group.scale.y;v.project(camera);return [(v.x+1)*w/2,(1-v.y)*h/2];};
 if($('boundary').checked){ctx.save();ctx.strokeStyle='#4c3420';ctx.lineWidth=2;ctx.setLineDash([7,3,1,3]);for(const r of model.rings){ctx.beginPath();for(let i=0;i<r.length;i++){let [x,y]=project(...r[i]);i?ctx.lineTo(x,y):ctx.moveTo(x,y);}ctx.closePath();ctx.stroke();}ctx.setLineDash([]);ctx.restore();}
 const sx=w-55,sy=Math.min(110,h*.29),a=controls.getAzimuthalAngle();ctx.save();ctx.translate(sx,sy);ctx.rotate(a);ctx.strokeStyle=p.ink;ctx.fillStyle=p.ink;ctx.lineWidth=.8;for(let i=0;i<8;i++){let ang=i*Math.PI/4,L=i%2?17:27;ctx.save();ctx.rotate(ang);ctx.beginPath();ctx.moveTo(0,-L);ctx.lineTo(-3.5,0);ctx.lineTo(0,4);ctx.lineTo(3.5,0);ctx.closePath();ctx.fillStyle=i%2?'#b99a5c':p.ink;ctx.fill();ctx.stroke();ctx.restore();}for(let rr of [15,20]){ctx.beginPath();ctx.arc(0,0,rr,0,Math.PI*2);ctx.stroke();}ctx.restore();
 // Scale uses two projected ground points at the camera target. It is local, not a survey scale under perspective.
 const xx=model.cx+controls.target.x,yy=model.cy-controls.target.z;if(xx>model.x0&&xx<model.x0+(model.w-1)*model.dx&&yy<model.y1&&yy>model.y1-(model.h-1)*model.dy){let ft=100,px=0;for(let f of [50,100,200,500]){let A=project(xx,yy),B=project(xx+f/FT*Math.cos(a),yy+f/FT*Math.sin(a));let d=Math.hypot(B[0]-A[0],B[1]-A[1]);if(d>=30&&d<=Math.min(w*.28,145)){ft=f;px=d;break;}}if(px){let x=w-36-px,y=h-55;ctx.save();ctx.fillStyle='#eed8a9e6';ctx.fillRect(x-10,y-18,px+20,35);ctx.strokeStyle=p.ink;ctx.strokeRect(x-10,y-18,px+20,35);for(let i=0;i<4;i++){ctx.fillStyle=i%2?'#e8cc95':p.ink;ctx.fillRect(x+i*px/4,y,px/4,5);}ctx.strokeRect(x,y,px,5);ctx.fillStyle=p.ink;ctx.font='italic 10px Georgia';ctx.textAlign='center';ctx.fillText(ft+' ft · approx.',x+px/2,y-7);ctx.restore();}}
}
function paperUI(){const key=$('theme').value,p=paperStyles[key];$('view').dataset.paper=p?key:'';$('atlasFrame').style.borderImageSource=p?'url(\"'+atlasArt[key]+'\")':'none';$('paperTitle').hidden=!p||!model;if(p){$('paperTitle').querySelector('strong').textContent=p.title;$('paperTitle').querySelector('em').textContent=p.sub;}}


function washRamp(delta){
  const t=Math.max(0,Math.min(1,.5+delta/24));
  return t*t*(3-2*t);
}
function washSample(grid,w,h,u,v){
  const x=u*(w-1),y=v*(h-1),i=Math.floor(x),j=Math.floor(y);
  const a=j*w+i,b=a+(i<w-1?1:0),step=j<h-1?w:0;
  const top=grid[a]+(grid[b]-grid[a])*(x-i);
  const bottom=grid[a+step]+(grid[b+step]-grid[a+step])*(x-i);
  return top+(bottom-top)*(y-j);
}
