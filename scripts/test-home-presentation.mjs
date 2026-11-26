import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
const config=JSON.parse((await readFile('artifacts/private-user-acceptance-login.json','utf8')).replace(/^\uFEFF/,''));
assert.equal(new URL(config.url).origin,'http://127.0.0.1:57353');
const auth=await fetch(config.url+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:config.username,password:config.password})});
assert.equal(auth.status,200);const session=await auth.json();
const candidate=process.argv.includes('--candidate');
const ui=resolve((await readFile('artifacts/current-consent-hotfix-root.txt','utf8')).trim(),'dist');
const browser=await chromium.launch({headless:true}),checks=[];
try{for(const width of [1280,390]){
 const context=await browser.newContext({viewport:{width,height:900}}),errors=[];
 context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
 await context.addInitScript(({session,origin})=>{if(location.origin!==origin)return;sessionStorage.setItem('hearthland.auth.token.v1',session.token);sessionStorage.setItem('hearthland.auth.account.v1',JSON.stringify(session.user));},{session,origin:new URL(config.url).origin});
 await context.route('**/*',async route=>{
  const request=route.request(),url=new URL(request.url());
  if(url.origin!==new URL(config.url).origin)return route.abort();
  if(url.pathname.startsWith('/api/')){
   if(!['GET','HEAD'].includes(request.method()))return route.fulfill({status:503,contentType:'application/json',body:'{"error":"Read-only presentation review"}'});
   return route.continue();
  }
  if(!candidate)return route.continue();
  const path=resolve(ui,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));assert.ok(!relative(ui,path).startsWith('..'));
  const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
  try{return route.fulfill({contentType:types[extname(path)]||'application/octet-stream',body:await readFile(path)});}catch{return route.fulfill({status:404,body:'Missing candidate asset'});}
 });
 const page=await context.newPage();
 await page.addLocatorHandler(page.getByRole('dialog',{name:'Create the right record'}),dialog=>dialog.getByRole('button',{name:'Skip',exact:true}).click());
 await page.goto(config.url+'/#overview');
 const link=page.getByRole('link',{name:/See how Homestead OS simplifies the work/});await expect(link).toBeVisible();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:`artifacts/home-presentation-${candidate?'candidate':'live'}-${width}.png`});
 const [deck]=await Promise.all([context.waitForEvent('page'),link.click({timeout:10000})]);await deck.waitForLoadState();
 await expect(deck.locator('.slide.active h1')).toHaveText('Homestead OS');await expect(deck.locator('.slide')).toHaveCount(13);
 await deck.keyboard.press('ArrowRight');await expect(deck.locator('.slide.active .shown')).toHaveCount(1);
 const destinations=await deck.locator('a').evaluateAll(nodes=>nodes.map(n=>n.href));assert.ok(destinations.length>0);assert.ok(destinations.every(href=>new URL(href).origin===new URL(config.url).origin));
 assert.deepEqual(errors,[]);checks.push({width,homeLink:true,newTab:true,slides:13,sameOriginLinks:true,farmWrites:0,pageErrors:errors});await context.close();
}await writeFile(`artifacts/home-presentation-${candidate?'candidate':'live'}-result.json`,JSON.stringify({checks},null,2));console.log(JSON.stringify({checks}));}finally{await browser.close();}
