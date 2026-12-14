'use strict';
const $=id=>document.getElementById(id), FT=3.280839895;
let SR=26915;
const PAR='https://gis.bentonvillear.com/arcgis/rest/services/Base_map/Benton_County_Data/FeatureServer/2/query', DEM='https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage', IMG='https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage';
const ui=['surface','boundary','contours','interval','exag','reset','top','measure','clear'];
let renderer,scene,camera,controls,group,mesh,edge,contour,texture,relief,photoMat,ray,model,measureGroup,points=[],measureOn=false,down;
const status=s=>$('status').textContent=s, url=(base,params)=>base+'?'+new URLSearchParams(params);
async function get(u){const r=await fetch(u,{signal:AbortSignal.timeout(60000)});if(!r.ok)throw Error('GIS request failed (HTTP '+r.status+')');return r;}
async function json(u){const d=await (await get(u)).json();if(d.error)throw Error(d.error.message);return d;}
// Reject malformed or incorrectly projected county geometry before building terrain.
function validateParcelGeometry(data){
  const wkid=data.spatialReference?.latestWkid ?? data.spatialReference?.wkid;
  if(wkid!==SR)throw Error('County polygon coordinate reference is missing or does not match EPSG:'+SR+'.');
  const rings=data.features?.[0]?.geometry?.rings;
  if(!Array.isArray(rings)||!rings.length)throw Error('County did not return a polygon.');
  for(const ring of rings){
    if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||p[0]<100000||p[0]>900000||p[1]<0||p[1]>10000000))throw Error('Malformed parcel ring or invalid UTM coordinates.');
    const a=ring[0],b=ring[ring.length-1];
    if(a[0]!==b[0]||a[1]!==b[1])throw Error('County polygon ring is not closed.');
  }
  return rings;
}
// Local metric projection and property identity are independent of rendering.
function readBoundaryPolygon(input){
  if(input?.crs)throw Error('Use RFC 7946 WGS84 longitude/latitude GeoJSON, without a custom CRS.');
  if(input?.type==='FeatureCollection'){
    if(input.features?.length!==1)throw Error('Import exactly one polygon feature.');
    input=input.features[0];
  }
  if(input?.crs)throw Error('Custom GeoJSON CRS is not supported.');
  if(input?.type==='Feature')input=input.geometry;
  if(input?.crs||input?.type!=='Polygon'||!Array.isArray(input.coordinates)||!input.coordinates.length)throw Error('Expected one WGS84 GeoJSON Polygon (MultiPolygon is not yet supported).');
  let count=0;
  for(const ring of input.coordinates){
    if(!Array.isArray(ring)||ring.length<4||(count+=ring.length)>20000)throw Error('Invalid boundary ring or more than 20,000 vertices.');
    if(ring.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||p[0]<-180||p[0]>180||p[1]<0||p[1]>84))throw Error('Expected 2D longitude/latitude coordinates in the northern UTM region.');
    if(ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])throw Error('Boundary ring must be closed.');
  }
  const lons=input.coordinates.flat().map(p=>p[0]);
  if(Math.max(...lons)-Math.min(...lons)>3)throw Error('Boundary spans too much longitude for a local UTM map.');
  return input.coordinates;
}
function boundaryZone(rings){
  const lons=rings[0].map(p=>p[0]),mid=(Math.min(...lons)+Math.max(...lons))/2;
  return Math.max(1,Math.min(60,Math.floor((mid+180)/6)+1));
}
function projectionFor(sr=SR){
  if(sr===26915)return '+proj=utm +zone=15 +datum=NAD83 +units=m +no_defs';
  if(sr>=32601&&sr<=32660)return '+proj=utm +zone='+(sr-32600)+' +datum=WGS84 +units=m +no_defs';
  throw Error('Unsupported local projection.');
}
function signedRingArea(r){const [ox,oy]=r[0];return r.reduce((sum,p,i)=>{const q=r[(i+1)%r.length];return sum+(p[0]-ox)*(q[1]-oy)-(q[0]-ox)*(p[1]-oy);},0)/2;}
async function importPropertyBoundary(file){
  if(!file)throw Error('Choose a GeoJSON property boundary file.');
  if(file.size>2000000)throw Error('Boundary file exceeds 2 MB.');
  const geographic=readBoundaryPolygon(JSON.parse(await file.text()));
  const sr=32600+boundaryZone(geographic);
  if(!window.proj4)throw Error('Coordinate projection library unavailable.');
  const rings=geographic.map((r,i)=>{
    const projected=r.map(p=>proj4('EPSG:4326',projectionFor(sr),p));
    if(projected.some(p=>!p.every(Number.isFinite)))throw Error('Boundary projection failed.');
    const area=signedRingArea(projected);
    if(!area)throw Error('Boundary contains a zero-area ring.');
    return (area>0)===(i===0)?projected:projected.reverse();
  });
  if(!globalThis.crypto?.subtle)throw Error('Boundary import requires localhost or HTTPS.');
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(geographic)));
  const id='geojson-'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  return {rings,sr,id,source:'geojson'};
}
async function selectProperty(){
  if($('propertySource').value==='geojson')return importPropertyBoundary($('boundaryFile').files?.[0]);
  const id=$('parcel').value.trim();
  if(!/^\d{2}-\d{5}-\d{3}$/.test(id))throw Error('Enter a Benton County parcel ID in the form 00-00000-000.');
  SR=26915;
  status('Requesting the county parcel polygon…');
  const data=await json(url(PAR,{f:'json',where:"PARCELID = '"+id+"'",outFields:'PARCELID',returnGeometry:'true',outSR:SR}));
  if(data.features?.length!==1)throw Error('Expected exactly one matching county parcel; found '+(data.features?.length||0)+'.');
  return {rings:validateParcelGeometry(data),sr:SR,id,source:'benton'};
}
function acresOf(rings){return Math.abs(rings.reduce((sum,r)=>sum+r.reduce((a,p,i)=>{let q=r[(i+1)%r.length];return a+p[0]*q[1]-q[0]*p[1]},0)/2,0))/4046.8564224;}
function inside(x,y,rings){let yes=false;for(const ring of rings){for(let i=0,j=ring.length-1;i<ring.length;j=i++){let a=ring[i],b=ring[j];if((a[1]>y)!=(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])yes=!yes;}}return yes;}
function limits(rings){let xs=[],ys=[];for(const r of rings)for(const p of r){xs.push(p[0]);ys.push(p[1]);}return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];}
// UTM meters. Request at least 1,000 ft beyond every parcel edge, with extra
// coverage for the tall phone atlas or wide desktop atlas when necessary.
const CONTEXT_M=1000/FT, FOCUS_M=300/FT;
function expandedExtent(bb,aspect=1){let [x0,y0,x1,y1]=bb,bw=x1-x0,bh=y1-y0;aspect=Math.max(.3,Math.min(3,aspect));let focusW=bw+2*FOCUS_M,focusH=bh+2*FOCUS_M;let w=Math.max(bw+2*CONTEXT_M,focusW*1.06,focusH*aspect*1.06),h=Math.max(bh+2*CONTEXT_M,focusH*1.06,focusW/aspect*1.06);let cx=(x0+x1)/2,cy=(y0+y1)/2;return [cx-w/2,cy-h/2,cx+w/2,cy+h/2];}
function atlasWindow(w,h){let border=Math.max(13,Math.min(w,h)*.035),compact=w<600,top=Math.min(h*.19,compact?116:135)+12,bot=h-Math.min(70,h*.13)-12;return {border,top,bot,width:Math.max(1,w-2*border-10),height:Math.max(1,bot-top)};}
function init(){if(renderer)return;if(!window.THREE||!window.GeoTIFF||!THREE.OrbitControls)throw Error('Rendering libraries could not load. Open this file in an internet-connected Chrome or Edge browser.');scene=new THREE.Scene();scene.background=new THREE.Color(0x26382e);camera=new THREE.PerspectiveCamera(43,1,.1,50000);renderer=new THREE.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputEncoding=THREE.sRGBEncoding;$('scene').appendChild(renderer.domElement);controls=new THREE.OrbitControls(camera,renderer.domElement);controls.enableDamping=true;controls.maxPolarAngle=Math.PI/2-.025;controls.minDistance=12;controls.maxDistance=15000;ray=new THREE.Raycaster();scene.add(new THREE.HemisphereLight(0xffffff,0x526449,.9));const sun=new THREE.DirectionalLight(0xfff0d6,.55);sun.position.set(-1,2,-1);scene.add(sun);function size(){let v=$('view');renderer.setSize(v.clientWidth,v.clientHeight);camera.aspect=v.clientWidth/v.clientHeight;camera.updateProjectionMatrix();}new ResizeObserver(size).observe($('view'));size();renderer.domElement.addEventListener('pointerdown',e=>down=[e.clientX,e.clientY]);renderer.domElement.addEventListener('pointerup',pick);function animate(now=0){requestAnimationFrame(animate);natureFrame(now);controls.update();if(!isPaper())renderer.render(scene,camera);paperFrame(now);if(model){const a=controls.getAzimuthalAngle()*180/Math.PI;$('north').textContent='N '+Math.round((a+360)%360)+'° orbit';}}animate();}
function dispose(obj){obj.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){let a=Array.isArray(o.material)?o.material:[o.material];a.forEach(m=>m.dispose());}});}
function resetModel(){$('paperTitle').hidden=true;if(group){scene.remove(group);dispose(group);}if(texture)texture.dispose();resetNature();resetHome();resetField();originalCreek=[];texture=null;group=null;edge=contour=mesh=measureGroup=null;model=null;points=[];measureOn=false;$('measure').textContent='Measure';ui.forEach(i=>$(i).disabled=true);for(const k of ['acre','low','high','range','spacing'])$(k).textContent='—';$('welcome').style.display='grid';$('mode').textContent='Awaiting verified GIS data';}
function heightAt(x,y){const m=model,u=(x-m.x0)/m.dx,v=(m.y1-y)/m.dy;let i=Math.max(0,Math.min(m.w-2,Math.floor(u))),j=Math.max(0,Math.min(m.h-2,Math.floor(v))),a=Math.max(0,Math.min(1,u-i)),b=Math.max(0,Math.min(1,v-j)),n=j*m.w+i;let q=m.data;return a+b<=1?q[n]+a*(q[n+1]-q[n])+b*(q[n+m.w]-q[n]):q[n+m.w+1]+(1-a)*(q[n+m.w]-q[n+m.w+1])+(1-b)*(q[n+1]-q[n+m.w+1]);}
function point(x,y,h){let m=model;return new THREE.Vector3(x-m.cx,h-m.base,m.cy-y);}
function view(top=false){if(isPaper())atlasReset();if(!model)return;let bb=limits(model.rings),d=Math.max((bb[2]-bb[0]+2*FOCUS_M)/Math.min(1,camera.aspect),bb[3]-bb[1]+2*FOCUS_M),mid=(model.max-model.base)*Number($('exag').value)/2;controls.target.set(0,mid,0);camera.position.set(top?0:d*.75,mid+d*(top?1.65:.85),top?.001:d*.95);controls.update();}
function atlasView(){atlasReset();if(!model)return;const d=Math.max(model.dx*(model.w-1)/Math.min(1,camera.aspect),model.dy*(model.h-1)),mid=(model.max-model.base)*Number($('exag').value)/2;controls.target.set(0,mid,0);camera.position.set(0,mid+d*1.40,d*.54);controls.update();}
function lines(coords,color,opacity=1){return new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position',new THREE.Float32BufferAttribute(coords,3)),new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity}));}
function buildBoundary(){let arr=[];for(const r of model.rings)for(let i=1;i<=r.length;i++){const a=r[i-1],b=r[i%r.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/Math.min(model.dx,model.dy)));let p;for(let j=0;j<=n;j++){let t=j/n,x=a[0]+t*(b[0]-a[0]),y=a[1]+t*(b[1]-a[1]),q=point(x,y,heightAt(x,y)+.8);if(p)arr.push(p.x,p.y,p.z,q.x,q.y,q.z);p=q;}}edge=lines(arr,0xffd06d);group.add(edge);edge.visible=$('boundary').checked;}
function triangleContour(a,b,c,step,out){const lo=Math.min(a[1],b[1],c[1]),hi=Math.max(a[1],b[1],c[1]);for(let h=Math.ceil(lo/step)*step;h<hi;h+=step){let hit=[];for(const [p,q] of [[a,b],[b,c],[c,a]]){if((p[1]<=h&&q[1]>h)||(q[1]<=h&&p[1]>h)){let t=(h-p[1])/(q[1]-p[1]);hit.push([p[0]+t*(q[0]-p[0]),h-model.base+.23,p[2]+t*(q[2]-p[2])]);}}if(hit.length===2)out.push(...hit[0],...hit[1]);}}
function buildContours(){if(contour){group.remove(contour);dispose(contour);}let m=model,arr=[],step=Number($('interval').value)/FT;function v(i,j){return [m.x0+i*m.dx-m.cx,m.data[j*m.w+i],m.cy-(m.y1-j*m.dy)];}for(let j=0;j<m.h-1;j++)for(let i=0;i<m.w-1;i++){let a=v(i,j),b=v(i+1,j),c=v(i,j+1),d=v(i+1,j+1);triangleContour(a,b,c,step,arr);triangleContour(b,d,c,step,arr);}contour=lines(arr,0xfff1c9,.62);group.add(contour);contour.visible=$('contours').checked;}
function makeMesh(){const m=model,vertices=[],uv=[],colors=[],idx=[];for(let j=0;j<m.h;j++)for(let i=0;i<m.w;i++){let z=m.data[j*m.w+i];vertices.push(m.x0+i*m.dx-m.cx,z-m.base,m.cy-(m.y1-j*m.dy));uv.push((i+.5)/m.w,1-(j+.5)/m.h);let t=(z-m.base)/Math.max(1,m.max-m.base),c=new THREE.Color();c.setHSL(.31-.22*t,.43,.30+.31*t);colors.push(c.r,c.g,c.b);if(i<m.w-1&&j<m.h-1){let a=j*m.w+i,b=a+1,c=a+m.w,d=c+1;idx.push(a,c,b,b,c,d);}}let geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geo.setIndex(idx);geo.computeVertexNormals();relief=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});mesh=new THREE.Mesh(geo,relief);group=new THREE.Group();scene.add(group);group.add(mesh);measureGroup=new THREE.Group();group.add(measureGroup);buildBoundary();buildContours();group.scale.y=Number($('exag').value);view();}
function clearMeasure(){if(!measureGroup)return;for(const o of [...measureGroup.children]){measureGroup.remove(o);dispose(o);}points=[];$('pick').textContent='Drag to orbit · scroll/pinch to zoom · right drag/two fingers to pan';}
function pick(e){if(!model||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;let r=renderer.domElement.getBoundingClientRect();ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),camera);let hit=ray.intersectObject(mesh)[0];if(!hit)return;let p=group.worldToLocal(hit.point.clone());handleGroundPick(p);}
function handleGroundPick(p){if(treeEditMode&&model){editCanopy(p.x+model.cx,model.cy-p.z);return;}let h=p.y+model.base;if(mapMode){captureMap(p);return;}if(homePlacing){homePick(p);return;}if(tracing){tracePoints.push([p.x+model.cx,model.cy-p.z]);drawTrace();return;}if(!measureOn){$('pick').textContent='Ground elevation: '+(h*FT).toFixed(1)+' ft';return;}if(points.length===2)clearMeasure();points.push(p);let dot=new THREE.Mesh(new THREE.SphereGeometry(Math.max(1,model.dx*.7),12,8),new THREE.MeshBasicMaterial({color:0xffb34b}));dot.position.copy(p);dot.position.y+=.4;measureGroup.add(dot);if(points.length===1){$('pick').textContent='First point: '+(h*FT).toFixed(1)+' ft · choose second point';return;}let [a,b]=points,run=Math.hypot(b.x-a.x,b.z-a.z),rise=b.y-a.y;let coords=[];const n=Math.max(1,Math.ceil(run/Math.min(model.dx,model.dy)));let last;for(let i=0;i<=n;i++){let t=i/n,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t,q=new THREE.Vector3(x,heightAt(x+model.cx,model.cy-z)-model.base+.65,z);if(last)coords.push(last.x,last.y,last.z,q.x,q.y,q.z);last=q;}measureGroup.add(lines(coords,0xffb34b));$('pick').textContent='Horizontal '+(run*FT).toFixed(1)+' ft · rise '+(rise*FT).toFixed(1)+' ft · grade '+(run>0?(100*rise/run).toFixed(1)+'%':'—');}
async function load(){if($('load').disabled)return;$('load').disabled=true;try{init();resetModel();$('propertyHeading').textContent='Living Atlas';document.title='Living Atlas';let {rings,sr,id,source}=await selectProperty();SR=sr;let name=$('propertyName').value.trim()||'My property',ac=acresOf(rings);if(!Number.isFinite(ac)||ac<.001||ac>10000)throw Error('Invalid boundary area or outside supported size range (0.001–10,000 acres).');$('acre').textContent=ac.toFixed(2)+' acres';let win=atlasWindow($("view").clientWidth,$("view").clientHeight),[xmin,ymin,xmax,ymax]=expandedExtent(limits(rings),win.width/win.height);let width=xmax-xmin,height=ymax-ymin,step=Math.max(1,Math.max(width,height)/560),w=Math.max(2,Math.ceil(width/step)),h=Math.max(2,Math.ceil(height/step));let bbox=[xmin,ymin,xmax,ymax].join(',');status('Property boundary received ('+ac.toFixed(2)+' acres). Requesting USGS ground elevations for farm and surroundings…');let common={bbox,bboxSR:SR,imageSR:SR,adjustAspectRatio:'false',f:'image'};let resp=await get(url(DEM,{...common,size:w+','+h,format:'tiff',pixelType:'F32',renderingRule:JSON.stringify({rasterFunction:'None'}),interpolation:'RSP_BilinearInterpolation',noData:'-9999'}));let tiff=await GeoTIFF.fromArrayBuffer(await resp.arrayBuffer()),im=await tiff.getImage();let raw=await im.readRasters({samples:[0],interleave:true});w=im.getWidth();h=im.getHeight();let extent=im.getBoundingBox();if(extent.some(x=>!Number.isFinite(x))||Math.max(...extent.map((x,i)=>Math.abs(x-[xmin,ymin,xmax,ymax][i])))>5)throw Error('Elevation raster is not aligned to the requested parcel extent.');let dx=(extent[2]-extent[0])/w,dy=(extent[3]-extent[1])/h,x0=extent[0]+dx/2,y1=extent[3]-dy/2;let min=Infinity,max=-Infinity,lo=Infinity,hi=-Infinity,count=0;const no=im.getGDALNoData();for(let j=0;j<h;j++)for(let i=0;i<w;i++){let z=raw[j*w+i];if(!Number.isFinite(z)||z===no||z<-150||z>9000)throw Error('Missing or invalid elevation pixels. No substitute elevations generated.');min=Math.min(min,z);max=Math.max(max,z);if(inside(x0+i*dx,y1-j*dy,rings)){lo=Math.min(lo,z);hi=Math.max(hi,z);count++;}}if(!count)throw Error('No terrain samples inside the parcel.');model={parcel:id,name,source,sr,rings,w,h,dx,dy,x0,y1,cx:(extent[0]+extent[2])/2,cy:(extent[1]+extent[3])/2,base:min,max,data:raw};$('propertyHeading').textContent=name;document.title=name+' · Living Atlas';makeMesh();restoreHome();restoreField();applyTheme();$('welcome').style.display='none';$('low').textContent=(lo*FT).toFixed(1)+' ft';$('high').textContent=(hi*FT).toFixed(1)+' ft';$('range').textContent=((hi-lo)*FT).toFixed(1)+' ft';$('spacing').textContent=(dx*FT).toFixed(1)+' × '+(dy*FT).toFixed(1)+' ft';ui.forEach(i=>$(i).disabled=false);$('surface').value='relief';if(isPaper()){applyTheme();atlasView();}$('mode').textContent=(source==='benton'?'County GIS':'Imported boundary')+' + USGS 3DEP • bare earth';status('Real elevation loaded. Requesting aligned USDA aerial photography…');loadFootprints();const hydroPromise=loadHydro();try{let ratio=Math.min(4,2048/Math.max(w,h)),aw=Math.round(w*ratio),ah=Math.round(h*ratio);let aerial=await get(url(IMG,{...common,bbox:extent.join(','),size:aw+','+ah,format:'jpg',renderingRule:JSON.stringify({rasterFunction:'NaturalColor'})}));let blob=await aerial.blob();let object=URL.createObjectURL(blob);try{texture=await new THREE.TextureLoader().loadAsync(object);}finally{URL.revokeObjectURL(object);}texture.encoding=THREE.sRGBEncoding;texture.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),8);clearWorldTextures();photoMat=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide});mesh.material=photoMat;$('surface').value='aerial';$('mode').textContent=(source==='benton'?'County GIS':'Imported boundary')+' + USGS 3DEP + USDA NAIP';status('Property and surrounding landscape loaded (at least 1,000 ft beyond every parcel edge). Compare the aerial view before using it for planning.');try{canopyCandidates=canopyScan(texture.image);$('trees').disabled=$('density').disabled=false;buildTrees();applyTheme();}catch(e){natureStatus('treeStatus','Canopy analysis unavailable: '+e.message);}applyTheme();}catch(e){$('surface').options[0].disabled=true;status('Real ground terrain loaded, but the aerial request failed: '+e.message+' . Elevation colors are shown instead.');natureStatus('treeStatus','No aerial image available; no estimated trees drawn.');}await hydroPromise;applyTheme();}catch(e){status((model?'Property terrain received; processing error: ':'Unable to load property: ')+e.message);$('mode').textContent=model?'Terrain received · processing incomplete':'GIS retrieval failed — no invented terrain';if(model){$('welcome').style.display='none';atlasDirty=true;}}finally{$('load').disabled=false;}}
$('load').onclick=()=>{$('surface').options[0].disabled=false;load();};$('surface').onchange=()=>{if(mesh)applyTheme();};$('boundary').onchange=()=>{if(edge)edge.visible=$('boundary').checked&&!isPaper();};$('contours').onchange=()=>{if(contour)contour.visible=$('contours').checked;};$('interval').onchange=()=>{if(model){buildContours();applyTheme();}};$('exag').oninput=()=>{$('exval').textContent=Number($('exag').value).toFixed(2).replace(/0$/,'')+'×';if(group)group.scale.y=Number($('exag').value);};$('reset').onclick=()=>view();$('top').onclick=()=>view(true);$('measure').onclick=()=>{stopMapMode();cancelHome();if(tracing)startTrace();measureOn=!measureOn;$('measure').textContent=measureOn?'Measuring…':'Measure';$('pick').textContent=measureOn?'Tap two points on the terrain':'Tap terrain for ground elevation';};$('clear').onclick=clearMeasure;

function propertySourceUI(){const imported=$('propertySource').value==='geojson';$('boundaryFile').disabled=!imported;$('parcel').disabled=imported;}
$('propertySource').onchange=propertySourceUI;
propertySourceUI();
