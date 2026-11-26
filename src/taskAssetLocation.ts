import { productionDataPlatform } from "./dataPlatformRuntime";
import { listAssets, loadAssets } from "./assetStorage";
import { getLocation, listLocations } from "./landModel";
import type { Participant } from "./participants";
import type { LocationResolutionSource, Task, TaskAssetSnapshot, TaskLocationSnapshot } from "./taskDomain";

export type TaskLinkWarning = { code: "asset-unresolved" | "location-unresolved" | "asset-restricted" | "location-restricted"; message: string; recordId: string };
const assetSnapshot = (id: string | null): TaskAssetSnapshot | null => { const asset = id ? loadAssets().find((item) => item.id === id) : null; return asset ? { id: asset.id, name: asset.name, assetTypeId: asset.assetTypeId, assetTag: asset.assetTag, conditionRating: asset.conditionRating, lifecycleStatus: asset.lifecycleStatus, currentLocationId: asset.currentLocationId } : null; };
const locationSnapshot = (id: string | null): TaskLocationSnapshot | null => { const location = id ? getLocation(id) : null; return location ? { id: location.id, name: location.name, type: location.type, subtype: location.subtype, active: location.active } : null; };
export function resolveTaskLocation(task: Task) {
  const warnings: TaskLinkWarning[] = [], asset = assetSnapshot(task.primaryAssetId);
  if (task.primaryAssetId && !asset) warnings.push({ code: "asset-unresolved", message: "The linked asset is unavailable; its stable reference was preserved.", recordId: task.primaryAssetId });
  const candidates: Array<{ id: string | null; source: LocationResolutionSource }> = [{ id: task.explicitLocationId, source: "explicit-task-override" }, { id: asset?.currentLocationId ?? null, source: "primary-asset" }, { id: task.sourceLocationId, source: "source-record" }];
  for (const candidate of candidates) { if (!candidate.id) continue; const location = locationSnapshot(candidate.id); if (location) return { asset, location, source: candidate.source, warnings }; warnings.push({ code: "location-unresolved", message: "A linked location is unavailable; its stable reference was preserved.", recordId: candidate.id }); if (candidate.source === "explicit-task-override") return { asset, location: null, source: candidate.source, warnings }; }
  return { asset, location: null, source: "none" as const, warnings };
}
export function refreshTaskLinks(task: Task): Task {
  if (task.done || task.status === "completed") return task;
  // Daily work can be displayed before reference reads finish. Preserve the saved
  // links until their current values are available; mutation paths still resolve them.
  if (!productionDataPlatform.isSourceReady("accounting", "hearthland.assets.v1") || !productionDataPlatform.isSourceReady("property", "hearthland.land.features.v1")) return task;
  const resolved = resolveTaskLocation(task);
  return { ...task, derivedCurrentLocationId: resolved.location?.id ?? null, locationResolutionSource: resolved.source };
}
export function captureAssignmentSnapshots(task: Task, capturedAt = new Date().toISOString()): Task { if (!task.assigneeIds.length || task.assignmentCapturedAt) return refreshTaskLinks(task); const resolved = resolveTaskLocation(task); return { ...refreshTaskLinks(task), assignmentAssetSnapshot: resolved.asset, assignmentLocationSnapshot: resolved.location, assignmentCapturedAt: capturedAt }; }
export function completionSnapshots(task: Task) { const resolved = resolveTaskLocation(task); return { assetSnapshot: resolved.asset, locationSnapshot: resolved.location, locationResolutionSource: resolved.source, derivedCurrentLocationId: resolved.location?.id ?? null, warnings: resolved.warnings }; }
export function taskLinkWarnings(task: Task, viewer?: Participant | null) { const resolved = resolveTaskLocation(task), warnings = [...resolved.warnings]; if (viewer && task.primaryAssetId && !listAssets({ includeArchived: true, viewer, authorizedAssetIds: task.assigneeIds.includes(viewer.id) ? [task.primaryAssetId, ...task.relatedAssetIds] : [] }).some((item) => item.id === task.primaryAssetId)) warnings.push({ code: "asset-restricted", message: "The linked asset is not available to this participant.", recordId: task.primaryAssetId } as const); if (viewer && resolved.location && !listLocations({ includeArchived: true, viewer, authorizedLocationIds: task.assigneeIds.includes(viewer.id) ? [resolved.location.id] : [] }).some((item) => item.id === resolved.location!.id)) warnings.push({ code: "location-restricted", message: "The resolved location is restricted for this participant.", recordId: resolved.location.id } as const); return warnings; }
export function taskWorkLabel(task: Task) { if (!productionDataPlatform.isSourceReady("accounting", "hearthland.assets.v1") || !productionDataPlatform.isSourceReady("property", "hearthland.land.features.v1")) return { assetName: task.assignmentAssetSnapshot?.name ?? "", locationName: task.assignmentLocationSnapshot?.name ?? "", explanation: "Loading current work context" }; const resolved = resolveTaskLocation(task); return { assetName: resolved.asset?.name ?? "", locationName: resolved.location?.name ?? "", explanation: resolved.source === "explicit-task-override" ? "Task location override" : resolved.source === "primary-asset" ? "Current location of primary asset" : resolved.source === "source-record" ? "Source record location" : "No work location" }; }
