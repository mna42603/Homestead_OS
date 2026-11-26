import { loadAssets, type FarmAsset } from "./assetStorage";
import { loadGrowingAreas, type GrowingArea } from "./growingAreaStorage";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { activeFarmContextId, assertContextAccess } from "./contextModel";
import { addDateOnly, currentTimeZone } from "./canonicalValues";

export type RecurrenceRule = "none" | "daily" | "weekly" | "monthly" | "interval";
export type ScheduleSource = "manual" | "livestock" | "garden" | "property" | "poultry" | "events" | "homeschool";
export type ScheduleState = "open" | "awaiting_verification" | "completed" | "needs_rework" | "archived";
export type ScheduleItem = {
  farmContextId: string;
  id: string;
  taskId: string | null;
  occurrenceId: string;
  occurrenceNumber: number;
  source: ScheduleSource;
  sourceRecordId: string | null;
  sourceRoutineId: string | null;
  dedupKey: string | null;
  sourceEnabled: boolean;
  title: string;
  description: string;
  category: string;
  dueDate: string;
  time: string;
  timeZone: string;
  recurrence: RecurrenceRule;
  recurrenceAnchorDay: number | null;
  intervalDays: number | null;
  recurrenceEndDate: string | null;
  recurrenceCount: number | null;
  reminderMinutes: number | null;
  points: number;
  assigneeIds: string[];
  householdVisible: boolean;
  state: ScheduleState;
  archived: boolean;
  completedAt: string | null;
  completedById: string | null;
  generated: boolean;
  seriesId: string | null;
  userOverriddenFields: string[];
  createdAt: string;
  updatedAt: string;
};
export type ScheduledRoutine = {
  id?: string;
  title: string;
  dueDate: string;
  time?: string;
  recurrence?: RecurrenceRule;
  category?: string;
  reminderMinutes?: number;
  enabled?: boolean;
  outputType?: "actionable" | "informational" | "both";
};

const key = "hearthland.schedule.v2";
const anchorFor = (value: string) => Number(value.slice(8, 10)) || null;
const stamp = () => new Date().toISOString();

export function migrateSchedule(value: Partial<ScheduleItem> & { id: string; title: string; dueDate: string }): ScheduleItem {
  const recurrence = value.recurrence ?? "none";
  return {
    farmContextId: value.farmContextId ?? activeFarmContextId(),
    id: value.id,
    taskId: value.taskId ?? null,
    occurrenceId: value.occurrenceId ?? value.id,
    occurrenceNumber: value.occurrenceNumber ?? 1,
    source: value.source ?? "manual",
    sourceRecordId: value.sourceRecordId ?? null,
    sourceRoutineId: value.sourceRoutineId ?? null,
    dedupKey: value.dedupKey ?? null,
    sourceEnabled: value.sourceEnabled ?? true,
    title: value.title,
    description: value.description ?? "",
    category: value.category ?? "general",
    dueDate: value.dueDate,
    time: value.time ?? "",
    timeZone: value.timeZone ?? currentTimeZone(),
    recurrence,
    recurrenceAnchorDay: value.recurrenceAnchorDay ?? anchorFor(value.dueDate),
    intervalDays: value.intervalDays ?? null,
    recurrenceEndDate: value.recurrenceEndDate ?? null,
    recurrenceCount: value.recurrenceCount ?? null,
    reminderMinutes: value.reminderMinutes ?? null,
    points: value.points ?? 0,
    assigneeIds: value.assigneeIds ?? [],
    householdVisible: value.householdVisible ?? true,
    state: value.state ?? (value.completedAt ? "completed" : value.archived ? "archived" : "open"),
    archived: value.archived ?? false,
    completedAt: value.completedAt ?? null,
    completedById: value.completedById ?? null,
    generated: value.generated ?? false,
    seriesId: value.seriesId ?? (recurrence === "none" ? null : value.id),
    userOverriddenFields: value.userOverriddenFields ?? [],
    createdAt: value.createdAt ?? stamp(),
    updatedAt: value.updatedAt ?? value.createdAt ?? stamp(),
  };
}
const migrate = migrateSchedule;
function readAll() {
  const authoritative = productionDataPlatform.readCollection<ScheduleItem>("scheduling");
  if (authoritative) return authoritative.map(migrate);
  try {
    const data = JSON.parse(localStorage.getItem(key) || "[]") as Array<Partial<ScheduleItem> & { id: string; title: string; dueDate: string }>;
    return Array.isArray(data) ? data.map(migrate) : [];
  } catch {
    return [];
  }
}
function read() { const contextId = activeFarmContextId(); return readAll().filter(item => item.farmContextId === contextId); }
function write(items: ScheduleItem[]) {
  const contextId = activeFarmContextId();
  items.forEach(item => assertContextAccess(item.farmContextId, contextId));
  if (productionDataPlatform.writeCollection("scheduling", "schedule", items)) {
    window.dispatchEvent(new Event("hearthland-schedule-change"));
    return;
  }
  const foreign = readAll().filter(item => item.farmContextId !== contextId);
  localStorage.setItem(key, JSON.stringify([...foreign, ...items]));
  window.dispatchEvent(new Event("hearthland-schedule-change"));
}
export const loadSchedule = () => read();
export const saveSchedule = (items: ScheduleItem[]) => write(items.map(migrate));
export const getSchedule = (id: string) => { const cached = productionDataPlatform.cachedSourceRecord<ScheduleItem>("scheduling", key, id); return cached ? migrate(cached) : read().find(item => item.id === id) ?? null; };
export const getScheduleByTask = (taskId: string) => read().find(item => item.taskId === taskId) ?? null;

export type CreateSchedule = Pick<ScheduleItem, "title" | "dueDate"> & Partial<Omit<ScheduleItem, "id" | "title" | "dueDate" | "createdAt" | "updatedAt">> & { id?: string };
export function createSchedule(input: CreateSchedule) {
  const items = read();
  const existing = input.taskId ? items.find(item => item.taskId === input.taskId) : input.dedupKey ? items.find(item => item.dedupKey === input.dedupKey) : null;
  if (existing) return existing;
  const now = stamp();
  const id = input.id ?? crypto.randomUUID();
  const next = migrate({ ...input, id, title: input.title, dueDate: input.dueDate, createdAt: now, updatedAt: now });
  if (next.recurrence !== "none" && !next.seriesId) next.seriesId = next.id;
  write([...items, next]);
  return next;
}
export function updateSchedule(id: string, patch: Partial<Omit<ScheduleItem, "id" | "createdAt">>) {
  const next = read().map(item => item.id === id ? migrate({ ...item, ...patch, id: item.id, createdAt: item.createdAt, updatedAt: stamp() }) : item);
  write(next);
  return next.find(item => item.id === id) ?? null;
}
export function archiveSchedule(id: string) {
  return updateSchedule(id, { archived: true, state: "archived" });
}
export function restoreSchedule(id: string) {
  return updateSchedule(id, { archived: false, state: "open" });
}
export function deleteSchedule(id: string) {
  write(read().filter(item => item.id !== id));
}
export function nextOccurrence(value: string, rule: RecurrenceRule, anchorDay = anchorFor(value), intervalDays = 1) {
  if (rule === "none") return value;
  if (rule === "daily") return addDateOnly(value, 1);
  if (rule === "weekly") return addDateOnly(value, 7);
  if (rule === "interval") return addDateOnly(value, Math.max(1, intervalDays));
  if (rule === "monthly") {
    const [year, month, day] = value.split("-").map(Number), targetYear = year + (month === 12 ? 1 : 0), targetMonth = month === 12 ? 1 : month + 1;
    const lastDay = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
    return `${targetYear}-${String(targetMonth).padStart(2, "0")}-${String(Math.min(anchorDay ?? day, lastDay)).padStart(2, "0")}`;
  }
  return value;
}
export function markScheduleCompleted(id: string, memberId: string, awaitingVerification = false) {
  return updateSchedule(id, { state: awaitingVerification ? "awaiting_verification" : "completed", completedAt: stamp(), completedById: memberId });
}
export function reopenSchedule(id: string) {
  return updateSchedule(id, { state: "open", completedAt: null, completedById: null, archived: false });
}
export function archiveSeries(seriesId: string, fromDate = "") {
  const next = read().map(item => item.seriesId === seriesId && !item.completedAt && (!fromDate || item.dueDate >= fromDate) ? { ...item, archived: true, state: "archived" as const, updatedAt: stamp() } : item);
  write(next);
  return next.filter(item => item.seriesId === seriesId);
}
export function activeSchedules(items = loadSchedule()) {
  return items.filter(item => !item.archived && item.state !== "completed").sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.time.localeCompare(b.time));
}

function routinesFrom(value: unknown): ScheduledRoutine[] {
  return Array.isArray(value) ? value.filter(item => item && typeof item === "object" && typeof (item as ScheduledRoutine).title === "string" && Boolean((item as ScheduledRoutine).dueDate)) : [];
}
function generated(source: ScheduleSource, id: string, routines: ScheduledRoutine[]): ScheduleItem[] {
  return routines.filter(routine => routine.enabled !== false).map((routine, index) => migrate({
    id: `generated:${source}:${id}:${routine.id ?? index}`,
    occurrenceId: `generated:${source}:${id}:${routine.id ?? index}`,
    source,
    sourceRecordId: id,
    sourceRoutineId: routine.id ?? String(index),
    dedupKey: `${source}:${id}:${routine.id ?? index}:${routine.outputType ?? "informational"}`,
    sourceEnabled: true,
    title: routine.title,
    description: "",
    category: routine.category ?? "routine",
    dueDate: routine.dueDate,
    time: routine.time ?? "",
    recurrence: routine.recurrence ?? "none",
    reminderMinutes: routine.reminderMinutes ?? null,
    generated: true,
    createdAt: "",
    updatedAt: "",
  }));
}
export function moduleScheduleItems(animals: unknown[] = [], areas: GrowingArea[] = productionDataPlatform.canReadOwner("garden") ? loadGrowingAreas() : [], assets: FarmAsset[] = productionDataPlatform.canReadOwner("property") ? loadAssets() : []) {
  const livestock = animals.flatMap(animal => {
    const record = animal as { id?: string; careRoutines?: unknown };
    return record.id ? generated("livestock", record.id, routinesFrom(record.careRoutines)).filter(item => {
      const routine = routinesFrom(record.careRoutines).find((routine, index) => (routine.id ?? String(index)) === item.sourceRoutineId) ?? null;
      return routine?.outputType !== "actionable";
    }) : [];
  });
  const garden = areas.flatMap(area => generated("garden", area.id, routinesFrom(area.userOverrides?.routines)));
  const property = assets.flatMap(asset => generated("property", asset.id, routinesFrom(asset.attributes?.maintenanceRoutines)));
  return [...livestock, ...garden, ...property];
}
