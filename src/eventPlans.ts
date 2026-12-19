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
export type EventPlanRecurrence = "none" | "monthly" | "quarterly" | "semiannual" | "annual" | "custom";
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
  templateId: string | null;
  templateVersion: number | null;
  occurrenceKey: string | null;
  createdAt: string;
  updatedAt: string;
  history: EventPlanChange[];
};
export type EventPlanTemplate = { schemaVersion: 1; id: string; farmContextId: string; title: string; attendeeSummary: string; internalNotes: string; startTime: string; allDay: boolean; location: string; visibility: EventPlanVisibility; participantIds: string[]; stages: EventPlanStage[]; recurrence: EventPlanRecurrence; intervalMonths: number; version: number; retiredAt: string | null; createdAt: string; updatedAt: string; history: EventPlanChange[] };
type EventPlanDocument = { schemaVersion: 1; farmContextId: string; plans: EventPlan[]; templates: EventPlanTemplate[] };
export type EventPlanInput = Omit<EventPlan, "schemaVersion" | "id" | "eventId" | "farmContextId" | "status" | "templateId" | "templateVersion" | "occurrenceKey" | "createdAt" | "updatedAt" | "history"> & { id?: string };

const eventVisibility = (visibility: EventPlanVisibility): CalendarEvent["visibility"] => visibility === "attendee" ? "household" : visibility;
const visibilityRank: Record<EventPlanVisibility, number> = { private: 0, assigned: 1, workforce: 2, household: 3, attendee: 4 };
const validDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).valueOf());
const clone = <T,>(value: T): T => structuredClone(value);

function migrateStage(value: Partial<EventPlanStage> & { id: string; title: string }): EventPlanStage {
  return { id: value.id, title: value.title, instructions: value.instructions ?? "", kind: value.kind ?? "before", offsetMinutes: Number.isFinite(value.offsetMinutes) ? Number(value.offsetMinutes) : 0, time: value.time ?? "", assigneeIds: [...new Set(value.assigneeIds ?? [])], categoryId: value.categoryId ?? "general", priority: value.priority ?? "normal", visibility: value.visibility ?? "household", estimatedMinutes: value.estimatedMinutes ?? null, checklist: [...new Set(value.checklist ?? [])], enabled: value.enabled ?? true };
}
function migratePlan(value: Partial<EventPlan> & { id: string; title: string; eventId: string }): EventPlan {
  const now = stamp();
  return { schemaVersion: 1, id: value.id, farmContextId: value.farmContextId ?? activeFarmContextId(), eventId: value.eventId, title: value.title, attendeeSummary: value.attendeeSummary ?? "", internalNotes: value.internalNotes ?? "", startDate: value.startDate ?? "", startTime: value.startTime ?? "", allDay: value.allDay ?? !value.startTime, location: value.location ?? "", visibility: value.visibility ?? "household", participantIds: [...new Set(value.participantIds ?? [])], stages: (value.stages ?? []).map(migrateStage), status: value.status ?? "active", templateId: value.templateId ?? null, templateVersion: value.templateVersion ?? null, occurrenceKey: value.occurrenceKey ?? null, createdAt: value.createdAt ?? now, updatedAt: value.updatedAt ?? value.createdAt ?? now, history: value.history ?? [] };
}
function migrateTemplate(value: Partial<EventPlanTemplate> & { id: string; title: string }): EventPlanTemplate { const now = stamp(); return { schemaVersion: 1, id: value.id, farmContextId: value.farmContextId ?? activeFarmContextId(), title: value.title, attendeeSummary: value.attendeeSummary ?? "", internalNotes: value.internalNotes ?? "", startTime: value.startTime ?? "", allDay: value.allDay ?? !value.startTime, location: value.location ?? "", visibility: value.visibility ?? "household", participantIds: [...new Set(value.participantIds ?? [])], stages: (value.stages ?? []).map(migrateStage), recurrence: value.recurrence ?? "none", intervalMonths: value.intervalMonths ?? 1, version: value.version ?? 1, retiredAt: value.retiredAt ?? null, createdAt: value.createdAt ?? now, updatedAt: value.updatedAt ?? value.createdAt ?? now, history: value.history ?? [] }; }
function readDocument(): EventPlanDocument {
  const contextId = activeFarmContextId();
  const authoritative = productionDataPlatform.readDocument<EventPlanDocument>("calendar", key);
  if (authoritative?.farmContextId === contextId) return { schemaVersion: 1, farmContextId: contextId, plans: authoritative.plans.map(migratePlan), templates: (authoritative.templates ?? []).map(migrateTemplate) };
  try { const value = JSON.parse(localStorage.getItem(key) ?? "null") as EventPlanDocument | null; if (value?.farmContextId === contextId && Array.isArray(value.plans)) return { schemaVersion: 1, farmContextId: contextId, plans: value.plans.map(migratePlan), templates: (value.templates ?? []).map(migrateTemplate) }; }
  catch { /* A corrupted plan store is treated as unavailable rather than replaced. */ }
  return { schemaVersion: 1, farmContextId: contextId, plans: [], templates: [] };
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
export type EventPlanTemplatePatch = Partial<Pick<EventPlanTemplate, "title" | "attendeeSummary" | "internalNotes" | "startTime" | "allDay" | "location" | "visibility" | "participantIds" | "stages" | "recurrence" | "intervalMonths">>;
export type EventPlanTemplateReview = { planId: string; templateId: string; templateVersion: number; lessons: string; proposedChanges: EventPlanTemplatePatch; preview: ReturnType<typeof previewEventPlanTemplateChange> | null };

function recurrenceMonths(recurrence: EventPlanRecurrence, intervalMonths: number) {
  if (recurrence === "none") return 0;
  if (recurrence === "monthly") return 1;
  if (recurrence === "quarterly") return 3;
  if (recurrence === "semiannual") return 6;
  if (recurrence === "annual") return 12;
  if (!Number.isInteger(intervalMonths) || intervalMonths < 1) throw new Error("Custom event recurrence needs a whole-month interval of at least one.");
  return intervalMonths;
}
function addMonths(date: string, months: number) {
  if (!validDate(date)) throw new Error("Event Plan date is required.");
  const [year, month, day] = date.split("-").map(Number);
  const total = year * 12 + month - 1 + months;
  const nextYear = Math.floor(total / 12);
  const nextMonth = total % 12 + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear.toString().padStart(4, "0")}-${nextMonth.toString().padStart(2, "0")}-${Math.min(day, lastDay).toString().padStart(2, "0")}`;
}
export function nextEventPlanOccurrenceDate(startDate: string, recurrence: EventPlanRecurrence, intervalMonths = 1) {
  const months = recurrenceMonths(recurrence, intervalMonths);
  if (!months) throw new Error("A non-recurring Event Plan has no next occurrence.");
  return addMonths(startDate, months);
}
function templateFromPlan(plan: EventPlan, input: { id?: string; recurrence: EventPlanRecurrence; intervalMonths?: number }): EventPlanTemplate {
  const intervalMonths = input.intervalMonths ?? 1;
  recurrenceMonths(input.recurrence, intervalMonths);
  const now = stamp();
  return migrateTemplate({ id: input.id ?? crypto.randomUUID(), farmContextId: plan.farmContextId, title: plan.title, attendeeSummary: plan.attendeeSummary, internalNotes: plan.internalNotes, startTime: plan.startTime, allDay: plan.allDay, location: plan.location, visibility: plan.visibility, participantIds: plan.participantIds, stages: plan.stages, recurrence: input.recurrence, intervalMonths, version: 1, retiredAt: null, createdAt: now, updatedAt: now, history: [{ id: crypto.randomUUID(), at: now, action: "created", detail: "Saved a reusable Event Plan template from this occurrence." }] });
}
export function listEventPlanTemplates() { return readDocument().templates.map(clone); }
export function getEventPlanTemplate(id: string) { return listEventPlanTemplates().find(template => template.id === id) ?? null; }
export function createEventPlanTemplate(planId: string, input: { id?: string; recurrence: EventPlanRecurrence; intervalMonths?: number }) {
  const document = readDocument();
  const plan = document.plans.find(item => item.id === planId);
  if (!plan) throw new Error("Event Plan was not found.");
  const id = input.id ?? crypto.randomUUID();
  const existing = document.templates.find(template => template.id === id);
  if (existing) return clone(existing);
  const template = templateFromPlan(plan, { ...input, id });
  const linkedPlan = { ...plan, templateId: template.id, templateVersion: template.version, history: [...plan.history, { id: crypto.randomUUID(), at: stamp(), action: "saved-as-template", detail: `Saved as reusable template version ${template.version}.` }] };
  writeDocument({ ...document, plans: document.plans.map(item => item.id === plan.id ? linkedPlan : item), templates: [...document.templates, template] });
  return clone(template);
}
export function createEventPlanFromTemplate(templateId: string, startDate: string) {
  if (!validDate(startDate)) throw new Error("Event Plan date is required.");
  const document = readDocument();
  const template = document.templates.find(item => item.id === templateId);
  if (!template) throw new Error("Event Plan template was not found.");
  if (template.retiredAt) throw new Error("Retired Event Plan templates cannot create new occurrences.");
  const occurrenceKey = `${template.id}:${startDate}`;
  const existing = document.plans.find(plan => plan.occurrenceKey === occurrenceKey);
  if (existing) return clone(existing);
  const planId = `event-plan:${template.id}:${startDate}`;
  const created = createEventPlan({ id: planId, title: template.title, attendeeSummary: template.attendeeSummary, internalNotes: template.internalNotes, startDate, startTime: template.startTime, allDay: template.allDay, location: template.location, visibility: template.visibility, participantIds: template.participantIds, stages: template.stages });
  const latest = readDocument();
  const plan = latest.plans.find(item => item.id === created.id);
  if (!plan) throw new Error("The generated Event Plan could not be read back.");
  const occurrence = { ...plan, templateId: template.id, templateVersion: template.version, occurrenceKey, history: [...plan.history, { id: crypto.randomUUID(), at: stamp(), action: "generated-from-template", detail: `Generated from template version ${template.version} for ${startDate}.` }] };
  writeDocument({ ...latest, plans: latest.plans.map(item => item.id === occurrence.id ? occurrence : item) });
  return clone(occurrence);
}
export function useEventPlanAgain(planId: string, startDate: string) {
  const plan = getEventPlan(planId);
  if (!plan) throw new Error("Event Plan was not found.");
  const template = plan.templateId ? getEventPlanTemplate(plan.templateId) : createEventPlanTemplate(plan.id, { id: `event-plan-template:${plan.id}`, recurrence: "none" });
  if (!template) throw new Error("Event Plan template was not found.");
  return createEventPlanFromTemplate(template.id, startDate);
}
export function previewEventPlanTemplateChange(templateId: string, patch: EventPlanTemplatePatch) {
  const document = readDocument();
  const current = document.templates.find(template => template.id === templateId);
  if (!current) throw new Error("Event Plan template was not found.");
  if (current.retiredAt) throw new Error("Retired Event Plan templates cannot be changed.");
  const candidate = migrateTemplate({ ...current, ...patch, stages: patch.stages?.map(migrateStage) ?? current.stages, participantIds: patch.participantIds ?? current.participantIds, updatedAt: stamp() });
  recurrenceMonths(candidate.recurrence, candidate.intervalMonths);
  const nowDate = stamp().slice(0, 10);
  const openOccurrences = document.plans.filter(plan => plan.templateId === templateId && plan.status === "active" && plan.startDate >= nowDate).map(plan => ({ id: plan.id, startDate: plan.startDate, title: plan.title, templateVersion: plan.templateVersion }));
  return { templateId, before: clone(current), after: clone(candidate), openOccurrences };
}
export function applyEventPlanTemplateChange(templateId: string, patch: EventPlanTemplatePatch, occurrenceIds: string[]) {
  const preview = previewEventPlanTemplateChange(templateId, patch);
  const occurrenceIdSet = new Set(occurrenceIds);
  const allowed = new Set(preview.openOccurrences.map(occurrence => occurrence.id));
  for (const id of occurrenceIdSet) if (!allowed.has(id)) throw new Error("Only explicitly selected future Event Plan occurrences can be changed.");
  for (const occurrence of preview.openOccurrences.filter(item => occurrenceIdSet.has(item.id))) updateEventPlan(occurrence.id, { title: preview.after.title, attendeeSummary: preview.after.attendeeSummary, internalNotes: preview.after.internalNotes, startTime: preview.after.startTime, allDay: preview.after.allDay, location: preview.after.location, visibility: preview.after.visibility, participantIds: preview.after.participantIds, stages: preview.after.stages });
  const latest = readDocument();
  const nextTemplate = { ...preview.after, version: preview.before.version + 1, updatedAt: stamp(), history: [...preview.before.history, { id: crypto.randomUUID(), at: stamp(), action: "updated", detail: `Updated template and applied it to ${occurrenceIdSet.size} selected future occurrence(s).` }] };
  const plans = latest.plans.map(plan => occurrenceIdSet.has(plan.id) ? { ...plan, templateVersion: nextTemplate.version, history: [...plan.history, { id: crypto.randomUUID(), at: stamp(), action: "template-version-updated", detail: `Applied template version ${nextTemplate.version} after explicit preview.` }] } : plan);
  writeDocument({ ...latest, templates: latest.templates.map(template => template.id === templateId ? nextTemplate : template), plans });
  return { template: clone(nextTemplate), appliedOccurrenceIds: [...occurrenceIdSet] };
}
export function retireEventPlanTemplate(templateId: string) {
  const document = readDocument();
  const current = document.templates.find(template => template.id === templateId);
  if (!current) throw new Error("Event Plan template was not found.");
  if (current.retiredAt) return clone(current);
  const retired = { ...current, retiredAt: stamp(), updatedAt: stamp(), history: [...current.history, { id: crypto.randomUUID(), at: stamp(), action: "retired", detail: "Retired reusable template; existing event history remains available." }] };
  writeDocument({ ...document, templates: document.templates.map(template => template.id === templateId ? retired : template) });
  return clone(retired);
}
export function recordEventPlanReview(planId: string, lessons: string, proposedChanges: EventPlanTemplatePatch = {}) : EventPlanTemplateReview {
  const plan = getEventPlan(planId);
  if (!plan?.templateId) throw new Error("Save this Event Plan as a reusable template before recording template lessons.");
  const template = getEventPlanTemplate(plan.templateId);
  if (!template) throw new Error("Event Plan template was not found.");
  const review = { planId, templateId: template.id, templateVersion: plan.templateVersion ?? template.version, lessons: lessons.trim(), proposedChanges, preview: Object.keys(proposedChanges).length ? previewEventPlanTemplateChange(template.id, proposedChanges) : null };
  const document = readDocument();
  const reviewed = { ...template, history: [...template.history, { id: crypto.randomUUID(), at: stamp(), action: "reviewed", detail: review.lessons || "Recorded a post-event review for a future template decision." }] };
  writeDocument({ ...document, templates: document.templates.map(item => item.id === template.id ? reviewed : item) });
  return review;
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