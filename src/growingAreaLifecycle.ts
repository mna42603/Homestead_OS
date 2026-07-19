import { agricultureRegistry } from "./agricultureConfig";
import { allEvents, updateEvent } from "./eventRepository";
import { loadGrowingAreas, type GrowingArea, type GrowingAreaDependency } from "./growingAreaStorage";
import { loadSchedule, updateSchedule } from "./scheduling";
import { listTasks, updateTask } from "./taskRepository";

const today = () => new Date().toISOString().slice(0, 10);

function linked(source: string, sourceRecordId: string | null, areaId: string) {
  return source === "garden" && sourceRecordId === areaId;
}

export function inspectGrowingAreaDependencies(areaId: string, storage: Storage = localStorage): GrowingAreaDependency[] {
  const result: GrowingAreaDependency[] = [];
  for (const task of listTasks({})) if (linked(task.source, task.sourceRecordId, areaId)) {
    const protectedHistory = task.done || Boolean(task.completedAt) || task.completionHistory.length > 0 || task.verificationHistory.length > 0;
    result.push({ kind: "Task", id: task.id, label: task.title, protected: protectedHistory, reassignable: !protectedHistory && !task.archived });
  }
  for (const event of allEvents()) if (linked(event.source, event.sourceRecordId, areaId)) {
    const protectedHistory = event.startDate < today();
    result.push({ kind: "Calendar event", id: event.id, label: event.title, protected: protectedHistory, reassignable: !protectedHistory && !event.archived });
  }
  for (const item of loadSchedule()) if (linked(item.source, item.sourceRecordId, areaId)) {
    const protectedHistory = item.state === "completed" || Boolean(item.completedAt) || item.dueDate < today();
    result.push({ kind: "Schedule", id: item.id, label: item.title, protected: protectedHistory, reassignable: !protectedHistory && !item.archived });
  }
  const futureGardenKeys = [
    ["hearthland.garden.crop-plans.v1", "Crop plan"],
    ["hearthland.garden.plan-schedules.v1", "Garden schedule"],
    ["hearthland.garden.crop-health.observations.v1", "Crop-health observation"],
    ["hearthland.garden.crop-health.treatments.v1", "Treatment record"],
  ] as const;
  for (const [key, kind] of futureGardenKeys) {
    try {
      const values = JSON.parse(storage.getItem(key) ?? "[]") as Array<Record<string, unknown>>;
      if (!Array.isArray(values)) continue;
      for (const value of values) if (value.growingAreaId === areaId || value.areaId === areaId) {
        const id = typeof value.id === "string" ? value.id : `${kind.toLowerCase()}-reference`;
        const label = typeof value.name === "string" ? value.name : typeof value.title === "string" ? value.title : kind;
        result.push({ kind, id, label, protected: true, reassignable: false });
      }
    } catch { /* unreadable records remain non-destructively untouched */ }
  }
  return [...new Map(result.map((item) => [`${item.kind}:${item.id}`, item])).values()];
}

export function compatibleReassignmentTargets(source: GrowingArea, areas = loadGrowingAreas()): GrowingArea[] {
  const sourceType = agricultureRegistry.typeById.get(source.typeId);
  return areas.filter((area) => {
    if (area.id === source.id || area.status === "archived" || area.homesteadId !== source.homesteadId) return false;
    const targetType = agricultureRegistry.typeById.get(area.typeId);
    return Boolean(sourceType && targetType && sourceType.compatibilityTags.some((tag) => targetType.compatibilityTags.includes(tag)));
  });
}

export function reassignGrowingAreaDependencies(fromAreaId: string, toAreaId: string) {
  const source = loadGrowingAreas({ includeArchived: true }).find((area) => area.id === fromAreaId);
  const target = loadGrowingAreas({ includeArchived: true }).find((area) => area.id === toAreaId);
  if (!source || !target || !compatibleReassignmentTargets(source, loadGrowingAreas({ includeArchived: true })).some((area) => area.id === target.id)) {
    return { ok: false as const, message: "Choose an active compatible growing area in the same homestead." };
  }
  const dependencies = inspectGrowingAreaDependencies(fromAreaId);
  for (const dependency of dependencies.filter((item) => item.reassignable)) {
    if (dependency.kind === "Task") updateTask(dependency.id, { sourceRecordId: toAreaId });
    else if (dependency.kind === "Calendar event") updateEvent(dependency.id, { sourceRecordId: toAreaId });
    else if (dependency.kind === "Schedule") updateSchedule(dependency.id, { sourceRecordId: toAreaId });
  }
  return { ok: true as const, moved: dependencies.filter((item) => item.reassignable).length, preserved: dependencies.filter((item) => item.protected).length };
}
