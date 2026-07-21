// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { createAsset, loadAssets, type AssetInput } from "./assetStorage";
import { createLocation, type LocationInput } from "./landModel";
import { saveAnimalRecords, type AnimalIdentity } from "./livestockDomain";
import { createLivestockGroup, currentGroupCount, loadCountAdjustments, loadLivestockGroups } from "./livestockGroups";
import { loadLivestockMovements, moveLivestockHousing, visibleLivestockHousing } from "./livestockHousing";
import { synchronizeLivestockRecord } from "./moduleScheduleAdapters";
import type { Participant } from "./participants";
import { taskLinkWarnings } from "./taskAssetLocation";
import { completeTaskOccurrence } from "./taskOperations";
import { listTasks } from "./taskRepository";

const owner: Participant = { id: "owner", accountId: "owner", displayName: "Owner", color: "#123", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const volunteer: Participant = { id: "volunteer", accountId: "volunteer", displayName: "Volunteer", color: "#456", type: "volunteer", active: true, updatedAt: "", inactiveLabel: "Volunteer" };
const locationInput = (id: string, name: string, workforce = false): LocationInput => ({ id, householdId: null, type: "pasture", subtype: "", name, description: "", active: true, geometryKind: "logical", geometry: null, accuracyMeters: null, parentId: null, aliases: [], access: { visibility: workforce ? "workforce" : "household", allowedParticipantIds: [], safetySensitive: false }, safetyNotes: "", source: { owner: "property", recordId: null }, temporary: false, seasonal: false, notes: "" });
const assetInput = (locationId: string): AssetInput => ({ id: "asset-mobile-coop", categoryId: "livestock-equipment", subtypeId: "portable-equipment", assetTypeId: "portable-equipment", name: "Mobile coop", description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: locationId, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: 250000, currentEstimatedValueCents: 200000, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] });
const animal = (): AnimalIdentity => ({ schemaVersion: 1, trackingMode: "individual", id: "animal-hen", name: "Henrietta", speciesId: "chickens", breedId: null, purposeIds: ["eggs"], tag: "H-1", age: "2 years", sex: "Female", location: "North pasture", currentLocationId: "location-north", housingAssetIds: ["asset-mobile-coop"], weight: "5 lb", status: "Healthy", careRoutines: [{ id: "inspect", title: "Inspect mobile coop", dueDate: "2099-08-01", recurrence: "none", category: "care", enabled: true, outputType: "actionable", assigneeIds: [volunteer.id], visibility: "assigned" }] });

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  createLocation(locationInput("location-north", "North pasture"));
  createLocation(locationInput("location-south", "South pasture", true));
  createAsset(assetInput("location-north"));
});

describe("livestock housing, assets, map locations, and movement history", () => {
  it("moves an individual and mobile housing without rewriting assignment or completion snapshots", () => {
    const hen = animal(); saveAnimalRecords([hen]); synchronizeLivestockRecord(hen);
    const before = listTasks({}).find((item) => item.sourceRecordId === hen.id)!;
    expect(before).toMatchObject({ primaryAssetId: "asset-mobile-coop", derivedCurrentLocationId: "location-north" });
    expect(before.assignmentLocationSnapshot?.id).toBe("location-north");
    localStorage.setItem("homestead.livestock.health.v1", JSON.stringify([{ id: "health-1", animalId: hen.id, location: "North pasture" }]));

    const moved = moveLivestockHousing({ operationId: "move-hen-south", subjectType: "animal", subjectId: hen.id, toLocationId: "location-south", housingAssetIds: ["asset-mobile-coop"], kind: "pasture-rotation", occurredAt: "2026-08-01T12:00:00.000Z", note: "Fresh forage", actor: owner });
    const replay = moveLivestockHousing({ operationId: "move-hen-south", subjectType: "animal", subjectId: hen.id, toLocationId: "location-north", housingAssetIds: [], kind: "housing-change", occurredAt: "2026-08-02T12:00:00.000Z", note: "ignored", actor: owner });
    expect(moved).toMatchObject({ ok: true, replayed: false }); expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(loadAssets().find((item) => item.id === "asset-mobile-coop")?.currentLocationId).toBe("location-south");
    const current = listTasks({}).find((item) => item.id === before.id)!;
    expect(current.derivedCurrentLocationId).toBe("location-south"); expect(current.assignmentLocationSnapshot?.id).toBe("location-north");
    expect(taskLinkWarnings(current, volunteer)).toEqual([]);
    const completed = completeTaskOccurrence(current.id, { actorId: volunteer.id, participants: [owner, volunteer], surface: "tasks" });
    expect(completed.ok).toBe(true); if (!completed.ok) return;
    expect(completed.task.completionHistory.at(-1)?.locationSnapshot?.id).toBe("location-south");
    expect(JSON.parse(localStorage.getItem("homestead.livestock.health.v1")!)[0].location).toBe("North pasture");
  });

  it("records group rotations once while preserving reconciled count history", () => {
    const created = createLivestockGroup({ name: "Layer flock", groupType: "flock", composition: [{ speciesId: "chickens", breedId: null, count: 12 }], sexDistribution: { female: 12, male: 0, unknown: 0 }, ageRange: { minimum: 1, maximum: 2, unit: "years" }, hatchRange: null, purposeIds: ["eggs"], status: "active", source: "Opening flock", location: "North pasture", currentLocationId: "location-north", housingAssetIds: ["asset-mobile-coop"], careRoutines: [] }, { operationId: "open-flock", groupId: "group-flock" });
    expect(created.ok).toBe(true);
    const result = moveLivestockHousing({ operationId: "rotate-flock", subjectType: "group", subjectId: "group-flock", toLocationId: "location-south", housingAssetIds: ["asset-mobile-coop"], kind: "run-rotation", occurredAt: "2026-08-03T12:00:00.000Z", note: "Rotate run", actor: owner });
    expect(result).toMatchObject({ ok: true, value: { fromLocation: { id: "location-north" }, toLocation: { id: "location-south" } } });
    expect(loadLivestockMovements("group-flock")).toHaveLength(1);
    expect(loadLivestockGroups().find((item) => item.id === "group-flock")?.currentLocationId).toBe("location-south");
    expect(currentGroupCount("group-flock", loadCountAdjustments())).toBe(12);
  });

  it("keeps direct restricted housing private and rejects workforce movement edits", () => {
    const hen = { ...animal(), currentLocationId: "location-south", location: "South pasture" }; saveAnimalRecords([hen]);
    expect(visibleLivestockHousing(hen, volunteer)).toEqual({ location: null, assets: [] });
    expect(visibleLivestockHousing(hen, owner).location?.id).toBe("location-south");
    expect(moveLivestockHousing({ operationId: "volunteer-move", subjectType: "animal", subjectId: hen.id, toLocationId: "location-north", housingAssetIds: [], kind: "housing-change", occurredAt: "2026-08-04T12:00:00.000Z", note: "", actor: volunteer })).toMatchObject({ ok: false, code: "unauthorized" });
  });
});
