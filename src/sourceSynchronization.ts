import { hasPatchChanges } from "./recordPatch";
import { dateOnlyFromLocalDate } from "./canonicalValues";
import { allEvents, archiveEvent, createEvent, getEventByDedupKey, updateGeneratedEvent } from "./eventRepository";
import { ensureTaskSchedule } from "./taskScheduleSync";
import { createTask, getTaskByDedupKey, listTasks, updateTask } from "./taskRepository";
import type { RecurrenceRule, ScheduleSource } from "./scheduling";
export type SourceOutputType="informational"|"actionable"|"both";
export type SourceRoutine={source:Exclude<ScheduleSource,"manual">;sourceRecordId:string;sourceRoutineId:string;sourceStageId?:string|null;outputType:SourceOutputType;enabled:boolean;deleted?:boolean;title:string;description?:string;dueDate:string;time?:string;recurrence?:RecurrenceRule;intervalDays?:number|null;recurrenceEndDate?:string|null;recurrenceCount?:number|null;reminderMinutes?:number|null;category?:string;defaultAssigneeIds?:string[];visibility?:"private"|"assigned"|"household"|"workforce";verificationRequired?:boolean;adapterVersion?:string;primaryAssetId?:string|null;relatedAssetIds?:string[];sourceLocationId?:string|null;workInstructions?:string;requiredEquipment?:string[];requiredParts?:string[];checklist?:string[];priority?:"low"|"normal"|"high"|"urgent";estimatedMinutes?:number|null;maintenancePlanId?:string|null};
export type SourceSyncResult={ok:true;taskId:string|null;eventId:string|null;dedupKeys:string[]}|{ok:false;code:"malformed-source"|"duplicate-source-output"|"sync-conflict";message:string};
const sourceFields=["title","description","dueDate","dueTime","categoryId","recurrence","reminderMinutes","assigneeIds","visibility","verificationRequired","primaryAssetId","relatedAssetIds","sourceLocationId","workInstructions","requiredEquipment","requiredParts","checklist","priority","estimatedMinutes"];
export const sourceDedupKey=(routine:SourceRoutine,output:"actionable"|"informational")=>[routine.source,routine.sourceRecordId,routine.sourceRoutineId,routine.sourceStageId??"-",output].join(":");
const desired=(routine:SourceRoutine,output:"actionable"|"informational")=>routine.outputType===output||routine.outputType==="both";
const isFuture=(date:string)=>!date||date>=dateOnlyFromLocalDate(new Date());
export function synchronizeSourceRoutine(routine:SourceRoutine):SourceSyncResult{
 if(!routine.sourceRecordId||!routine.sourceRoutineId||!routine.title.trim()||!routine.dueDate)return{ok:false,code:"malformed-source",message:"The source routine is missing a stable ID, title, or due date."};
 const taskKey=sourceDedupKey(routine,"actionable"),eventKey=sourceDedupKey(routine,"informational"),enabled=routine.enabled&&!routine.deleted;
 let task=getTaskByDedupKey(taskKey),event=getEventByDedupKey(eventKey);
 if(enabled&&desired(routine,"actionable")){
  const controlled={title:routine.title.trim(),description:routine.description??"",detail:routine.description??"",dueDate:routine.dueDate,dueTime:routine.time??"",time:routine.time??"",categoryId:routine.category??"care",recurrence:routine.recurrence??"none",recurrenceIntervalDays:routine.intervalDays??null,recurrenceEndDate:routine.recurrenceEndDate??null,recurrenceCount:routine.recurrenceCount??null,reminderMinutes:routine.reminderMinutes??null,assigneeIds:routine.defaultAssigneeIds??[],visibility:routine.visibility??"household",verificationRequired:routine.verificationRequired??false,primaryAssetId:routine.primaryAssetId??null,relatedAssetIds:routine.relatedAssetIds??[],sourceLocationId:routine.sourceLocationId??null,workInstructions:routine.workInstructions??routine.description??"",requiredEquipment:routine.requiredEquipment??[],requiredParts:routine.requiredParts??[],checklist:routine.checklist??[],priority:routine.priority??"normal",estimatedMinutes:routine.estimatedMinutes??null,sourceEnabled:true,archived:false,status:"open" as const,syncStatus:"current" as const};
  if(!task)task=createTask({id:crypto.randomUUID(),occurrenceId:crypto.randomUUID(),done:false,tone:"sage",source:routine.source,sourceRecordId:routine.sourceRecordId,sourceRoutineId:routine.sourceRoutineId,sourceOutputType:routine.outputType,dedupKey:taskKey,generated:true,sourceControlledFields:sourceFields,userOverriddenFields:[],...controlled});
  else {
   for (const occurrence of listTasks({}).filter(item => item.dedupKey === taskKey)) {
    if (occurrence.done || occurrence.status === "awaiting_verification" || occurrence.status === "completed" || (occurrence.archived && occurrence.seriesArchived && occurrence.sourceEnabled)) continue;
    const occurrenceFields = {...controlled, status: occurrence.archived ? "open" as const : occurrence.status};
    const patch = Object.fromEntries(Object.entries(occurrenceFields).filter(([name]) => !occurrence.userOverriddenFields.includes(name) && !(name === "dueDate" && occurrence.occurrenceNumber > 1)));
    const update = {...patch, sourceOutputType:routine.outputType, sourceEnabled:true, seriesArchived:false, syncStatus:occurrence.userOverriddenFields.length?"overridden" as const:"current" as const}; const updated = hasPatchChanges(occurrence, update) ? updateTask(occurrence.id, update) : occurrence;
    if (updated) { ensureTaskSchedule(updated); if (updated.id === task.id) task = updated; }
   }
  }
  const linked=ensureTaskSchedule(task);if(!linked.ok)return{ok:false,code:"sync-conflict",message:linked.message};
 }else if(task){
  for (const occurrence of listTasks({}).filter(item => item.dedupKey === taskKey && !item.done && item.status !== "awaiting_verification" && item.status !== "completed" && isFuture(item.dueDate))) {
   const update={archived:true,status:"archived" as const,sourceEnabled:false,syncStatus:"disabled" as const,seriesArchived:true}; const updated=hasPatchChanges(occurrence,update)?updateTask(occurrence.id,update):occurrence;
   if(updated){ensureTaskSchedule(updated);if(updated.id===task.id)task=updated;}
  }
 }
 if(enabled&&desired(routine,"informational")){
  const controlled={title:routine.title.trim(),description:routine.description??"",categoryId:routine.category??"care",startDate:routine.dueDate,startTime:routine.time??"",endDate:routine.dueDate,endTime:"",allDay:!routine.time,participantIds:routine.defaultAssigneeIds??[],visibility:routine.visibility??"household",recurrence:routine.recurrence??"none",reminderMinutes:routine.reminderMinutes??null};
  if(!event)event=createEvent({...controlled,source:routine.source,sourceRecordId:routine.sourceRecordId,sourceRoutineId:routine.sourceRoutineId,sourceStageId:routine.sourceStageId??null,outputType:routine.outputType,dedupKey:eventKey,generatedState:"generated",sourceControlledFields:Object.keys(controlled),userOverriddenFields:[],syncStatus:"current",adapterVersion:routine.adapterVersion??"1",generated:true,linkedTaskIds:task?[task.id]:[],location:""});
  else{const patch=Object.fromEntries(Object.entries(controlled).filter(([name])=>!event!.userOverriddenFields.includes(name)));const update={...patch,outputType:routine.outputType,archived:false,generatedState:"generated" as const,syncStatus:event.userOverriddenFields.length?"overridden" as const:"current" as const,linkedTaskIds:task?[task.id]:[]};if(hasPatchChanges(event,update))event=updateGeneratedEvent(event.id,update)??event}
 }else if(event&&!event.archived&&isFuture(event.startDate))event=archiveEvent(event.id)??event;
 const seriesTasks=listTasks({}).filter(item=>item.dedupKey===taskKey&&!item.archived);
 const duplicateTasks=seriesTasks.filter(item=>item.id!==task?.id&&(item.seriesId!==task?.seriesId||seriesTasks.some(other=>other.id!==item.id&&other.occurrenceNumber===item.occurrenceNumber))),duplicateEvents=allEvents().filter(item=>item.dedupKey===eventKey&&item.id!==event?.id&&!item.archived);
 if(duplicateTasks.length||duplicateEvents.length)return{ok:false,code:"duplicate-source-output",message:"More than one active output exists for this source routine."};
 return{ok:true,taskId:task?.id??null,eventId:event?.id??null,dedupKeys:[taskKey,eventKey]};
}
export const disableSourceRoutine=(routine:SourceRoutine)=>synchronizeSourceRoutine({...routine,enabled:false});
export const deleteSourceRoutine=(routine:SourceRoutine)=>synchronizeSourceRoutine({...routine,enabled:false,deleted:true});
