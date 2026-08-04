// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { createLocalParticipant } from "./identityModel";
import { addResource } from "./homeschoolResources";
import { createResourcePlan } from "./homeschoolResourcePlans";
import { acceptHomeschoolSchedule, createHomeschoolCourse, createHomeschoolUnit, createSchoolTerm, createSchoolYear, loadHomeschoolPlanning, proposeHomeschoolSchedule, rescheduleHomeschoolOutput } from "./homeschoolPlanning";
import { listEvents } from "./eventRepository";
import { getTaskByDedupKey, listTasks } from "./taskRepository";
import { getScheduleByTask } from "./scheduling";

afterEach(()=>{localStorage.clear();sessionStorage.clear();});
describe("Homeschool school-year planning",()=>{
 it("reviews and idempotently creates Task and Calendar outputs through their existing authorities",()=>{
  const owner=createLocalParticipant({displayName:"Owner",type:"owner"},localStorage), learner=createLocalParticipant({displayName:"Learner",type:"dependent"},localStorage), actor={id:owner.id};
  const resource=addResource({actor,title:"Family science"},localStorage).resource;
  const plan=createResourcePlan({actor,resourceId:resource.id,learnerIds:[learner.id],term:"Fall"},localStorage);
  const year=createSchoolYear({actor,name:"2026–27",startDate:"2026-09-01",endDate:"2027-05-31",scheduleKind:"traditional"},localStorage);
  const term=createSchoolTerm({actor,schoolYearId:year.id,name:"Fall",startDate:"2026-09-01",endDate:"2026-12-18"},localStorage);
  const course=createHomeschoolCourse({actor,schoolYearId:year.id,termId:term.id,resourcePlanId:plan.id,title:"Family science",participantIds:[learner.id],group:"family-study",delivery:"parent-led"},localStorage);
  const unit=createHomeschoolUnit({actor,courseId:course.id,title:"Soil",startDate:"2026-09-01",targetDate:"2026-09-08",sessionCount:2,estimatedMinutes:30},localStorage);
  const review=proposeHomeschoolSchedule({actor,courseId:course.id,operationKey:"science:soil:v1"},localStorage);
  expect(review.outputs.filter(output=>output.kind==="task")).toHaveLength(2); expect(review.outputs.filter(output=>output.kind==="event")).toHaveLength(1);
  const first=acceptHomeschoolSchedule({actor,reviewId:review.id},localStorage), replay=acceptHomeschoolSchedule({actor,reviewId:review.id},localStorage);
  expect(first.tasks).toHaveLength(2); expect(first.events).toHaveLength(1); expect(replay.replayed).toBe(true); expect(listTasks({source:"homeschool"})).toHaveLength(2); expect(listEvents().filter(event=>event.source==="homeschool")).toHaveLength(1);
  expect(getScheduleByTask(first.tasks[0]!.id)?.source).toBe("homeschool"); expect(loadHomeschoolPlanning(localStorage).reviews[review.id]?.status).toBe("accepted"); expect(unit.sessionCount).toBe(2);
 });
 it("keeps a family reschedule during replay without rewriting the Task occurrence or its schedule",()=>{
  const owner=createLocalParticipant({displayName:"Owner",type:"owner"},localStorage), learner=createLocalParticipant({displayName:"Learner",type:"dependent"},localStorage), actor={id:owner.id}, resource=addResource({actor,title:"Math"},localStorage).resource, plan=createResourcePlan({actor,resourceId:resource.id,learnerIds:[learner.id],term:"Fall"},localStorage), year=createSchoolYear({actor,name:"2026",startDate:"2026-09-01",endDate:"2026-12-31",scheduleKind:"four-day"},localStorage), course=createHomeschoolCourse({actor,schoolYearId:year.id,resourcePlanId:plan.id,title:"Math",participantIds:[learner.id]},localStorage), unit=createHomeschoolUnit({actor,courseId:course.id,title:"Fractions",startDate:"2026-09-01",targetDate:"2026-09-10",sessionCount:1},localStorage), review=proposeHomeschoolSchedule({actor,courseId:course.id,operationKey:"math:fraction:v1"},localStorage);
  const accepted=acceptHomeschoolSchedule({actor,reviewId:review.id},localStorage), output=review.outputs.find(item=>item.kind==="task")!;
  rescheduleHomeschoolOutput({actor,kind:"task",dedupKey:output.dedupKey,date:"2026-09-15"},localStorage); acceptHomeschoolSchedule({actor,reviewId:review.id},localStorage);
  const task=getTaskByDedupKey(output.dedupKey)!; expect(task.dueDate).toBe("2026-09-15"); expect(task.userOverriddenFields).toContain("schedule"); expect(getScheduleByTask(task.id)?.dueDate).toBe("2026-09-15"); expect(listTasks({source:"homeschool"})).toHaveLength(1); expect(accepted.tasks[0]?.occurrenceId).toBe(output.occurrenceId); expect(unit.id).toBeTruthy();
 });
});