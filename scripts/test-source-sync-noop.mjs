import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = 'source';
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui=resolve('dist');
const output = resolve('artifacts/monday-source-sync-review'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1366,height:900}]) {
  const context = await browser.newContext({viewport}); const page = await context.newPage(); page.setDefaultTimeout(30000); const errors = [], external = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(session => { sessionStorage.setItem('hearthland.auth.token.v1', session.token); sessionStorage.setItem('hearthland.auth.account.v1', JSON.stringify(session.user)); }, owner);
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if(url.origin !== new URL(fixture.url).origin){external.push(url.origin);return route.abort();}
    if(url.pathname.startsWith('/api/')) return route.continue();
    const path = resolve(ui, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)); assert.ok(!relative(ui,path).startsWith('..'));
    try {return route.fulfill({status:200,contentType:mime[extname(path)]||'application/octet-stream',body:await readFile(path)});} catch{return route.fulfill({status:404,body:'Missing UI file'});}
  });
  await page.addLocatorHandler(page.getByRole('dialog',{name:'Create the right record'}), dialog => dialog.getByRole('button',{name:'Skip',exact:true}).click());
  await page.goto(fixture.url+'/#overview');
  await expect(page.getByRole('heading',{name:/Welcome to/})).toBeVisible();
  const writes=[];
  page.on('request',request=>{if(new URL(request.url()).pathname==='/api/data/transactions'){const body=request.postDataJSON();for(const write of body.writes||[])if(['tasks','calendar','scheduling'].includes(write.owner))writes.push({owner:write.owner,id:write.id});}});
  const snapshot=async()=>{const out={};for(const ownerName of ['tasks','calendar','scheduling']){const response=await api(owner.token,'/api/data/records?owner='+ownerName+'&limit=500');assert.ok(!response.nextCursor,'Demo snapshot requires all rows');out[ownerName]=response.items.map(r=>[r.id,r.recordVersion]);}return out;};
  const before=await snapshot(),start=performance.now();
  await page.goto(fixture.url+'/#livestock');
  await expect(page.getByRole('heading',{name:'Your animals',exact:true})).toBeVisible();
  await expect(page.getByText('Saving changes to this computer… Keep this window open until saving finishes.',{exact:true})).toHaveCount(0,{timeout:30000});
  await page.goto(fixture.url+'/#overview');
  await expect(page.getByRole('heading',{name:/Welcome to/})).toBeVisible();
  await page.goto(fixture.url+'/#livestock');
  await expect(page.getByRole('heading',{name:'Your animals',exact:true})).toBeVisible();
  await expect(page.getByText('Saving changes to this computer… Keep this window open until saving finishes.',{exact:true})).toHaveCount(0,{timeout:30000});
  assert.deepEqual(await snapshot(),before);assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
  const report={twoLivestockVisits:true,elapsedMs:Math.round(performance.now()-start),unchangedWorkVersions:true,workWrites:writes.length,pageErrors:errors};
  await writeFile(join(output,'result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  await context.close();
}}finally{await browser.close();}
