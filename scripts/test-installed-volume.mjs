// Synthetic volume acceptance, only after the isolated first-day browser harness.
import assert from 'node:assert/strict';
import { mkdir, realpath, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
const base=process.env.HOMESTEAD_ACCEPTANCE_URL;
const password=process.env.HOMESTEAD_ACCEPTANCE_PASSWORD;
const run=await realpath(process.env.HOMESTEAD_ACCEPTANCE_VOLUME_ROOT ?? '');
const repo=await realpath(process.cwd());
assert.match(relative(repo,run).replaceAll('\\','/'),/^artifacts\/first-day-[a-f0-9]{32}$/);
assert.match(base ?? '',/^http:\/\/127\.0\.0\.1:\d+$/);
assert.ok(password);
let token;
async function api(path,input,expected=200) {
  const response=await fetch(new URL(path,base),{method:input===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(input===undefined?{}:{body:JSON.stringify(input)})});
  const body=response.status===204?null:await response.json();
  assert.equal(response.status,expected,body?.error ?? 'Unexpected isolated API result'); return body;
}
async function login(){token=(await api('/api/auth/login',{username:'browser_owner',password})).token;}
await login();
const {farmContextId}=await api('/api/data/context');
const count=5000, started=performance.now();
const transaction=(operationId,writes,status=201)=>api('/api/data/transactions',{operationId,farmContextId,writes},status);
for(let offset=0;offset<count;offset+=100){
  const writes=Array.from({length:100},(_,index)=>({id:'scale:'+String(offset+index).padStart(6,'0'),owner:'garden',recordType:'scale-fixture',schemaVersion:5,expectedVersion:null,payload:{label:'Synthetic volume record '+(offset+index),notes:'Synthetic seasonal observations. '.repeat(64)}}));
  const operationId='volume:'+randomUUID();
  const result=await transaction(operationId,writes); assert.equal(result.records.length,100);
  if(offset===0) assert.equal((await transaction(operationId,writes,200)).replayed,true);
}
const writeMs=Math.round(performance.now()-started);
async function records(){
  const all=[]; let cursor;
  do {const query=new URLSearchParams({farmContextId,owner:'garden',recordType:'scale-fixture',limit:'500',...(cursor?{afterId:cursor}:{})}); const page=await api('/api/data/records?'+query);all.push(...page.items);cursor=page.nextCursor;} while(cursor);
  assert.equal(all.length,count); assert.equal(new Set(all.map(item=>item.id)).size,count); return all;
}
const readStart=performance.now(), before=await records(), readMs=Math.round(performance.now()-readStart);
const digest=items=>createHash('sha256').update(JSON.stringify(items.map(({id,payload})=>({id,payload})))).digest('hex');
const originalDigest=digest(before);
const backupDirectory=join(run,'Volume Backups'); await mkdir(backupDirectory);
const destination=await api('/api/backup-destinations',{label:'Synthetic volume backup',kind:'folder',path:backupDirectory},201);
await api('/api/backup-destinations/'+destination.id+'/test',{});
const backupStart=performance.now();
const backup=await api('/api/backups',{runId:'backup:'+randomUUID(),destinationId:destination.id,passphrase:password},201);
const backupMs=Math.round(performance.now()-backupStart);
const original=before[0];
await transaction('volume:'+randomUUID(),[{...original,expectedVersion:original.recordVersion,payload:{label:'Synthetic correction after backup'}}]);
await transaction('volume:'+randomUUID(),[{...original,expectedVersion:original.recordVersion,payload:{label:'Stale write must fail'}}],409);
const preview=await api('/api/restores/preview',{archivePath:backup.archivePath,passphrase:password,mode:'full',selectedOwners:[]},201);
await api('/api/auth/elevate',{password});
const restoreStart=performance.now();
const result=await api('/api/restores/'+preview.restoreId+'/apply',{passphrase:password,safetyDestinationId:destination.id,confirmation:preview.confirmation,resolutions:Object.fromEntries(preview.conflicts.map(item=>[item.recordId,'use-backup']))});
assert.equal(result.status,'complete');
await login();
assert.equal(digest(await records()),originalDigest);
const diagnostics=await api('/api/data/diagnostics');
assert.equal(diagnostics.integrity,'ok'); assert.equal(diagnostics.historyMismatches,0);
const report={records:count,writeMs,paginatedReadMs:readMs,backupMs,restoreAndVerifyMs:Math.round(performance.now()-restoreStart),replay:'passed',staleWrite:'rejected',fullRestoreDigest:'matched',integrity:'ok',scope:'synthetic API volume, not representative UI performance or physical storage interruption'};
await writeFile(join(run,'volume-result.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify(report));
