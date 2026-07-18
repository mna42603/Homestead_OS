import { allEvents, archiveEvent, createEvent, getEventByDedupKey, updateGeneratedEvent } from "./eventRepository";
import { ensureTaskSchedule } from "./taskScheduleSync";
import { createTask, getTaskByDedupKey, listTasks, updateTask } from "./taskRepository";
import type { RecurrenceRule, ScheduleSource } from "./scheduling";
export type SourceOutputType="informational"|"actionable"|"both";
export type SourceRoutine={source:Exclude<ScheduleSource,"manual">;sourceRecordId:string;sourceRoutineId:string;sourceStageId?:string|null;outputType:SourceOutputType;enabled:boolean;deleted?:boolean;title:string;description?:string;dueDate:string;time?:string;recurrence?:RecurrenceRule;intervalDays?:number|null;recurrenceEndDate?:string|null;recurrenceCount?:number|null;reminderMinutes?:number|null;category?:string;defaultAssigneeIds?:string[];visibility?:"private"|"assigned"|"household"|"workforce";verificationRequired?:boolean;adapterVersion?:string};
export type SourceSyncResult={ok:true;taskId:string|null;eventId:string|null;dedupKeys:string[]}|{ok:false;code:"malformed-source"|"duplicate-source-output"|"sync-conflict";message:string};
const sourceFields=["title","description","dueDate","dueTime","categoryId","recurrence","reminderMinutes","assigneeIds"];
export const sourceDedupKey=(routine:SourceRoutine,output:"actionable"|"informational")=>[routine.source,routine.sourceRecordId,routine.sourceRoutineId,routine.sourceStageId??"-",output].join(":");
const desired=(routine:SourceRoutine,output:"actionable"|"informational")=>routine.outputType===output||routine.outputType==="both";
const isFuture=(date:string)=>!date||date>=new Date().toISOString().slice(0,10);
export function synchronizeSourceRoutine(routine:SourceRoutine):SourceSyncResult{
 if(!routine.sourceRecordId||!routine.sourceRoutineId||!routine.title.trim()||!routine.dueDate)return{ok:false,code:"malformed-source",message:"The source routine is missing a stable ID, title, or due date."};
 const taskKey=sourceDedupKey(routine,"actionable"),eventKey=sourceDedupKey(routine,"informational"),enabled=routine.enabled&&!routine.deleted;
 let task=getTaskByDedupKey(taskKey),event=getEventByDedupKey(eventKey);
 if(enabled&&desired(routine,"actionable")){
  const controlled={title:routine.title.trim(),description:routine.description??"",detail:routine.description??"",dueDate:routine.dueDate,dueTime:routine.time??"",time:routine.time??"",categoryId:routine.category??"care",recurrence:routine.recurrence??"none",recurrenceIntervalDays:routine.intervalDays??null,recurrenceEndDate:routine.recurrenceEndDate??null,recurrenceCount:routine.recurrenceCount??null,reminderMinutes:routine.reminderMinutes??null,assigneeIds:routine.defaultAssigneeIds??[],visibility:routine.visibility??"household",verificationRequired:routine.verificationRequired??false,sourceEnabled:true,archived:false,status:"open" as const,syncStatus:"current" as const};
  if(!task)task=createTask({id:crypto.randomUUID(),occurrenceId:crypto.randomUUID(),done:false,tone:"sage",priority:"normal",source:routine.source,sourceRecordId:routine.sourceRecordId,sourceRoutineId:routine.sourceRoutineId,sourceOutputType:routine.outputType,dedupKey:taskKey,generated:true,sourceControlledFields:sourceFields,userOverriddenFields:[],...controlled});
  else{const patch=Object.fromEntries(Object.entries(controlled).filter(([name])=>!task!.userOverriddenFields.includes(name)));task=updateTask(task.id,{...patch,sourceOutputType:routine.outputType,sourceEnabled:true,syncStatus:task.userOverriddenFields.length?"overridden":"current"})??task}
  const linked=ensureTaskSchedule(task);if(!linked.ok)return{ok:false,code:"sync-conflict",message:linked.message};
 }else if(task&&!task.done&&isFuture(task.dueDate)){task=updateTask(task.id,{archived:true,status:"archived",sourceEnabled:false,syncStatus:"disabled",seriesArchived:true})??task;ensureTaskSchedule(task)}
 if(enabled&&desired(routine,"informational")){
  const controlled={title:routine.title.trim(),description:routine.description??"",categoryId:routine.category??"care",startDate:routine.dueDate,startTime:routine.time??"",endDate:routine.dueDate,endTime:"",allDay:!routine.time,participantIds:routine.defaultAssigneeIds??[],visibility:routine.visibility??"household",recurrence:routine.recurrence??"none",reminderMinutes:routine.reminderMinutes??null};
  if(!event)event=createEvent({...controlled,source:routine.source,sourceRecordId:routine.sourceRecordId,sourceRoutineId:routine.sourceRoutineId,sourceStageId:routine.sourceStageId??null,outputType:routine.outputType,dedupKey:eventKey,generatedState:"generated",sourceControlledFields:Object.keys(controlled),userOverriddenFields:[],syncStatus:"current",adapterVersion:routine.adapterVersion??"1",generated:true,linkedTaskIds:task?[task.id]:[],location:""});
  else{const patch=Object.fromEntries(Object.entries(controlled).filter(([name])=>!event!.userOverriddenFields.includes(name)));event=updateGeneratedEvent(event.id,{...patch,outputType:routine.outputType,archived:false,generatedState:"generated",syncStatus:event.userOverriddenFields.length?"overridden":"current",linkedTaskIds:task?[task.id]:[]})??event}
 }else if(event&&!event.archived&&isFuture(event.startDate))event=archiveEvent(event.id)??event;
 const duplicateTasks=listTasks({}).filter(item=>item.dedupKey===taskKey&&item.id!==task?.id&&!item.archived),duplicateEvents=allEvents().filter(item=>item.dedupKey===eventKey&&item.id!==event?.id&&!item.archived);
 if(duplicateTasks.length||duplicateEvents.length)return{ok:false,code:"duplicate-source-output",message:"More than one active output exists for this source routine."};
 return{ok:true,taskId:task?.id??null,eventId:event?.id??null,dedupKeys:[taskKey,eventKey]};
}
export const disableSourceRoutine=(routine:SourceRoutine)=>synchronizeSourceRoutine({...routine,enabled:false});
export const deleteSourceRoutine=(routine:SourceRoutine)=>synchronizeSourceRoutine({...routine,enabled:false,deleted:true});
