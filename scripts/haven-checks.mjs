import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm,readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {config,audit} from './haven-stage.mjs';

for(const target of ['pages','nas']){
  test(target+' uses a local fixture-only demo and a confined output tree',async t=>{
    const options=config(target);
    const base=target==='pages'?'/homestead-preview/':'/';
    assert.equal(options.base,base);
    assert.equal(options.mode,'demo');
    assert.equal(options.publicDir,false);
    assert.equal(options.define['import.meta.env.VITE_APP_MODE'],'"demo"');
    assert.equal(options.define['import.meta.env.VITE_DEMO_DEPLOYMENT'],'"local"');
    const dir=await mkdtemp(join(tmpdir(),'haven-test-'));
    t.after(()=>rm(dir,{force:true,recursive:true}));
    const html=`<meta name="robots" content="noindex"><meta http-equiv="Content-Security-Policy" content="connect-src 'none'"><link href="${base}favicon.svg"><script src="${base}assets/main.js"></script>`;
    const entry=join(dir,'index.html');
    await mkdir(join(dir,'assets'));
    await writeFile(join(dir,'assets/main.js'),'console.log(1)');
    await writeFile(join(dir,'favicon.svg'),'<svg/>');
    await writeFile(entry,html);
    assert.equal(Object.keys(await audit(dir,target)).length,3);
    await writeFile(entry,html.replace("'none'","'self'"));
    await assert.rejects(audit(dir,target),/policy/);
    await writeFile(entry,html.replace('main.js','absent.js'));
    await assert.rejects(audit(dir,target),/reference/);
    await writeFile(entry,html);
    await writeFile(join(dir,'records.sqlite'),'fixture');
    await assert.rejects(audit(dir,target),/Unexpected/);
    await rm(join(dir,'records.sqlite'));
    await writeFile(join(dir,'assets/main.js'),'-----BEGIN PRIVATE KEY-----');
    await assert.rejects(audit(dir,target),/sensitive/);
  });
}
test('no production target or wildcard NAS binding', async()=>{
 assert.throws(()=>config('production'));
 const yaml=await readFile(new URL('../deploy/compose.preview.yaml',import.meta.url),'utf8');
 assert.match(yaml,/127\.0\.0\.1:4180:8080/);
 assert.match(yaml,/read_only: true/);
});
