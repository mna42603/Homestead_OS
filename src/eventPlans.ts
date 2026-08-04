import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { archiveEvent, createEvent, getEvent, updateEvent, type CalendarEvent } from "./eventRepository";
import { sourceDedupKey, synchronizeSourceRoutine, type SourceRoutine } from "./sourceSynchronization";
import { getTaskByDedupKey, updateTask } from "./taskRepository";
import type { TaskPriority, TaskVisibility } from "./taskDomain";

const key = "hearthland.event-plans.v1";
const stamp = () => new Date().toISOString();
export type EventPlanVisibility = TaskVisibility | "attendee";
export type EventPlanStageKind = "before" | "day-of" | "after";
export type EventPlanStage = {
  id: string;
  title: string;
  instructions: string;
  kind: EventPlanStageKind;
  offsetMinutes: number;
  time: string;
  assigneeIds: string[];
  categoryId: string;
  priority: TaskPriority;
  visibility: TaskVisibility;
  estimatedMinutes: number | null;
  checklist: string[];
  enabled: boolean;
};
export type EventPlanChange = { id: string; at: string; action: string; detail: string };
export type EventPlan = {
  schemaVersion: 1;
  id: string;
  farmContextId: string;
  eventId: string;
  title: string;
  attendeeSummary: string;
  internalNotes: string;
  startDate: string;
  startTime: string;
  allDay: boolean;
  location: string;
  visibility: EventPlanVisibility;
  participantIds: string[];
  stages: EventPlanStage[];
  status: "active" | "cancelled";
  createdAt: string;
  updatedAt: string;
  history: EventPlanChange[];
};
type EventPlanDocument = { schemaVersion: 1; farmContextId: string; plans: EventPlan[] };
export type EventPlanInput = Omit<EventPlan, "schemaVersion" | "id" | "eventId" | "farmContextId" | "status" | "createdAt" | "updatedAt" | "history"> & { id?: string };

const eventVisibility = (visibility: EventPlanVisibility): CalendarEvent["visibility"] => visibility === "attendee" ? "household" : visibility;
const visibilityRank: Record<EventPlanVisibility, number> = { private: 0, assigned: 1, workforce: 2, household: 3, attendee: 4 };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).valueOf());
const clone = <T,>(value: T): T => structuredClone(value);

function migrateStage(value: Partial<EventPlanStage> & { id: string; title: string }): EventPlanStage {
  return { id: value.id, title: value.title, instructions: value.instructions ?? "", kind: value.kind ?? "before", offsetMinutes: Number.isFinite(value.offsetMinutes) ? Number(value.offsetMinutes) : 0, time: value.time ?? "", assigneeIds: [...new Set(value.assigneeIds ?? [])], categoryId: value.categoryId ?? "general", priority: value.priority ?? "normal", visibility: value.visibility ?? "household", estimatedMinutes: value.estimatedMinutes ?? null, checklist: [...new Set(value.checklist ?? [])], enabled: value.enabled ?? true };
}
function migratePlan(value: Partial<EventPlan> & { id: string; title: string; eventId: string }): EventPlan {
  const now = stamp();
  return { schemaVersion: 1, id: value.id, farmContextId: value.farmContextId ?? activeFarmContextId(), eventId: value.eventId, title: value.title, attendeeSummary: value.attendeeSummary ?? "", internalNotes: value.internalNotes ?? "", startDate: value.startDate ?? "", startTime: value.startTime ?? "", allDay: value.allDay ?? !value.startTime, location: value.location ?? "", visibility: value.visibility ?? "household", participantIds: [...new Set(value.participantIds ?? [])], stages: (value.stages ?? []).map(migrateStage), status: value.status ?? "active", createdAt: value.createdAt ?? now, updatedAt: value.updatedAt ?? value.createdAt ?? now, history: value.history ?? [] };
}
function readDocument(): EventPlanDocument {
  const contextId = activeFarmContextId();
  const authoritative = productionDataPlatform.readDocument<EventPlanDocument>("calendar", key);
  if (authoritative?.farmContextId === contextId) return { schemaVersion: 1, farmContextId: contextId, plans: authoritative.plans.map(migratePlan) };
  try { const value = JSON.parse(localStorage.getItem(key) ?? "null") as EventPlanDocument | null; if (value?.farmContextId === contextId && Array.isArray(value.plans)) return { schemaVersion: 1, farmContextId: contextId, plans: value.plans.map(migratePlan) }; }
  catch { /* A corrupted plan store is treated as unavailable rather than replaced. */ }
  return { schemaVersion: 1, farmContextId: contextId, plans: [] };
}
function writeDocument(document: EventPlanDocument) {
  assertContextAccess(document.farmContextId, activeFarmContextId());
  if (!productionDataPlatform.writeDocument("calendar", key, "event-plan-document", document)) localStorage.setItem(key, JSON.stringify(document));
  window.dispatchEvent(new Event("hearthland-event-plan-change"));
  window.dispatchEvent(new Event("hearthland-calendar-change"));
  window.dispatchEvent(new Event("hearthland-task-change"));
}
function stageDate(plan: Pick<EventPlan, "startDate">, stage: EventPlanStage) {
  const value = new Date(`${plan.startDate}T12:00:00`);
  value.setMinutes(value.getMinutes() + stage.offsetMinutes);
  return value.toISOString().slice(0, 10);
}
function assertPlan(input: Pick<EventPlan, "title" | "startDate" | "visibility" | "stages">) {
  if (!input.title.trim()) throw new Error("Event Plan title is required.");
  if (!validDate(input.startDate)) throw new Error("Event Plan date is required.");
  if (!Object.prototype.hasOwnProperty.call(visibilityRank, input.visibility)) throw new Error("Event visibility is invalid.");
  const ids = new Set<string>();
  input.stages.forEach(stage => {
    if (!stage.id || ids.has(stage.id)) throw new Error("Every preparation stage needs one stable ID.");
    if (!stage.title.trim()) throw new Error("Every enabled preparation stage needs a title.");
    if (!Number.isInteger(stage.offsetMinutes)) throw new Error("Preparation timing must be a whole number of minutes.");
    if (visibilityRank[stage.visibility] > visibilityRank[input.visibility]) throw new Error("A preparation Task cannot be more visible than its Event Plan.");
    ids.add(stage.id);
  });
}
function routineFor(plan: EventPlan, stage: EventPlanStage): SourceRoutine {
  return { source: "events", sourceRecordId: plan.id, sourceRoutineId: stage.id, sourceStageId: "event", outputType: "actionable", enabled: plan.status === "active" && stage.enabled, title: stage.title, description: stage.instructions, dueDate: stageDate(plan, stage), time: stage.time, category: stage.categoryId, defaultAssigneeIds: stage.assigneeIds, visibility: stage.visibility, priority: stage.priority, estimatedMinutes: stage.estimatedMinutes, checklist: stage.checklist, adapterVersion: "event-plan-v1" };
}
function taskForStage(plan: EventPlan, stage: EventPlanStage) {
  return getTaskByDedupKey(sourceDedupKey(routineFor(plan, stage), "actionable"));
}
function synchronize(plan: EventPlan) {
  const taskIds: string[] = [];
  for (const stage of plan.stages) {
    const existing = taskForStage(plan, stage);
    if (existing?.done) { taskIds.push(existing.id); continue; }
    const result = synchronizeSourceRoutine(routineFor(plan, stage));
    if (!result.ok) throw new Error(result.message);
    if (result.taskId) taskIds.push(result.taskId);
  }
  return [...new Set(taskIds)];
}
function eventInput(plan: EventPlan, taskIds: string[]) {
  return { title: plan.title, description: plan.attendeeSummary, categoryId: "general", startDate: plan.startDate, startTime: plan.startTime, endDate: plan.startDate, endTime: plan.startTime, allDay: plan.allDay, participantIds: plan.participantIds, visibility: eventVisibility(plan.visibility), recurrence: "none" as const, reminderMinutes: null, source: "events" as const, sourceRecordId: plan.id, sourceRoutineId: "event", sourceStageId: "event", outputType: "informational" as const, dedupKey: `events:${plan.id}:event:event`, generatedState: "generated" as const, sourceControlledFields: ["title", "description", "startDate", "startTime", "participantIds", "visibility", "location"], userOverriddenFields: [], syncStatus: "current" as const, adapterVersion: "event-plan-v1", generated: true, linkedTaskIds: taskIds, location: plan.location };
}

export function listEventPlans() { return readDocument().plans.map(clone); }
export function getEventPlan(id: string) { return listEventPlans().find(plan => plan.id === id) ?? null; }
export function createEventPlan(input: EventPlanInput) {
  const document = readDocument();
  const id = input.id ?? crypto.randomUUID();
  if (document.plans.some(plan => plan.id === id)) return getEventPlan(id)!;
  const candidate = migratePlan({ ...input, id, eventId: "pending", farmContextId: document.farmContextId, status: "active", createdAt: stamp(), updatedAt: stamp(), history: [] });
  assertPlan(candidate);
  const tasks = synchronize(candidate);
  const event = createEvent(eventInput(candidate, tasks));
  const plan = { ...candidate, eventId: event.id, history: [{ id: crypto.randomUUID(), at: stamp(), action: "created", detail: "Created Event Plan and synchronized preparation work." }] };
  writeDocument({ ...document, plans: [...document.plans, plan] });
  return clone(plan);
}
export function previewEventPlanMove(id: string, startDate: string) {
  const plan = getEventPlan(id);
  if (!plan) throw new Error("Event Plan was not found.");
  if (!validDate(startDate)) throw new Error("Event Plan date is required.");
  return plan.stages.map(stage => ({ stageId: stage.id, title: stage.title, taskId: taskForStage(plan, stage)?.id ?? null, dueDate: stageDate({ startDate }, stage), completed: Boolean(taskForStage(plan, stage)?.done) })).filter(item => !item.completed);
}
export function updateEventPlan(id: string, patch: Partial<Pick<EventPlan, "title" | "attendeeSummary" | "internalNotes" | "startDate" | "startTime" | "allDay" | "location" | "visibility" | "participantIds" | "stages">>) {
  const document = readDocument();
  const current = document.plans.find(plan => plan.id === id);
  if (!current) throw new Error("Event Plan was not found.");
  if (current.status !== "active") throw new Error("Cancelled Event Plans cannot be changed.");
  const next = migratePlan({ ...current, ...patch, stages: patch.stages?.map(migrateStage) ?? current.stages, updatedAt: stamp() });
  assertPlan(next);
  const taskIds = synchronize(next);
  const event = getEvent(current.eventId);
  if (!event) throw new Error("The Event Plan calendar event is missing.");
  updateEvent(event.id, { ...eventInput(next, taskIds), id: event.id, createdAt: event.createdAt, updatedAt: stamp() });
  const changed = { ...next, eventId: event.id, history: [...current.history, { id: crypto.randomUUID(), at: stamp(), action: "updated", detail: "Updated Event Plan; incomplete linked Tasks were synchronized and completed Tasks were preserved." }] };
  writeDocument({ ...document, plans: document.plans.map(plan => plan.id === id ? changed : plan) });
  return clone(changed);
}
export function previewEventPlanCancellation(id: string) {
  const plan = getEventPlan(id);
  if (!plan) throw new Error("Event Plan was not found.");
  return plan.stages.map(stage => taskForStage(plan, stage)).filter((task): task is NonNullable<typeof task> => Boolean(task && !task.done && !task.archived)).map(task => ({ id: task.id, title: task.title, dueDate: task.dueDate }));
}
export function cancelEventPlan(id: string) {
  const document = readDocument();
  const current = document.plans.find(plan => plan.id === id);
  if (!current) throw new Error("Event Plan was not found.");
  if (current.status === "cancelled") return clone(current);
  for (const stage of current.stages) {
    const task = taskForStage(current, stage);
    if (task && !task.done && !task.archived) updateTask(task.id, { archived: true, status: "archived", sourceEnabled: false, seriesArchived: true, syncStatus: "disabled" });
  }
  const event = getEvent(current.eventId);
  if (event && !event.archived) archiveEvent(event.id);
  const cancelled = { ...current, status: "cancelled" as const, updatedAt: stamp(), history: [...current.history, { id: crypto.randomUUID(), at: stamp(), action: "cancelled", detail: "Cancelled Event Plan after reviewing linked incomplete Tasks." }] };
  writeDocument({ ...document, plans: document.plans.map(plan => plan.id === id ? cancelled : plan) });
  return clone(cancelled);
}