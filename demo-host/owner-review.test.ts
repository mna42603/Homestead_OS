// @ts-nocheck
import { afterEach, describe, expect, it, vi } from "vitest";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ownerIdentityDigest } from "./owner-auth.mjs";
import { createOwnerReviewHandler } from "./owner-review.mjs";
let root="", server;
afterEach(async()=>{if(server)await new Promise(resolve=>server.close(resolve));server=null;if(root)await rm(root,{recursive:true,force:true});root="";});
const record={recordVersion:1,feedbackId:"FB-ONE",receivedAt:"2026-07-19T00:00:00Z",status:"new",payload:{target:{id:"tasks.add",pageId:"tasks",pageTitle:"Tasks",route:"/#tasks",label:"Add task"},report:{goal:"Add a task",expected:"Saved",actual:"Nothing",comment:"Help",category:"not-working",severity:"major",replyName:"Private Person",replyAddress:"private@example.com"},runtime:{buildVersion:"phase-4",browser:{name:"Chrome"},operatingSystem:{family:"Windows"},device:{class:"desktop"}},evidence:{screenshot:{mimeType:"image/png",dataUrl:"data:image/png;base64,iVBORw0KGgo=",byteCount:8}}}};
describe("private owner feedback review surface",()=>{
  it("separates authorization, protects mutations, and publishes only after review",async()=>{
    root=await mkdtemp(join(tmpdir(),"owner-review-"));const feedback=join(root,"feedback","2026-07");await mkdir(feedback,{recursive:true});await writeFile(join(feedback,"FB-ONE.json"),JSON.stringify(record));
    const allowlist=join(root,"owners.txt");await writeFile(allowlist,ownerIdentityDigest("owner@example.com")+"\n");
    const publisher={publish:vi.fn(async()=>({number:22,url:"https://github.com/mna42603/Homestead_OS/issues/22",disposition:"created"}))};
    const handler=createOwnerReviewHandler({feedbackRoot:join(root,"feedback"),allowlistPath:allowlist,auditPath:join(root,"owner-audit.log"),publisher});
    server=createServer((request,response)=>handler(request,response,{identity:String(request.headers["x-test-identity"]||"")}));
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));const base=`http://127.0.0.1:${server.address().port}`;
    expect((await fetch(base+"/__owner/feedback",{headers:{"x-test-identity":"tester@example.com"}})).status).toBe(403);
    const queue=await fetch(base+"/__owner/feedback",{headers:{"x-test-identity":"owner@example.com"}});expect(queue.status).toBe(200);const cookie=queue.headers.get("set-cookie").split(";")[0];expect(cookie).toContain("__Host-homestead_owner_session");const queueHtml=await queue.text();expect(queueHtml).not.toContain("private@example.com");expect(queueHtml).toContain('<meta name="viewport"');expect(queueHtml).toContain("@media(max-width:560px)");
    const detail=await fetch(base+"/__owner/feedback/FB-ONE",{headers:{"x-test-identity":"owner@example.com",cookie}});const detailHtml=await detail.text();expect(detailHtml).toContain("Proposed GitHub issue");expect(detailHtml).not.toContain("private@example.com");const csrf=detailHtml.match(/name="csrf" value="([^"]+)"/)[1];
    const crossOrigin=await fetch(base+"/__owner/feedback/FB-ONE/review",{method:"POST",redirect:"manual",headers:{"x-test-identity":"owner@example.com",cookie,"content-type":"application/x-www-form-urlencoded",origin:"https://attacker.example"},body:new URLSearchParams({csrf,revision:"0",status:"reviewed"})});expect(crossOrigin.status).toBe(403);
    const bad=await fetch(base+"/__owner/feedback/FB-ONE/review",{method:"POST",redirect:"manual",headers:{"x-test-identity":"owner@example.com",cookie,"content-type":"application/x-www-form-urlencoded",origin:base},body:"csrf=wrong&revision=0&status=reviewed"});expect(bad.status).toBe(403);
    const reviewed=await fetch(base+"/__owner/feedback/FB-ONE/review",{method:"POST",redirect:"manual",headers:{"x-test-identity":"owner@example.com",cookie,"content-type":"application/x-www-form-urlencoded",origin:base},body:new URLSearchParams({csrf,revision:"0",status:"reviewed",ownerSummary:"Task add fails",ownerNotes:"Reproduced",redactions:"Removed names"})});expect(reviewed.status).toBe(303);
    const publish=await fetch(base+"/__owner/feedback/FB-ONE/publish",{method:"POST",redirect:"manual",headers:{"x-test-identity":"owner@example.com",cookie,"content-type":"application/x-www-form-urlencoded",origin:base},body:new URLSearchParams({csrf,revision:"1"})});expect(publish.status).toBe(303);expect(publisher.publish).toHaveBeenCalledTimes(1);
    const stored=JSON.parse(await readFile(join(feedback,"FB-ONE.json"),"utf8"));expect(stored.review).toMatchObject({status:"published",githubIssue:{number:22}});
    const audit=await readFile(join(root,"owner-audit.log"),"utf8");expect(audit).toContain("OWNER-");expect(audit).not.toContain("owner@example.com");
  });
});
