import { dateOnlyFromLocalDate } from "./canonicalValues";
import { allEvents } from "./eventRepository";
import { loadAnimalRecords, saveAnimalRecords } from "./livestockDomain";
import { loadLivestockGroups, saveLivestockGroups } from "./livestockGroups";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import { listTasks } from "./taskRepository";
import { livestockStorage } from "./livestockStorage";

type Store = Pick<Storage, "getItem" | "setItem">;
export type LivestockCareKind =
  | "feed" | "water" | "inspection" | "egg-collection" | "housing-open" | "housing-close"
  | "bedding" | "brooder-check" | "incubator-check" | "candling" | "movement"
  | "quarantine" | "medication" | "weighing" | "hoof-care" | "health-care" | "other";
export const livestockCareKinds: Array<{ id: LivestockCareKind; label: string }> = [
  { id: "feed", label: "Feed" }, { id: "water", label: "Water" }, { id: "inspection", label: "Inspection" },
  { id: "egg-collection", label: "Egg collection" }, { id: "housing-open", label: "Open housing" },
  { id: "housing-close", label: "Close housing" }, { id: "bedding", label: "Bedding" },
  { id: "brooder-check", label: "Brooder check" }, { id: "incubator-check", label: "Incubator check" },
  { id: "candling", label: "Candling" }, { id: "movement", label: "Movement" },
  { id: "quarantine", label: "Quarantine" }, { id: "medication", label: "Medication" },
  { id: "weighing", label: "Weighing" }, { id: "hoof-care", label: "Hoof care" },
  { id: "health-care", label: "Health care" }, { id: "other", label: "Other saved care" },
];
export type RoutineLifecycleEvent = {
  id: string;
  action: "created" | "updated" | "disabled" | "enabled" | "deleted";
  at: string;
  reason: string;
};
export type LivestockCareRoutine = {
  id: string;
  kind: LivestockCareKind;
  title: string;
  description: string;
  dueDate: string;
  time: string;
  recurrence: "none" | "daily" | "weekly" | "monthly" | "interval";
  intervalDays: number | null;
  recurrenceEndDate: string | null;
  recurrenceCount: number | null;
  reminderMinutes: number | null;
  assigneeIds: string[];
  outputType: "actionable" | "informational";
  visibility: "private" | "assigned" | "household" | "workforce";
  verificationRequired: boolean;
  enabled: boolean;
  deleted: boolean;
  lifecycleHistory: RoutineLifecycleEvent[];
};
export type LivestockRoutineTarget = { type: "animal" | "group"; id: string };
type Result = { ok: true; routine: LivestockCareRoutine; replayed: boolean } | { ok: false; error: string };
const stamp = () => new Date().toISOString();
const event = (action: RoutineLifecycleEvent["action"], reason: string): RoutineLifecycleEvent => ({ id: crypto.randomUUID(), action, at: stamp(), reason });

function targetRecord(target: LivestockRoutineTarget, storage: Store) {
  return target.type === "animal"
    ? loadAnimalRecords(storage).find((item) => item.id === target.id) ?? null
    : loadLivestockGroups(storage).find((item) => item.id === target.id) ?? null;
}
function routines(target: LivestockRoutineTarget, storage: Store) {
  return (targetRecord(target, storage)?.careRoutines ?? []) as LivestockCareRoutine[];
}
function persist(target: LivestockRoutineTarget, next: LivestockCareRoutine[], storage: Store) {
  if (target.type === "animal") {
    const records = loadAnimalRecords(storage);
    const record = records.find((item) => item.id === target.id);
    if (!record) return false;
    saveAnimalRecords(records.map((item) => item.id === target.id ? { ...item, careRoutines: next } : item), storage);
    synchronizeLivestockRecord({ ...record, careRoutines: next });
  } else {
    const records = loadLivestockGroups(storage);
    const record = records.find((item) => item.id === target.id);
    if (!record) return false;
    saveLivestockGroups(records.map((item) => item.id === target.id ? { ...item, careRoutines: next, updatedAt: stamp() } : item), storage);
    synchronizeLivestockRecord({ ...record, careRoutines: next });
  }
  return true;
}
function validate(routine: LivestockCareRoutine) {
  if (!routine.title.trim()) return "Enter a title.";
  if (!routine.dueDate) return "Enter a due date.";
  if (!routine.id.trim()) return "This routine could not be saved. Try again.";
  if (routine.outputType !== "actionable" && routine.outputType !== "informational") return "Choose exactly one output type.";
  if (routine.recurrence === "interval" && (!routine.intervalDays || routine.intervalDays <= 0)) return "Custom intervals require positive days.";
  return "";
}

export function listLivestockCareRoutines(target: LivestockRoutineTarget, storage: Store = livestockStorage) {
  return routines(target, storage);
}
export function createLivestockCareRoutine(
  target: LivestockRoutineTarget,
  input: Omit<LivestockCareRoutine, "enabled" | "deleted" | "lifecycleHistory">,
  storage: Store = livestockStorage,
): Result {
  if (!targetRecord(target, storage)) return { ok: false, error: "Livestock target not found." };
  const current = routines(target, storage);
  const existing = current.find((item) => item.id === input.id);
  if (existing) return { ok: true, routine: existing, replayed: true };
  const routine: LivestockCareRoutine = { ...input, enabled: true, deleted: false, lifecycleHistory: [event("created", "Routine explicitly saved.")] };
  const invalid = validate(routine);
  if (invalid) return { ok: false, error: invalid };
  if (!persist(target, [...current, routine], storage)) return { ok: false, error: "Livestock target not found." };
  return { ok: true, routine, replayed: false };
}
export function updateLivestockCareRoutine(
  target: LivestockRoutineTarget,
  routineId: string,
  patch: Partial<Omit<LivestockCareRoutine, "id" | "lifecycleHistory" | "deleted">>,
  reason: string,
  storage: Store = livestockStorage,
): Result {
  const current = routines(target, storage);
  const routine = current.find((item) => item.id === routineId);
  if (!routine || routine.deleted) return { ok: false, error: "Active routine not found." };
  const action = patch.enabled === false ? "disabled" : patch.enabled === true && !routine.enabled ? "enabled" : "updated";
  const next: LivestockCareRoutine = { ...routine, ...patch, id: routine.id, lifecycleHistory: [...routine.lifecycleHistory, event(action, reason.trim())] };
  const invalid = validate(next);
  if (invalid) return { ok: false, error: invalid };
  persist(target, current.map((item) => item.id === routine.id ? next : item), storage);
  return { ok: true, routine: next, replayed: false };
}
export function deleteLivestockCareRoutine(
  target: LivestockRoutineTarget,
  routineId: string,
  reason: string,
  storage: Store = livestockStorage,
): Result {
  const current = routines(target, storage);
  const routine = current.find((item) => item.id === routineId);
  if (!routine) return { ok: false, error: "Routine not found." };
  if (routine.deleted) return { ok: true, routine, replayed: true };
  const next = { ...routine, enabled: false, deleted: true, lifecycleHistory: [...routine.lifecycleHistory, event("deleted", reason.trim())] };
  persist(target, current.map((item) => item.id === routine.id ? next : item), storage);
  return { ok: true, routine: next, replayed: false };
}

export function upcomingLivestockWork(recordId: string, asOf = dateOnlyFromLocalDate(new Date())) {
  const tasks = listTasks({}).filter((task) => task.source === "livestock" && task.sourceRecordId === recordId && !task.archived && !task.done && task.dueDate >= asOf);
  const events = allEvents().filter((item) => item.source === "livestock" && item.sourceRecordId === recordId && !item.archived && item.startDate >= asOf);
  return { tasks, events };
}
