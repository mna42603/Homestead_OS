import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, relative, extname } from 'node:path';
import { chromium, expect } from '@playwright/test';
const config=JSON.parse((await readFile('artifacts/private-user-acceptance-login.json','utf8')).replace(/^\uFEFF/,''));
assert.equal(new URL(config.url).origin,'http://127.0.0.1:57353');
const auth=await fetch(config.url+'/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username:config.username,password:config.password})});
assert.equal(auth.status,200);const session=await auth.json();
const candidate=process.argv[2] !== 'live';
const ui=resolve((await readFile('artifacts/current-consent-hotfix-root.txt','utf8')).trim(),'dist');
const browser=await chromium.launch({headless:true}),checks=[];
try{for(const width of [1280,768,390]){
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
 await page.goto(config.url+'/#setup/network');
 await expect(page.getByRole('heading',{name:'Connect without giving up control'})).toBeVisible();
 const choice=page.getByLabel('Do you already use a private VPN?');
 await choice.selectOption('none');
 await expect(page.getByRole('heading',{name:'Recommended: a private device network'})).toBeVisible();
 await page.getByRole('button',{name:'Guide me through Tailscale'}).click();
 await expect(page.getByLabel('Homestead OS local web port on the host')).toHaveValue('57353');
 await expect(page.locator('.private-access-command')).toHaveText('tailscale serve --bg --https=443 http://127.0.0.1:57353');
 await page.getByLabel('Homestead OS local web port on the host').fill('443; whoami');
 await expect(page.locator('.private-access-command')).toHaveCount(0);
 await page.getByLabel('Homestead OS local web port on the host').fill('57353');
 await expect(page.getByRole('heading',{name:'3. Test at home and away'})).toBeVisible();
 await page.getByText('Troubleshooting and turning access off',{exact:true}).click();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:`artifacts/private-access-${candidate?'candidate':'live'}-${width}.png`,fullPage:true});
 await choice.selectOption('other');
 await expect(page.getByRole('heading',{name:'2. Connect through your existing VPN'})).toBeVisible();
 await expect(page.locator('.private-access-command')).toHaveCount(0);
 await choice.selectOption('local');
 await expect(page.getByRole('heading',{name:'You can keep working here'})).toBeVisible();
 await expect(page.getByRole('heading',{name:'3. Test at home and away'})).toHaveCount(0);
 assert.deepEqual(errors,[]);checks.push({width,allBranches:true,invalidPortBlocked:true,farmWrites:0,pageErrors:errors});await context.close();
}await writeFile(`artifacts/private-access-${candidate?'candidate':'live'}-result.json`,JSON.stringify({checks},null,2));console.log(JSON.stringify({checks}));}finally{await browser.close();}
