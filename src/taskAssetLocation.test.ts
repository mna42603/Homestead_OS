// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { migrateTask } from "./taskDomain";
import { initializeContextAuthority } from "./contextModel";
import { createLocation, openLocationOnMap, updateLocation, type LocationInput } from "./landModel";
import { createAsset, openAsset, retireAsset, updateAsset, type AssetInput } from "./assetStorage";
import { createTask, getTask, listTasks, updateTask } from "./taskRepository";
import { completeTaskOccurrence } from "./taskOperations";
import { refreshTaskLinks, resolveTaskLocation, taskLinkWarnings } from "./taskAssetLocation";
import type { Participant } from "./participants";

it("preserves saved task links without suspending on incomplete reference reads", () => {
  const task = migrateTask({ id: "loading-linked-task", done: false, title: "Inspect tractor", primaryAssetId: "tractor", derivedCurrentLocationId: "barn", locationResolutionSource: "primary-asset" });
  const ready = vi.spyOn(productionDataPlatform, "isSourceReady").mockReturnValue(false);
  const read = vi.spyOn(productionDataPlatform, "readSourceCollection").mockImplementation(() => { throw new Error("Unloaded records must not be read"); });
  try {
    expect(refreshTaskLinks(task)).toBe(task);
    expect(read).not.toHaveBeenCalled();
  } finally { ready.mockRestore(); read.mockRestore(); }
});

const ownerAccount = { id: "owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const worker: Participant = { id: "worker", accountId: "worker", displayName: "Worker", color: "#678", type: "employee", active: true, updatedAt: "", inactiveLabel: "Worker" };
const locationInput = (name: string, access: LocationInput["access"] = { visibility: "household", allowedParticipantIds: [], safetySensitive: false }): LocationInput => ({ householdId: null, type: "barn", subtype: "", name, description: "", active: true, geometryKind: "logical", geometry: null, accuracyMeters: null, parentId: null, aliases: [], access, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "" });
const assetInput = (name: string, locationId: string | null): AssetInput => ({ categoryId: "tractors-power", subtypeId: "utility-tractor", assetTypeId: "utility-tractor", name, description: "", assetTag: "T-1", manufacturer: "Deere", model: "4020", serialNumber: "SN", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: locationId, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "Dealer", inServiceDate: "", acquisitionCostCents: 10000, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
const task = (id: string, fields: Record<string, unknown> = {}) => createTask({ id, occurrenceId: `${id}:occ`, title: "Inspect equipment", done: false, assigneeIds: ["worker"], visibility: "assigned", source: "manual", ...fields });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); initializeContextAuthority(localStorage); sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(ownerAccount)); window.location.hash = ""; });

describe("Task asset and Farm Map links", () => {
  it("resolves override, asset, source, then none in strict order", () => {
    const override = createLocation(locationInput("Override bay")), assetPlace = createLocation(locationInput("Machine shed")), source = createLocation(locationInput("Source field")); expect(override.ok && assetPlace.ok && source.ok).toBe(true); if (!override.ok || !assetPlace.ok || !source.ok) return;
    const asset = createAsset(assetInput("Tractor", assetPlace.location.id)); expect(asset.ok).toBe(true); if (!asset.ok) return;
    const linked = task("ordered", { primaryAssetId: asset.value.id, explicitLocationId: override.location.id, sourceLocationId: source.location.id });
    expect(resolveTaskLocation(linked)).toMatchObject({ source: "explicit-task-override", location: { id: override.location.id } });
    expect(resolveTaskLocation(updateTask(linked.id, { explicitLocationId: null })!)).toMatchObject({ source: "primary-asset", location: { id: assetPlace.location.id } });
    updateAsset(asset.value.id, { currentLocationId: null }, "Moved off-map");
    expect(resolveTaskLocation(getTask(linked.id)!)).toMatchObject({ source: "source-record", location: { id: source.location.id } });
    expect(resolveTaskLocation(updateTask(linked.id, { sourceLocationId: null })!)).toMatchObject({ source: "none", location: null });
  });

  it("updates open derived location after an asset move while preserving explicit overrides", () => {
    const north = createLocation(locationInput("North barn")), south = createLocation(locationInput("South barn")), override = createLocation(locationInput("Wash rack")); expect(north.ok && south.ok && override.ok).toBe(true); if (!north.ok || !south.ok || !override.ok) return;
    const asset = createAsset(assetInput("Skid steer", north.location.id)); expect(asset.ok).toBe(true); if (!asset.ok) return;
    const derived = task("derived", { primaryAssetId: asset.value.id }), fixed = task("fixed", { primaryAssetId: asset.value.id, explicitLocationId: override.location.id });
    expect(getTask(derived.id)?.derivedCurrentLocationId).toBe(north.location.id); expect(getTask(fixed.id)?.derivedCurrentLocationId).toBe(override.location.id);
    updateAsset(asset.value.id, { currentLocationId: south.location.id }, "Moved to south barn");
    expect(getTask(derived.id)?.derivedCurrentLocationId).toBe(south.location.id); expect(getTask(fixed.id)?.derivedCurrentLocationId).toBe(override.location.id);
  });

  it("keeps assignment and completion snapshots immutable after later moves and renames", () => {
    const barn = createLocation(locationInput("Main barn")), field = createLocation(locationInput("East field")); expect(barn.ok && field.ok).toBe(true); if (!barn.ok || !field.ok) return;
    const asset = createAsset(assetInput("Blue tractor", barn.location.id)); expect(asset.ok).toBe(true); if (!asset.ok) return;
    const created = task("history", { primaryAssetId: asset.value.id, workInstructions: "Check fluids", safetyNotes: "Lower loader", requiredEquipment: ["gloves"] });
    expect(created.assignmentAssetSnapshot?.name).toBe("Blue tractor"); expect(created.assignmentLocationSnapshot?.name).toBe("Main barn");
    updateAsset(asset.value.id, { name: "Utility tractor", currentLocationId: field.location.id }, "Moved and renamed");
    expect(getTask(created.id)?.assignmentLocationSnapshot?.name).toBe("Main barn");
    const completed = completeTaskOccurrence(created.id, { actorId: "owner", participants: [owner, worker], surface: "tasks" }); expect(completed.ok).toBe(true); if (!completed.ok) return;
    expect(completed.task.completionHistory[0]).toMatchObject({ assetSnapshot: { name: "Utility tractor" }, locationSnapshot: { name: "East field" }, locationResolutionSource: "primary-asset" });
    updateAsset(asset.value.id, { currentLocationId: barn.location.id }, "Moved again"); updateLocation(field.location.id, { name: "Renamed east field" }, "Map label updated");
    expect(getTask(created.id)?.completionHistory[0]).toMatchObject({ assetSnapshot: { name: "Utility tractor" }, locationSnapshot: { name: "East field" } });
    expect(completeTaskOccurrence(created.id, { actorId: "owner", participants: [owner], surface: "overview" })).toMatchObject({ ok: false, code: "duplicate-completion" });
    expect(getTask(created.id)?.completionHistory).toHaveLength(1);
  });

  it("retains inactive links, emits structured unresolved/restricted warnings, and filters by stable IDs", () => {
    const restricted = createLocation(locationInput("Chemical room", { visibility: "restricted", allowedParticipantIds: [], safetySensitive: true })); expect(restricted.ok).toBe(true); if (!restricted.ok) return;
    const asset = createAsset(assetInput("Sprayer", restricted.location.id)); expect(asset.ok).toBe(true); if (!asset.ok) return;
    const linked = task("restricted", { primaryAssetId: asset.value.id }); retireAsset(asset.value.id, "Retired");
    expect(resolveTaskLocation(getTask(linked.id)!)).toMatchObject({ asset: { lifecycleStatus: "retired" }, location: { id: restricted.location.id } });
    expect(taskLinkWarnings(getTask(linked.id)!, worker)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "location-restricted", recordId: restricted.location.id })]));
    expect(listTasks({ assetId: asset.value.id }).map((item) => item.id)).toContain(linked.id); expect(listTasks({ locationId: restricted.location.id }).map((item) => item.id)).toContain(linked.id);
    const missing = task("missing", { primaryAssetId: "asset:missing", explicitLocationId: "location:missing" });
    expect(taskLinkWarnings(missing)).toEqual(expect.arrayContaining([expect.objectContaining({ code: "asset-unresolved" }), expect.objectContaining({ code: "location-unresolved" })]));
  });

  it("routes stable asset and location IDs to their canonical detail surfaces", () => {
    openAsset("asset:123"); expect(sessionStorage.getItem("hearthland.open-asset")).toBe("asset:123"); expect(window.location.hash).toBe("#property");
    openLocationOnMap("location:123"); expect(sessionStorage.getItem("hearthland.open-location")).toBe("location:123"); expect(window.location.hash).toBe("#land");
  });
});
