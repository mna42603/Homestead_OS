import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import assert from 'node:assert/strict';
const read = name => readFileSync(new URL(name, import.meta.url));
const html = read('index.html').toString();
const nodes = new Map();
function getElementById(id) {
  if (!nodes.has(id)) nodes.set(id, {
    style: {}, dataset: {}, addEventListener(){}, querySelector(){return {}},
    getContext(){return {}}, setAttribute(){}, showModal(){}, close(){}
  });
  return nodes.get(id);
}
const context = {matchMedia(){return {matches:false}},document:{getElementById,body:{classList:{add(){}}}},window:{addEventListener(){}}, setInterval(){}, requestAnimationFrame(){}};
for (const [,path] of html.matchAll(/<script src="([^":]+)"/g)) {
  const source = read(path);
  assert(source.length < 65536 && !source.includes('base64,'));
  runInNewContext(source.toString(),context,{filename:path});
}
for (const theme of ['asia','greek','fantasy']) {
  getElementById('theme').value = theme;
  context.paperUI();
  getElementById('atlasReference').onclick();
  const path = getElementById('atlasArt').src;
  assert.equal(path,'art/'+theme+'.webp');
  assert.equal(read(path).toString('ascii',8,12),'WEBP');
}
for (const path of ['index.html','atlas.css']) assert(read(path).length < 65536);
console.log('Atlas startup, source sizes and artwork links passed');

const grid = [0,10,20,30];
assert.equal(context.washSample(grid,2,2,.5,.5),15);
assert.equal(context.washSample(grid,2,2,1,1),30);
assert.equal(context.washSample(grid,2,2,0,.5),10);
assert.deepEqual([-20,0,20].map(context.washRamp),[0,.5,1]);
console.log('Paper wash interpolation and pigment transitions passed');

// The same camera and estimated tree locations must survive a style change.
const evaluate = code => runInNewContext(code,context);
evaluate(`
  model={rings:[]};
  atlasPan=[32,-11];atlasZoom=2;
  $('density').value=1;$('waterWidth').value=10;
  canopyCandidates=Array.from({length:2301},(_,x)=>({x,y:0,rank:x/3000,score:1}));
  treePlan=[[[7,0,.75]]];
`);
for(const key of ['asia','greek','fantasy']){
  getElementById('theme').value=key;
  getElementById('theme').onchange();
  assert.equal(evaluate('JSON.stringify([atlasZoom,...atlasPan])'),'[2,32,-11]');
  assert.equal(getElementById('atlasFrame').style.borderImageSource,'none');
  getElementById('treeScenario').value='existing';
  assert.equal(evaluate('visibleCanopy().length'),2300);
  getElementById('treeScenario').value='planned';
  assert.equal(evaluate('visibleCanopy().length'),2299);
  assert.equal(evaluate('visibleCanopy().some(t=>t.x===7 || t.x===2300)'),false);
}
evaluate('canopyCandidates=[]');
assert.equal(evaluate('visibleCanopy().length'),0);
console.log('Style switching and canopy consistency passed');

// Synthetic properties only: test import parsing and coordinate zone selection.
const polygon=(lon,lat)=>({type:'Polygon',coordinates:[[[lon,lat],[lon+.001,lat],[lon+.001,lat+.001],[lon,lat+.001],[lon,lat]]]});
for(const [lon,lat,zone] of [[-122,38,10],[-94,36,15],[-75,40,18]]) {
  const p=polygon(lon,lat);
  assert.equal(context.boundaryZone(context.readBoundaryPolygon(p)),zone);
  assert.match(context.projectionFor(32600+zone),new RegExp('zone='+zone+' '));
  assert.equal(context.readBoundaryPolygon({type:'FeatureCollection',features:[{type:'Feature',geometry:p}]}).length,1);
}
assert.throws(()=>context.readBoundaryPolygon({type:'Point',coordinates:[0,0]}));
assert.throws(()=>context.readBoundaryPolygon({type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,1]]]}));
assert.throws(()=>context.readBoundaryPolygon({...polygon(-94,36),crs:{}}));
assert.throws(()=>context.readBoundaryPolygon(polygon(10,-30)));
assert.match(context.projectionFor(26915),/datum=NAD83/);
console.log('Synthetic boundary parsing, UTM zones and legacy CRS passed');
