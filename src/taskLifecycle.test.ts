// @vitest-environment jsdom
import {beforeEach,describe,expect,it} from "vitest";
import {createTask,getTask,listTasks} from "./taskRepository";
import {approveTaskCompletion,completeTaskOccurrence,rejectTaskCompletion,reopenTaskOccurrence} from "./taskOperations";
import {getScheduleByTask,loadSchedule,nextOccurrence} from "./scheduling";
import type {Participant} from "./participants";
import {synchronizeSourceRoutine} from "./sourceSynchronization";
import {allEvents} from "./eventRepository";
import {synchronizeGardenRecord,synchronizeLivestockRecord,synchronizePropertyRecord} from "./moduleScheduleAdapters";

const owner:Participant={id:"owner",accountId:"owner",displayName:"Owner",color:"#345",type:"owner",active:true,updatedAt:"",inactiveLabel:"Owner"};
const worker:Participant={id:"worker",accountId:"worker",displayName:"Worker",color:"#678",type:"dependent",active:true,updatedAt:"",inactiveLabel:"Worker"};
const inactive:Participant={...worker,id:"inactive",accountId:"inactive",active:false};
const ctx=(actorId:string,surface:"tasks"|"calendar"|"overview"="tasks")=>({actorId,participants:[owner,worker,inactive],surface});
beforeEach(()=>{localStorage.clear();sessionStorage.clear()});
function task(id:string,extra:Record<string,unknown>={}){return createTask({id,occurrenceId:id+"-occ",title:"Routine work",done:false,dueDate:"2026-01-31",assigneeIds:["worker"],visibility:"assigned",source:"manual",...extra})}

describe("authoritative task operations",()=>{
 it("attributes completion, synchronizes the schedule, and rejects duplicates",()=>{const created=task("once");const completed=completeTaskOccurrence(created.id,ctx("worker","calendar"));expect(completed.ok).toBe(true);expect(getTask(created.id)?.completionHistory[0]).toMatchObject({completedById:"worker",source:"calendar",occurrenceId:"once-occ"});expect(getScheduleByTask(created.id)?.state).toBe("completed");const duplicate=completeTaskOccurrence(created.id,ctx("worker"));expect(duplicate).toMatchObject({ok:false,code:"duplicate-completion"});expect(getTask(created.id)?.completionHistory).toHaveLength(1)});
 it("requires an active authorized actor",()=>{expect(completeTaskOccurrence(task("inactive-task").id,ctx("inactive"))).toMatchObject({ok:false,code:"inactive-actor"});expect(completeTaskOccurrence(task("missing-actor").id,{actorId:null,participants:[owner],surface:"tasks"})).toMatchObject({ok:false,code:"actor-unavailable"})});
 it("waits for approval before generating exactly one recurring occurrence",()=>{const created=task("verify",{recurrence:"monthly",verificationRequired:true});const submitted=completeTaskOccurrence(created.id,ctx("worker"));expect(submitted.ok&&submitted.task.status).toBe("awaiting_verification");expect(listTasks({}).filter(item=>item.seriesId===created.id)).toHaveLength(1);expect(approveTaskCompletion(created.id,ctx("worker"))).toMatchObject({ok:false,code:"self-verification"});const approved=approveTaskCompletion(created.id,ctx("owner"));expect(approved.ok&&approved.nextOccurrence?.dueDate).toBe("2026-02-28");expect(listTasks({}).filter(item=>item.seriesId===created.id)).toHaveLength(2);expect(approveTaskCompletion(created.id,ctx("owner"))).toMatchObject({ok:false,code:"duplicate-verification"})});
 it("records rejection reasons and rework state",()=>{const created=task("reject",{verificationRequired:true});completeTaskOccurrence(created.id,ctx("worker"));const result=rejectTaskCompletion(created.id,{...ctx("owner"),reason:"Check the north gate"});expect(result.ok&&result.task.status).toBe("needs_rework");expect(getTask(created.id)?.verificationHistory[0]).toMatchObject({decision:"rejected",reason:"Check the north gate"})});
 it("reopens one occurrence, preserves history, and archives an untouched generated next occurrence",()=>{const created=task("repeat",{recurrence:"daily"});const completed=completeTaskOccurrence(created.id,ctx("worker"));expect(completed.ok&&completed.nextOccurrence).toBeTruthy();const reopened=reopenTaskOccurrence(created.id,ctx("owner"));expect(reopened.ok&&reopened.task.status).toBe("open");expect(reopened.ok&&reopened.task.completionHistory).toHaveLength(1);expect(completed.ok&&getTask(completed.nextOccurrence!.id)?.archived).toBe(true);expect(reopenTaskOccurrence(created.id,ctx("owner"))).toMatchObject({ok:false,code:"invalid-reopen"})});
});

describe("recurrence authority",()=>{
 it("preserves monthly anchors across short months",()=>{expect(nextOccurrence("2024-01-31","monthly",31)).toBe("2024-02-29");expect(nextOccurrence("2024-02-29","monthly",31)).toBe("2024-03-31");expect(nextOccurrence("2026-01-30","monthly",30)).toBe("2026-02-28");expect(nextOccurrence("2026-01-29","monthly",29)).toBe("2026-02-28")});
 it("supports daily, weekly, and interval rules",()=>{expect(nextOccurrence("2026-07-18","daily")).toBe("2026-07-19");expect(nextOccurrence("2026-07-18","weekly")).toBe("2026-07-25");expect(nextOccurrence("2026-07-18","interval",18,10)).toBe("2026-07-28")});
});

describe("source synchronization",()=>{
 const routine={source:"livestock" as const,sourceRecordId:"animal-1",sourceRoutineId:"vaccination",outputType:"actionable" as const,enabled:true,title:"Vaccination due",dueDate:"2099-08-01",recurrence:"yearly" as never};
 it("creates one actionable output, updates it, and disables future work idempotently",()=>{const first=synchronizeSourceRoutine({...routine,recurrence:"none"});const second=synchronizeSourceRoutine({...routine,title:"Annual vaccination",recurrence:"none"});expect(first.ok&&second.ok&&first.taskId).toBe(second.ok&&second.taskId);expect(listTasks({})).toHaveLength(1);expect(getTask(first.ok?first.taskId!:"")?.title).toBe("Annual vaccination");synchronizeSourceRoutine({...routine,enabled:false,recurrence:"none"});expect(listTasks({})[0].archived).toBe(true)});
 it("creates informational output without an actionable duplicate",()=>{const result=synchronizeSourceRoutine({...routine,sourceRoutineId:"birth",outputType:"informational",title:"Expected birth window",recurrence:"none"});expect(result.ok&&result.eventId).toBeTruthy();expect(allEvents()).toHaveLength(1);expect(listTasks({})).toHaveLength(0)});
 it("supports livestock, Garden, and Property adapter contracts",()=>{synchronizeLivestockRecord({id:"animal",status:"Healthy",careRoutines:[{id:"hoof",title:"Hoof trim",dueDate:"2026-08-02",outputType:"actionable"}]});synchronizeGardenRecord({id:"area",status:"active",userOverrides:{routines:[{id:"check",title:"Garden check",dueDate:"2026-08-03",outputType:"informational"}]}} as never);synchronizePropertyRecord({id:"asset",lifecycleStatus:"active",archivedAt:null,attributes:{maintenanceRoutines:[{id:"service",title:"Service tractor",dueDate:"2026-08-04",outputType:"actionable"}]}} as never);expect(listTasks({})).toHaveLength(2);expect(allEvents()).toHaveLength(1);expect(loadSchedule().filter(item=>item.taskId)).toHaveLength(2)});
});

it("restores the same generated next occurrence after completing reopened work",()=>{
 const created=task("restore-next",{recurrence:"daily"});
 const first=completeTaskOccurrence(created.id,ctx("worker"));
 if(!first.ok||!first.nextOccurrence)throw new Error("Expected next work");
 reopenTaskOccurrence(created.id,ctx("owner"));
 expect(getScheduleByTask(first.nextOccurrence.id)?.archived).toBe(true);
 const second=completeTaskOccurrence(created.id,ctx("worker"));
 expect(second.ok&&second.nextOccurrence?.id).toBe(first.nextOccurrence.id);
 expect(getTask(first.nextOccurrence.id)?.archived).toBe(false);
 expect(getScheduleByTask(first.nextOccurrence.id)?.archived).toBe(false);
 expect(listTasks({}).filter(item=>item.seriesId===created.id)).toHaveLength(2);
});
