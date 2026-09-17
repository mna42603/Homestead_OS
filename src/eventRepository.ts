import type { RecurrenceRule, ScheduleSource } from "./scheduling";
import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { assertCapabilityAvailable } from "./navigationEligibility";
import { loadSessionAccount } from "./userAccounts";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { currentTimeZone } from "./canonicalValues";

export type CalendarEvent = {
  farmContextId: string;
  id: string;
  title: string;
  description: string;
  categoryId: string;
  startDate: string;
  startTime: string;
  timeZone: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  participantIds: string[];
  visibility: "private" | "assigned" | "household" | "workforce";
  recurrence: RecurrenceRule;
  recurrenceIntervalDays?: number | null;
  reminderMinutes: number | null;
  source: ScheduleSource;
  sourceRecordId: string | null;
  sourceRoutineId: string | null;
  sourceStageId: string | null;
  outputType: "informational" | "actionable" | "both";
  dedupKey: string | null;
  generatedState: "generated" | "overridden" | "disabled";
  sourceControlledFields: string[];
  userOverriddenFields: string[];
  syncStatus: "current" | "overridden" | "disabled" | "conflict";
  adapterVersion: string;
  generated: boolean;
  linkedTaskIds: string[];
  location: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
};
const key = "hearthland.calendar.events.v1";
const stamp = () => new Date().toISOString();
function migrate(value: Partial<CalendarEvent> & { id: string; title: string }): CalendarEvent {
  return {
    farmContextId: value.farmContextId ?? activeFarmContextId(),
    id: value.id,
    title: value.title,
    description: value.description ?? "",
    categoryId: value.categoryId ?? "general",
    startDate: value.startDate ?? "",
    startTime: value.startTime ?? "",
    timeZone: value.timeZone ?? currentTimeZone(),
    endDate: value.endDate ?? "",
    endTime: value.endTime ?? "",
    allDay: value.allDay ?? !value.startTime,
    participantIds: value.participantIds ?? [],
    visibility: value.visibility ?? "household",
    recurrence: value.recurrence ?? "none",
    recurrenceIntervalDays: value.recurrenceIntervalDays ?? null,
    reminderMinutes: value.reminderMinutes ?? null,
    source: value.source ?? "manual",
    sourceRecordId: value.sourceRecordId ?? null,
    sourceRoutineId: value.sourceRoutineId ?? null,
    sourceStageId: value.sourceStageId ?? null,
    outputType: value.outputType ?? "informational",
    dedupKey: value.dedupKey ?? null,
    generatedState: value.generatedState ?? (value.archived ? "disabled" : value.generated ? "generated" : "overridden"),
    sourceControlledFields: value.sourceControlledFields ?? [],
    userOverriddenFields: value.userOverriddenFields ?? [],
    syncStatus: value.syncStatus ?? "current",
    adapterVersion: value.adapterVersion ?? "legacy",
    generated: value.generated ?? false,
    linkedTaskIds: value.linkedTaskIds ?? [],
    location: value.location ?? "",
    archived: value.archived ?? false,
    createdAt: value.createdAt ?? stamp(),
    updatedAt: value.updatedAt ?? value.createdAt ?? stamp(),
  };
}
function readAll() {
  const authoritative = productionDataPlatform.readSourceCollection<CalendarEvent>("calendar", key);
  if (authoritative) return authoritative.map(migrate);
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]") as Array<Partial<CalendarEvent> & { id: string; title: string }>;
    return Array.isArray(value) ? value.map(migrate) : [];
  } catch {
    return [];
  }
}
function read() { const contextId = activeFarmContextId(); return readAll().filter(event => event.farmContextId === contextId); }
function write(items: CalendarEvent[]) {
  const contextId = activeFarmContextId();
  items.forEach(item => assertContextAccess(item.farmContextId, contextId));
  if (productionDataPlatform.writeCollection("calendar", "calendar-event", items)) {
    window.dispatchEvent(new Event("hearthland-calendar-change"));
    return;
  }
  const foreign = readAll().filter(item => item.farmContextId !== contextId);
  localStorage.setItem(key, JSON.stringify([...foreign, ...items]));
  window.dispatchEvent(new Event("hearthland-calendar-change"));
}
export function replaceEvents(items: CalendarEvent[]) { write(items.map(migrate)); return items; }
export function listEvents(archived = false) { return read().filter(event => event.archived === archived); }
export function allEvents() { return read(); }
export function getEvent(id: string) { return read().find(event => event.id === id) ?? null; }
export function getEventByDedupKey(dedupKey: string) { return read().find(event => event.dedupKey === dedupKey) ?? null; }

type Extended = "farmContextId" | "timeZone" | "sourceStageId" | "outputType" | "dedupKey" | "generatedState" | "sourceControlledFields" | "userOverriddenFields" | "syncStatus" | "adapterVersion";
type EventInput = Omit<CalendarEvent, "id" | "archived" | "createdAt" | "updatedAt" | Extended> & Partial<Pick<CalendarEvent, Extended>>;
export function createEvent(input: EventInput) {
  assertCapabilityAvailable("capability.calendar-events", loadSessionAccount());
  if (input.dedupKey) {
    const prior = getEventByDedupKey(input.dedupKey);
    if (prior) return prior;
  }
  const now = stamp();
  const event = migrate({ ...input, id: crypto.randomUUID(), archived: false, createdAt: now, updatedAt: now });
  write([...read(), event]);
  return event;
}
export function updateEvent(id: string, patch: Partial<CalendarEvent>) {
  const next = read().map(event => event.id === id ? migrate({
    ...event,
    ...patch,
    id: event.id,
    sourceControlledFields: event.sourceControlledFields,
    userOverriddenFields: patch.userOverriddenFields ?? event.userOverriddenFields,
    createdAt: event.createdAt,
    updatedAt: stamp(),
  }) : event);
  write(next);
  return next.find(event => event.id === id) ?? null;
}
export function updateGeneratedEvent(id: string, patch: Partial<CalendarEvent>) {
  const next = read().map(event => event.id === id ? migrate({ ...event, ...patch, id: event.id, createdAt: event.createdAt, updatedAt: stamp() }) : event);
  write(next);
  return next.find(event => event.id === id) ?? null;
}
export function archiveEvent(id: string) { return updateEvent(id, { archived: true, generatedState: "disabled", syncStatus: "disabled" }); }
export function restoreEvent(id: string) { return updateEvent(id, { archived: false, generatedState: "overridden", syncStatus: "overridden" }); }
export function removeEvent(id: string) {
  const item = getEvent(id);
  if (!item) return { ok: false, reason: "missing" };
  if (item.generated || item.linkedTaskIds.length) return { ok: false, reason: "protected" };
  write(read().filter(event => event.id !== id));
  return { ok: true };
}
