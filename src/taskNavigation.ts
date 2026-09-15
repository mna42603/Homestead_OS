import type { OperationSurface } from "./taskDomain";

export function openTask(id: string, surface: OperationSurface = "overview") {
  sessionStorage.setItem("hearthland.open-task", id);
  sessionStorage.setItem("hearthland.operation-surface", surface);
  window.location.hash = "tasks";
}
