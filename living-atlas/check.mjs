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
