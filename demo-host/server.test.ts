// @ts-nocheck
import { afterEach, describe, expect, it } from "vitest";
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInvitation, emptyAccessState, redeemInvitation, revokeTester, writeAccessState } from "./access-store.mjs";

let directory="";
let server;
afterEach(async()=>{ if(server) await new Promise((resolve)=>server.close(resolve)); server=null; if(directory) await rm(directory,{recursive:true,force:true}); directory=""; });
describe("protected static demo gateway",()=>{
  it("denies direct traffic and serves only active testers with safe headers",async()=>{
    directory=await mkdtemp(join(tmpdir(),"homestead-demo-gateway-"));
    const staticRoot=join(directory,"static"), dataRoot=join(directory,"data");
    await mkdir(join(staticRoot,"assets"),{recursive:true}); await mkdir(dataRoot,{recursive:true});
    await writeFile(join(staticRoot,"index.html"),"<html>demo</html>");
    await writeFile(join(staticRoot,"assets","app.js"),"console.log('demo')");
    const state=emptyAccessState();
    const invitation=createInvitation(state,{alias:"TESTER-01",email:"tester@example.com"});
    redeemInvitation(state,invitation.token,"tester@example.com");
    const statePath=join(dataRoot,"access-state.json");
    await writeAccessState(statePath,state);
    process.env.DEMO_STATIC_ROOT=staticRoot;
    process.env.DEMO_ACCESS_STATE_PATH=statePath;
    process.env.DEMO_ACCESS_LOG_PATH=join(dataRoot,"access.log");
    process.env.DEMO_FEEDBACK_PATH=join(dataRoot,"feedback");
    process.env.DEMO_MAX_DEVICES="2";
    process.env.DEMO_SESSION_MINUTES="60";
    const {createDemoGateway,createFeedbackRateLimiter}=await import("./server.mjs");
    const limiter=createFeedbackRateLimiter({limit:2,windowMs:1000});
    expect([limiter.allow("tester",1000),limiter.allow("tester",1000),limiter.allow("tester",1000),limiter.allow("tester",2001)]).toEqual([true,true,false,true]);
    server=createDemoGateway();
    await new Promise((resolve)=>server.listen(0,"127.0.0.1",resolve));
    const base=`http://127.0.0.1:${server.address().port}`;
    expect((await fetch(base+"/")).status).toBe(401);
    const headers={"cf-access-authenticated-user-email":"tester@example.com","cf-access-jwt-assertion":"synthetic-signed-assertion-for-test"};
    const page=await fetch(base+"/",{headers});
    expect(page.status).toBe(200);
    expect(page.headers.get("content-security-policy")).toContain("connect-src 'self'");
    expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(page.headers.get("cache-control")).toContain("no-store");
    expect(page.headers.get("x-robots-tag")).toContain("noindex");
    const cookie=page.headers.get("set-cookie").split(";")[0];
    expect(cookie).toContain("__Host-homestead_demo_device");
    const asset=await fetch(base+"/assets/app.js",{headers:{...headers,cookie}});
    expect(asset.headers.get("cache-control")).toContain("immutable");
    const sessionResponse=await fetch(base+"/__demo/access/session",{headers:{...headers,cookie}});
    const session=await sessionResponse.json();
    expect(session).toMatchObject({state:"authenticated",alias:"TESTER-01"});
    expect(JSON.stringify(session)).not.toContain("tester@example.com");
    const feedback={
      kind:"homestead-demo-feedback",version:1,formVersion:"2026.07.19.1",
      target:{id:"tasks.record-row",pageId:"page.tasks",pageTitle:"Tasks",route:"#tasks",moduleId:"module.tasks",capabilityId:"capability.task-lifecycle",type:"record",label:"Feed north coop",entityType:"task",demoRecordId:"demo-seed-task-feed",activeTab:null,subview:null,modal:null,workflowStep:null,parentTargetIds:["page.tasks.root"]},
      report:{goal:"Complete chore",expected:"Task completes",actual:"Nothing happened",comment:"",category:"not-working",severity:"major",replyName:"Tester",replyAddress:"reply@example.com"},
      runtime:{
        applicationVersion:"0.1.0",buildVersion:"phase-3.0.0",buildId:"build-111",demoSchemaVersion:1,demoSeedVersion:"2026.07.18.1",disclosureVersion:"2026.07.19.2",
        route:"#tasks",pageId:"page.tasks",moduleId:"module.tasks",capabilityId:"capability.task-lifecycle",selectedFeedbackTargetId:"tasks.record-row",selectedEntityType:"task",selectedDemoRecordId:"demo-seed-task-feed",
        activeTab:null,subview:null,modal:null,workflowStep:null,enabledDemoCapabilityFlags:["capability.task-lifecycle"],
        browser:{name:"Chrome",version:"126"},operatingSystem:{family:"Windows",version:"10"},
        device:{class:"desktop",touch:false,viewportWidth:1440,viewportHeight:900,devicePixelRatio:1},
        locale:"en-US",timeZone:"America/Chicago",preferences:{colorScheme:"light",reducedMotion:false,increasedContrast:false},
        online:true,displayMode:"browser",storage:{available:true,state:"ready",approximateUsageBytes:null,approximateQuotaBytes:null},
        lastSuccessfulDemoExportAt:null,timestamp:"2026-07-19T12:00:00.000Z",
      },
      evidence:{screenshot:null},
      cookie:"must-not-be-stored",
    };
    const accepted=await fetch(base+"/__demo/feedback",{
      method:"POST",
      headers:{...headers,cookie,"content-type":"application/json"},
      body:JSON.stringify(feedback),
    });
    expect(accepted.status).toBe(201);
    expect(await accepted.json()).toMatchObject({feedbackId:expect.stringMatching(/^FB-\d{8}-[A-F0-9]{10}$/)});
    const months=await readdir(join(dataRoot,"feedback"));
    const files=await readdir(join(dataRoot,"feedback",months[0]));
    const stored=await readFile(join(dataRoot,"feedback",months[0],files[0]),"utf8");
    expect(stored).toContain("reply@example.com");
    expect(stored).not.toContain("tester@example.com");
    expect(stored).not.toContain("must-not-be-stored");
    const invalid=await fetch(base+"/__demo/feedback",{
      method:"POST",
      headers:{...headers,cookie,"content-type":"application/json"},
      body:JSON.stringify({...feedback,report:{...feedback.report,goal:""}}),
    });
    expect(invalid.status).toBe(400);
    const wrongType=await fetch(base+"/__demo/feedback",{
      method:"POST",
      headers:{...headers,cookie},
    });
    expect(wrongType.status).toBe(415);
    revokeTester(state,invitation.tester.id);
    await writeAccessState(statePath,state);
    const revoked=await fetch(base+"/__demo/access/session",{headers:{...headers,cookie}});
    expect(revoked.status).toBe(403);
    expect((await revoked.json()).state).toBe("revoked");
  });
});
