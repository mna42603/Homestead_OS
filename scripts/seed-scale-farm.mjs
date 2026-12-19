import assert from 'node:assert/strict';
import { readFile, writeFile, realpath, statfs } from 'node:fs/promises';
import { relative, join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { storedFarmFixture, inspectFixture, scaleProfiles } from './scale-farm-fixture.mjs';
const root = await realpath(process.env.HOMESTEAD_SCALE_ROOT ?? '');
const repo = await realpath(process.cwd());
assert.match(relative(repo,root).replaceAll('\\','/'), /^artifacts\/scale-[a-f0-9]{32}$/);
const config = JSON.parse((await readFile(join(root,'fixture.json'),'utf8')).replace(/^\uFEFF/,''));
assert.equal(config.syntheticOnly,true); assert.ok(scaleProfiles[config.profile]);
assert.match(config.url,/^http:\/\/127\.0\.0\.1:\d+$/);
const inspection=inspectFixture(config.profile,true);
assert.equal(inspection.oversized.length,0,'Individual records exceed the safe batch size.');
const disk=await statfs(root); assert.ok(Number(disk.bavail)*Number(disk.bsize)>Math.max(2*1024**3,inspection.payloadBytes*12),'Insufficient disk space for database, revisions, operations and recovery copies.');
let token;
async function api(path,input,status=200) {
 const response=await fetch(config.url+path,{method:input===undefined?'GET':'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(input===undefined?{}:{body:JSON.stringify(input)})});
 assert.equal(response.status,status,`Synthetic API status for ${path.split('?')[0]}`); return response.json();
}
assert.equal((await api('/api/auth/bootstrap-status')).needs_owner,true,'Only a new installation may be seeded.');
const password='Synthetic-'+randomUUID()+'!';
const bootstrapToken=process.env.HOMESTEAD_BOOTSTRAP_TOKEN;
assert.ok(bootstrapToken,'HOMESTEAD_BOOTSTRAP_TOKEN is required to seed a new installation.');
const session=await api('/api/auth/bootstrap',{username:'scale_owner',display_name:'Synthetic scale owner',password,role:'owner',bootstrap_token:bootstrapToken},201); token=session.token;
await writeFile(join(root,'private-login.json'),JSON.stringify({username:'scale_owner',password,url:config.url}));
const {farmContextId}=await api('/api/data/context');
assert.equal((await api('/api/data/records?'+new URLSearchParams({farmContextId,limit:'1'}))).items.length,0,'Refusing to seed existing records.');
let batch=[],bytes=0,sequence=0,count=0,observations=0;const start=performance.now();const digest=createHash('sha256');
async function flush(){
 if(!batch.length)return;
 const operationId=`scale:${config.profile}:${sequence++}`;
 const result=await api('/api/data/transactions',{operationId,farmContextId,writes:batch},201);
 assert.equal(result.records.length,batch.length);
 count+=batch.length;batch=[];bytes=0;
 if(sequence%50===0)console.log(JSON.stringify({profile:config.profile,persistedRecords:count,elapsedMs:Math.round(performance.now()-start)}));
}
for(const entry of storedFarmFixture(config.profile,farmContextId,session.user.id)) {
 const sourceId=typeof entry.payload.id==='string'?entry.payload.id:'document-1';
 const id=entry.nativeId??[farmContextId,entry.owner,entry.sourceKey,sourceId].map(encodeURIComponent).join(':');
 const write={id,owner:entry.owner,recordType:entry.recordType,schemaVersion:6,expectedVersion:0,status:'active',payload:entry.payload,sourceOwner:entry.owner,sourceRecordId:sourceId,sourceRoutineId:null};
 const text=JSON.stringify(write);if(batch.length>=100||bytes+Buffer.byteLength(text)>850000)await flush();
 batch.push(write);bytes+=Buffer.byteLength(text);observations+=entry.businessCount;digest.update(JSON.stringify({id,payload:entry.payload}));
}
await flush();assert.equal(count,inspection.databaseRecords);assert.equal(observations,scaleProfiles[config.profile].observations);
let attachmentBytes=0;
const linkedAnimal=[farmContextId,'livestock','homestead.livestock.animals.full','synthetic:animal:0000000'].map(encodeURIComponent).join(':');
for(let index=0;index<2;index++) {
 const bytes=Buffer.from(`Synthetic animal inspection ${index} for deterministic capacity acceptance.`);
 const result=await api('/api/documents',{id:`synthetic-document:${index}`,owner:'livestock',recordId:linkedAnimal,fileName:`synthetic-inspection-${index}.txt`,mediaType:'text/plain',contentBase64:bytes.toString('base64'),privacyClass:'household',category:'inspection',safeCaption:'Synthetic inspection',sourceDate:'2026-09-18'},201);
 assert.equal(result.contentHash,createHash('sha256').update(bytes).digest('hex'));attachmentBytes+=bytes.length;
}
const diagnostics=await api('/api/data/diagnostics');assert.equal(diagnostics.integrity,'ok');assert.equal(diagnostics.historyMismatches,0);
const report={...inspection,persistedRecords:count,documents:2,attachmentBytes,businessObservations:observations,writeMs:Math.round(performance.now()-start),fixtureOrderDigest:digest.digest('hex'),integrity:diagnostics.integrity,historyMismatches:diagnostics.historyMismatches,scope:'Synthetic initial persistence; module UAT, concurrency, backup and device acceptance are separate.'};
await writeFile(join(root,'seed-result.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
