import { activeFarmContextId, assertContextAccess } from "./contextModel";
import type { Task, LegacyTask } from "./taskDomain";
import { migrateTask } from "./taskDomain";
import { productionDataPlatform } from "./dataPlatformRuntime";
export type { Task as Chore } from "./taskDomain";

const key = "homestead.chores.v1";
export function parseChores(value: string): Task[] | null {
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item.title !== "string" || typeof item.done !== "boolean" || !("id" in item))) return null;
    return parsed.map(item => migrateTask(item as LegacyTask));
  } catch { return null; }
}
function loadAll(fallback: Task[] = []): Task[] {
  const authoritative = productionDataPlatform.readCollection<Task>("tasks");
  if (authoritative) return authoritative.map(item => migrateTask(item));
  const raw = localStorage.getItem(key);
  return raw ? (parseChores(raw) ?? fallback) : fallback;
}
export function loadChores(fallback: Task[]): Task[] {
  const farmContextId = activeFarmContextId();
  return loadAll(fallback).filter(task => task.farmContextId === farmContextId);
}
export function saveChores(chores: Task[]) {
  const farmContextId = activeFarmContextId();
  chores.forEach(task => assertContextAccess(task.farmContextId, farmContextId));
  if (productionDataPlatform.writeCollection("tasks", "task", chores)) {
    window.dispatchEvent(new Event("hearthland-task-change"));
    return;
  }
  const foreign = loadAll().filter(task => task.farmContextId !== farmContextId);
  localStorage.setItem(key, JSON.stringify([...foreign, ...chores]));
  window.dispatchEvent(new Event("hearthland-task-change"));
}
