import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = 'candidate';
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui = mode === 'baseline' ? join(installed.run, 'App/app/ui') : candidate;
const output = resolve('artifacts/overview-events-review'); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1280,height:900},{width:390,height:844}]) {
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
  await page.route('**/api/data/records?**',async route=>{
    const url=new URL(route.request().url());
    if(url.searchParams.get('owner')!=='calendar') return route.fallback();
    const response=await route.fetch();const body=await response.json();
    assert.ok(body.items?.length>=2,'Synthetic calendar seed required');
    const today=new Date().toLocaleDateString('en-CA');
    body.items=body.items.slice(0,2).map((record,index)=>({...record,payload:{...record.payload,title:index?'Community planting and irrigation planning meeting with the whole household':'Farrier visit',startDate:today,endDate:'',startTime:index?'14:30':'',allDay:!index,archived:false,categoryId:index?'garden':'appointment'}}));
    body.nextCursor=null;body.hasMore=false;
    return route.fulfill({response,json:body});
  });
  await page.goto(fixture.url+'/#overview');
  const list=page.locator('.overview-events');
  await expect(list.locator('.overview-event')).toHaveCount(2);
  await expect(list).toContainText('All day');await expect(list).toContainText('2:30 PM');
  await expect(list).toContainText('Appointment');await expect(list).toContainText('Garden');
  const widths=await list.locator('h3').evaluateAll(elements=>elements.map(el=>el.getBoundingClientRect().width));
  assert.ok(widths.every(width=>width>170),JSON.stringify(widths));
  assert.ok(await list.evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await list.screenshot({path:join(output,`events-${viewport.width}.png`)});
  assert.deepEqual(errors,[]);
  results.push({width:viewport.width,titleWidths:widths,allDayAndTimedVisible:true,categoriesReadable:true,noOverflow:true,pageErrors:errors});
  await context.close();
}}finally{await browser.close();}
await writeFile(join(output,'result.json'),JSON.stringify(results,null,2));console.log(JSON.stringify(results));
