import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { scaleClient } from './scale-client.mjs';
const { root, owner, api } = await scaleClient('smoke');
const fixture = JSON.parse((await readFile(join(root, 'fixture.json'), 'utf8')).replace(/^\uFEFF/, ''));
assert.notEqual(new URL(fixture.url).port, '57353');
const mode = process.argv[2] || 'source'; assert.ok(['source','candidate','demo'].includes(mode));
const candidate = resolve((await readFile('artifacts/current-consent-hotfix-root.txt', 'utf8')).trim(), 'dist');
const installed = JSON.parse((await readFile('artifacts/current-user-acceptance.json','utf8')).replace(/^\uFEFF/, ''));
const ui = mode === 'demo' ? join(root,'App/ui') : mode === 'source' ? resolve('dist') : candidate;
const output = resolve('artifacts/monday-demo-'+mode+(process.argv[3]?'-focused':'')); await mkdir(output, { recursive: true });
const mime = { '.js':'text/javascript', '.css':'text/css', '.html':'text/html', '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg', '.webp':'image/webp', '.woff2':'font/woff2' };
const browser = await chromium.launch({ headless: true }); const results = [];
try { for (const viewport of [{width:1366,height:900},{width:768,height:1024},{width:390,height:844}]) {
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
  for(const route of ['overview','tasks','calendar','garden','livestock','property','inventory','homeschool','weather-history','setup/profile','setup/land','setup/weather','setup/external','setup/users','setup/backup','setup/network','setup/updates'].filter(route=>!process.argv[3]||process.argv[3].split(',').includes(route))) {
    const start=performance.now(),errorStart=errors.length;
    let failure=null;
    try {
      await page.goto(fixture.url+'/#'+route);
      await expect(page.locator(route==='setup/users'?'.content h2':'.content h1').first()).toBeVisible({timeout:30000});
      await expect(page.getByRole('heading',{name:'Opening this page…',exact:true})).toHaveCount(0);
      if(route==='setup/users')await expect(page.getByRole('heading',{name:/^\d+ active accounts?$/})).toBeVisible({timeout:30000});
    }catch(error){failure=String(error.message).slice(0,400);}
    const headings=await page.locator(route==='setup/users'?'.content h2':'.content h1').allTextContents();
    const alerts=await page.locator('.content [role=alert]').allTextContents();
    const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    const blocked=await page.getByText('This page could not open',{exact:true}).count() || headings.some(text=>text.includes('not currently available'));
    const screenshot=route.replaceAll('/','-')+'-'+viewport.width+'.png';
    await page.screenshot({path:join(output,screenshot)});
    const result={route,width:viewport.width,readyMs:Math.round(performance.now()-start),headings,alerts,overflow,blocked:Boolean(blocked),pageErrors:errors.slice(errorStart),failure};
    results.push(result);console.log(JSON.stringify(result));
    await writeFile(join(output,'route-result.json'),JSON.stringify(results,null,2));
  }
  await context.close();
}}finally{await browser.close();}
