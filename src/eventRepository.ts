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
export function migrateEvent(value: Partial<CalendarEvent> & { id: string; title: string }): CalendarEvent {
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
const migrate = migrateEvent;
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
export function getEvent(id: string) { const cached = productionDataPlatform.cachedSourceRecord<CalendarEvent>("calendar", key, id); return cached ? migrate(cached) : productionDataPlatform.usesPagedWork && !productionDataPlatform.isOwnerReady("calendar") ? null : read().find(event => event.id === id) ?? null; }
export function getEventByDedupKey(dedupKey: string) { return read().find(event => event.dedupKey === dedupKey) ?? null; }

type Extended = "farmContextId" | "timeZone" | "sourceStageId" | "outputType" | "dedupKey" | "generatedState" | "sourceControlledFields" | "userOverriddenFields" | "syncStatus" | "adapterVersion";
type EventInput = Omit<CalendarEvent, "id" | "archived" | "createdAt" | "updatedAt" | Extended> & Partial<Pick<CalendarEvent, Extended>>;
/** Single-record command: no missing page can be interpreted as a deletion. */
export async function saveStandaloneEvent(input: EventInput, id: string, prior: CalendarEvent | null, expectedVersion: number) {
  assertCapabilityAvailable("capability.calendar-events", loadSessionAccount());
  if (!input.title.trim()) throw new Error("Event title is required.");
  if (prior && (prior.generated || prior.linkedTaskIds.length || prior.source !== "manual")) throw new Error("Open the linked workflow to change this event.");
  if (!productionDataPlatform.usesPagedWork) return prior ? updateEvent(id, input) : createEvent(input, id);
  if (!prior) {
    const acknowledged = productionDataPlatform.cachedSourceRecord<CalendarEvent>("calendar", key, id);
    if (acknowledged) return migrate(acknowledged);
  }
  const now = stamp();
  const event = migrate({ ...prior, ...input, id, createdAt: prior?.createdAt ?? now, updatedAt: now });
  assertContextAccess(event.farmContextId, activeFarmContextId());
  await productionDataPlatform.commitSourceRecord("calendar", key, "calendar-event", event, expectedVersion);
  return event;
}

export async function changeEventRecord(event: CalendarEvent, action: "archive" | "restore" | "delete", expectedVersion: number | null) {
  assertCapabilityAvailable("capability.calendar-events", loadSessionAccount());
  if (action === "delete" && (event.generated || event.linkedTaskIds.length)) throw new Error("Generated events and events linked to tasks must be archived.");
  if (!productionDataPlatform.usesPagedWork) return action === "delete" ? removeEvent(event.id) : action === "archive" ? archiveEvent(event.id) : restoreEvent(event.id);
  assertContextAccess(event.farmContextId, activeFarmContextId());
  const version = expectedVersion;
  if (version === null) throw new Error("Reload the event before saving.");
  const next = action === "delete" ? event : { ...event, archived: action === "archive", generatedState: action === "archive" ? "disabled" as const : "overridden" as const, syncStatus: action === "archive" ? "disabled" as const : "overridden" as const, updatedAt: stamp() };
  await productionDataPlatform.commitSourceRecord("calendar", key, "calendar-event", next, version, action === "delete" ? "deleted" : "active");
}

export function createEvent(input: EventInput, id: string = crypto.randomUUID()) {
  assertCapabilityAvailable("capability.calendar-events", loadSessionAccount());
  const existing = read().find(event => event.id === id);
  if (existing) return existing;
  if (input.dedupKey) {
    const prior = getEventByDedupKey(input.dedupKey);
    if (prior) return prior;
  }
  const now = stamp();
  const event = migrate({ ...input, id, archived: false, createdAt: now, updatedAt: now });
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
