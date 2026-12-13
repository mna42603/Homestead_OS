'use strict';
function worldPixel(r,g,b,z,slope,grain,p){
 const bright=.299*r+.587*g+.114*b,greenness=g-Math.max(r,b),vegetation=g>b*1.10&&g>=r*.97,forest=vegetation&&bright<120;
 let base=forest?p.wood:vegetation?p.grass:bright>156?p.stone:(b>r*1.13&&b>g*.98?p.water:p.soil);
 // Keep geographic shading and land-cover patterns, not the source photograph's colors.
 let c=new THREE.Color(base),high=new THREE.Color(p.high),rock=new THREE.Color(p.stone);c.lerp(high,Math.max(0,Math.min(.25,z*.25)));c.lerp(rock,Math.max(0,Math.min(.48,(slope-.28)*.55)));c.multiplyScalar(.89+.18*grain);return c;
}
function createWorldTexture(key){
 if(worldTextures.has(key))return worldTextures.get(key);
 const p=worldDesign[key],m=model;if(!p||!m)return null;
 const c=document.createElement('canvas');const scale= Math.min(2,1024/Math.max(m.w,m.h));c.width=Math.max(2,Math.round(m.w*scale));c.height=Math.max(2,Math.round(m.h*scale));const ctx=c.getContext('2d',{willReadFrequently:true});let source=null;
 if(texture?.image){try{ctx.drawImage(texture.image,0,0,c.width,c.height);source=ctx.getImageData(0,0,c.width,c.height).data;}catch(e){source=null;}}
 const result=ctx.createImageData(c.width,c.height),out=result.data;const maxRange=Math.max(1,m.max-m.base);
 for(let j=0;j<c.height;j++)for(let i=0;i<c.width;i++){
  const u=i/(c.width-1)*(m.w-1),v=j/(c.height-1)*(m.h-1),ix=Math.round(u),iy=Math.round(v),idx=iy*m.w+ix,k=4*(j*c.width+i),z=(m.data[idx]-m.base)/maxRange;
  const x1=Math.max(0,ix-1),x2=Math.min(m.w-1,ix+1),y1=Math.max(0,iy-1),y2=Math.min(m.h-1,iy+1);
  const slope=Math.hypot((m.data[iy*m.w+x2]-m.data[iy*m.w+x1])/Math.max(m.dx,(x2-x1)*m.dx),(m.data[y2*m.w+ix]-m.data[y1*m.w+ix])/Math.max(m.dy,(y2-y1)*m.dy));
  let n=(Math.imul(i+17,374761393)^Math.imul(j+29,668265263))>>>0;n=Math.imul(n^(n>>>13),1274126177)>>>0;const grain=(n%1024)/1023;
  const shade=source?worldPixel(source[k],source[k+1],source[k+2],z,slope,grain,p):worldPixel(105,150,70,z,slope,grain,p);
  out[k]=Math.round(Math.min(1,shade.r)*255);out[k+1]=Math.round(Math.min(1,shade.g)*255);out[k+2]=Math.round(Math.min(1,shade.b)*255);out[k+3]=255;
 }
 ctx.putImageData(result,0,0);if(asCanvas)return c;const tex=new THREE.CanvasTexture(c);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=Math.min(renderer.capabilities.getMaxAnisotropy(),4);worldTextures.set(key,tex);return tex;
}
function clearWorldTextures(){for(const t of worldTextures.values())t.dispose();worldTextures.clear();}
function styleTrees(){if(!trees)return;trees.visible=$('trees').checked&&!isPaper();if(isPaper())return;let t=theme(),key=$('theme').value,p=worldDesign[key],neon=key==='tron';trees.children.forEach((o,i)=>{
 const material=o.material;material.color.setHex(neon?(i?t.tree:t.wood):0xffffff);material.emissive.setHex(neon?(i?0x006b9c:0x00446f):key==='future'&&i?0x124650:0);material.emissiveIntensity=neon?.7:key==='future'&&i?.28:0;material.roughness=key==='future'?.4:.95;material.metalness=key==='future'?.15:0;
 if(o.instanceColor){if(!o.userData.originalColors)o.userData.originalColors=o.instanceColor.array.slice();const original=o.userData.originalColors;if(key==='real')o.instanceColor.array.set(original);else{let palette=neon?[0xffffff]:(i?p.tree:p.bark),c=new THREE.Color();for(let k=0;k<o.count;k++){c.setHex(palette[k%palette.length]);c.multiplyScalar(.83+((k*37)%101)/101*.17);o.setColorAt(k,c);}}o.instanceColor.needsUpdate=true;}material.needsUpdate=true;
 });}
function styleWater(){let t=theme(),key=$('theme').value;for(const m of waterMaterials){m.uniforms.tint.value.setHex(t.water);m.uniforms.paper.value=isPaper()?1:0;m.uniforms.neon.value=key==='tron'?1:key==='future'?.62:key==='greek'?.30:key==='fantasy'?.14:0;}}
function applyTheme(){const key=$('theme').value,t=theme(),p=worldDesign[key]||worldDesign.real;$('worldDescription').textContent=p.description;$('surface').disabled=!model||key!=='real';paperUI();atlasDirty=true;if(!scene)return;scene.background.setHex(t.bg);for(const o of scene.children){if(o.isHemisphereLight){o.color.setHex(t.sky);o.groundColor.setHex(t.ambient);o.intensity=p.light;}if(o.isDirectionalLight){o.color.setHex(t.sky);o.intensity=p.sun;}}
 if(mesh){if(styleGround){if(styleGround.map?.userData?.paper)styleGround.map.dispose();styleGround.dispose();styleGround=null;}if(isPaper()){mesh.material=relief;paperDirty=true;updatePaper();}else if(key==='real')mesh.material=$('surface').value==='aerial'&&texture?photoMat:relief;else{styleGround=new THREE.MeshStandardMaterial({color:key==='tron'?t.ground:0xffffff,map:key==='tron'?null:createWorldTexture(key),roughness:key==='tron'?1:p.roughness,metalness:key==='tron'?0:p.metalness,side:THREE.DoubleSide});mesh.material=styleGround;}
 if(gridOverlay){removeNature(gridOverlay);gridOverlay=null;}if(key==='tron'||key==='future'){const m=model,arr=[],step=key==='tron'?12:24;for(let x=m.x0;x<=m.x0+(m.w-1)*m.dx;x+=step){for(let j=1;j<m.h;j++){const a=m.y1-(j-1)*m.dy,b=m.y1-j*m.dy;for(const y of [a,b]){let p=point(x,y,heightAt(x,y)+.15);arr.push(p.x,p.y,p.z);}}}for(let y=m.y1;y>=m.y1-(m.h-1)*m.dy;y-=step){for(let i=1;i<m.w;i++){for(const x of [m.x0+(i-1)*m.dx,m.x0+i*m.dx]){let p=point(x,y,heightAt(x,y)+.15);arr.push(p.x,p.y,p.z);}}}gridOverlay=lines(arr,key==='tron'?0x16baf0:0x358b9d,key==='tron'?.48:.33);group.add(gridOverlay);}}
 if(edge){edge.material.color.setHex(t.border);edge.visible=$('boundary').checked&&!isPaper();}if(contour){contour.material.color.setHex(t.line);contour.material.opacity=isPaper()?.48:.62;}styleTrees();styleWater();if(homeRect)buildHome();drawField();}
$('theme').onchange=()=>{applyTheme();if(model&&isPaper())atlasView();};
