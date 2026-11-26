import {chromium,expect} from '@playwright/test';
import {resolve,join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const root=resolve('artifacts/monday-customer-presentation');
const render=join(root,'build/rendered');await mkdir(render,{recursive:true});
const browser=await chromium.launch({headless:true});
const page=await browser.newPage({viewport:{width:1600,height:900}});
const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));
await page.route(/^https?:/,r=>{network.push(r.request().url());return r.abort();});
try{
 await page.goto(pathToFileURL(join(root,'output/Homestead-OS-Customer-Presentation.html')).href);
 await expect(page.locator('.slide.active h1')).toHaveText('Homestead OS');
 await page.keyboard.press('ArrowRight');await expect(page.locator('.slide.active .shown')).toHaveCount(1);
 await page.keyboard.press('n');await expect(page.locator('#notes')).toBeVisible();await page.keyboard.press('Escape');
 await page.keyboard.press('m');await expect(page.locator('#menu')).toBeVisible();await page.keyboard.press('Escape');
 const results=[];
 const slideCount=await page.locator('.slide').count();
 for(let i=0;i<slideCount;i++){
  await page.evaluate(index=>{window.presentationControl.go(index);window.presentationControl.revealAll();},i);
  await page.waitForTimeout(750);
  const problems=await page.locator('.slide.active').evaluate(slide=>{
   const r=slide.getBoundingClientRect();return [...slide.querySelectorAll('h1,h2,p,img,figcaption,a')].filter(el=>{const b=el.getBoundingClientRect();return b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1||(el.tagName==='IMG'&&!el.naturalWidth);}).map(el=>({tag:el.tagName,text:el.textContent?.slice(0,70)}));
  });
  await page.screenshot({path:join(render,`slide-${String(i+1).padStart(2,'0')}.png`)});
  results.push({slide:i+1,problems});
 }
 await page.pdf({path:join(root,'output/Homestead-OS-Customer-Presentation.pdf'),printBackground:true,preferCSSPageSize:true});
 await page.emulateMedia({reducedMotion:'reduce'});await page.evaluate(()=>window.presentationControl.go(0));
 await page.keyboard.press('ArrowRight');await expect(page.locator('.slide.active .shown')).toHaveCount(1);
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.ok(results.every(r=>!r.problems.length),JSON.stringify(results));
 await writeFile(join(root,'build/validation.json'),JSON.stringify({slides:slideCount,controls:true,notes:true,chapters:true,reducedMotion:true,networkRequests:network.length,pageErrors:errors,results},null,2));
 console.log(JSON.stringify({slides:slideCount,controls:true,notes:true,chapters:true,reducedMotion:true,networkRequests:0,geometry:'passed',pdf:true}));
}finally{await browser.close();}
