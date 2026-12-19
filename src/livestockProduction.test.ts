// @vitest-environment jsdom
import { allEvents } from "./eventRepository";

import { beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority, updateSettingsConfiguration } from "./settingsRegistry";
import { createAsset, type AssetInput } from "./assetStorage";
import {
  createLivestockGroup,
  currentGroupCount,
  loadCountAdjustments,
} from "./livestockGroups";
import {
  correctProductionEntry,
  deriveEggProductionSummaries,
  deriveMeatCohortSummary,
  effectiveProductionEntries,
  loadProductionCorrections,
  loadProductionEntries,
  recordEggProduction,
  recordMeatProduction,
  synchronizeMeatProcessingTargets,
} from "./livestockProduction";

const owner = {
  id: "owner-production", username: "owner", display_name: "Owner", role: "owner" as const,
  birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" as const },
  active: true, created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
};
const worker = { ...owner, id: "worker-production", role: "employee" as const, permissions: {} };
const coop: AssetInput = { id: "coop-a", categoryId: "buildings", subtypeId: "coop", assetTypeId: "coop", name: "Coop A", description: "", assetTag: "", manufacturer: "", model: "", serialNumber: "", vin: "", parentAssetId: null, relationshipType: null, currentLocationId: null, currentLocation: "", ownershipStatus: "owned", lifecycleStatus: "active", conditionRating: "good", acquisitionDate: "", acquisitionVendor: "", inServiceDate: "", acquisitionCostCents: null, currentEstimatedValueCents: null, attributes: {}, source: { owner: "property", recordId: null }, maintenanceRecordIds: [], receiptIds: [], documentIds: [] };

const eggInput = (operationId: string, date: string, totalCollected: number) => ({
  operationId,
  type: "egg" as const,
  date,
  flockGroupId: "flock-layers",
  housingId: "coop-a",
  collectorParticipantId: null,
  totalCollected,
  quantities: {
    clean: totalCollected - 2, dirty: 1, cracked: 1, damaged: 0,
    retained: totalCollected - 3, sold: 1, householdUsed: 1, discarded: 1,
  },
  grade: "A",
  size: "Mixed",
  notes: "",
  incubationBatchId: null,
});

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  initializeContextAuthority(localStorage);
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(owner));
  initializeSettingsAuthority(localStorage);
  updateSettingsConfiguration({
    capabilities: { "capability.production-purposes": { enabled: true, value: ["eggs", "meat"] } },
  }, localStorage);
  createAsset(coop, localStorage);
  createLivestockGroup({
    name: "Layers", groupType: "flock",
    composition: [{ speciesId: "chickens", breedId: null, count: 10 }],
    sexDistribution: { female: 10, male: 0, unknown: 0 },
    ageRange: { minimum: 1, maximum: 2, unit: "years" }, hatchRange: null,
    purposeIds: ["eggs"], status: "active", source: "Opening", location: "Coop A", housingAssetIds: ["coop-a"], careRoutines: [],
  }, { operationId: "open-layers", groupId: "flock-layers" }, localStorage);
  createLivestockGroup({
    name: "Broilers", groupType: "production-group",
    composition: [{ speciesId: "chickens", breedId: null, count: 20 }],
    sexDistribution: { female: 0, male: 0, unknown: 20 },
    ageRange: { minimum: 0, maximum: 0, unit: "days" }, hatchRange: null,
    purposeIds: ["meat"], status: "active", source: "Opening", location: "Brooder", careRoutines: [],
  }, { operationId: "open-broilers", groupId: "cohort-broilers" }, localStorage);
});

describe("livestock production authority and derived summaries", () => {
  it("derives accurate daily, rolling, flock, seasonal, and laying summaries from entries", () => {
    recordEggProduction(eggInput("eggs-day-1", "2026-07-18", 10), owner, localStorage);
    recordEggProduction(eggInput("eggs-day-2", "2026-07-19", 8), owner, localStorage);
    const replay = recordEggProduction(eggInput("eggs-day-2", "2026-07-19", 99), owner, localStorage);
    const summaries = deriveEggProductionSummaries(effectiveProductionEntries(localStorage), "2026-07-20", 7);

    expect(replay).toMatchObject({ ok: true, replayed: true });
    expect(loadProductionEntries(localStorage)).toHaveLength(2);
    expect(summaries.daily["2026-07-18"]).toMatchObject({ totalCollected: 10, layingRate: 1 });
    expect(summaries.rolling).toMatchObject({
      totalCollected: 18,
      quantities: { clean: 14, dirty: 2, cracked: 2, retained: 12, sold: 2, householdUsed: 2, discarded: 2 },
      layingRate: 0.9,
    });
    expect(summaries.flock["flock-layers"].totalCollected).toBe(18);
    expect(summaries.seasonal["2026-Q3"].totalCollected).toBe(18);
  });

  it("keeps individual attribution optional and rejects inconsistent egg totals", () => {
    expect(recordEggProduction({
      ...eggInput("invalid-eggs", "2026-07-20", 10),
      quantities: { ...eggInput("x", "2026-07-20", 10).quantities, clean: 9 },
    }, owner, localStorage)).toMatchObject({ ok: false, error: expect.stringContaining("equal") });
    const valid = recordEggProduction(eggInput("anonymous-collector", "2026-07-20", 10), owner, localStorage);
    expect(valid.ok && valid.value.collectorParticipantId).toBeNull();
  });

  it("derives meat growth/feed/outcome references and reconciles corrected mortality", () => {
    const common = {
      type: "meat" as const, cohortGroupId: "cohort-broilers", startCount: null,
      weight: null, feed: null, mortality: null, targetProcessingDate: "2026-09-01",
      outcome: "", inventoryReferenceIds: [] as string[], notes: "",
    };
    recordMeatProduction({ ...common, operationId: "meat-start", date: "2026-07-01", event: "start", startCount: 20 }, owner, localStorage);
    recordMeatProduction({ ...common, operationId: "meat-weight", date: "2026-07-15", event: "weight", weight: { sampleCount: 5, totalWeight: 25, unit: "lb" } }, owner, localStorage);
    recordMeatProduction({ ...common, operationId: "meat-feed", date: "2026-07-16", event: "feed", feed: { quantity: 50, unit: "lb", expenseId: "expense-feed-1" } }, owner, localStorage);
    const mortality = recordMeatProduction({ ...common, operationId: "meat-mortality", date: "2026-07-17", event: "mortality", mortality: { quantity: 2, speciesId: "chickens", breedId: null, reason: "Loss" } }, owner, localStorage);
    const outcome = recordMeatProduction({ ...common, operationId: "meat-outcome", date: "2026-09-01", event: "outcome", outcome: "Processed", inventoryReferenceIds: ["inventory-batch-1"] }, owner, localStorage);
    if (!mortality.ok || !outcome.ok) throw new Error("Production setup failed.");
    const replacement = { ...mortality.value, mortality: { ...mortality.value.mortality!, quantity: 1 } };
    const correction = correctProductionEntry({ operationId: "correct-mortality", targetEntryId: mortality.value.id, replacement, reason: "Duplicate loss was counted." }, owner, localStorage);
    const summary = deriveMeatCohortSummary("cohort-broilers", effectiveProductionEntries(localStorage), localStorage);

    expect(correction).toMatchObject({ ok: true, replayed: false });
    expect(loadProductionCorrections(localStorage)).toHaveLength(1);
    expect(currentGroupCount("cohort-broilers", loadCountAdjustments(localStorage))).toBe(19);
    expect(summary).toMatchObject({
      startCount: 20, currentCount: 19, weights: [{ date: "2026-07-15", average: 5, unit: "lb" }],
      feed: 50, mortality: 1, targetProcessingDate: "2026-09-01",
      outcomes: ["Processed"], inventoryReferenceIds: ["inventory-batch-1"],
    });
  });

  it("enforces current settings and permissions while preserving historical summaries", () => {
    recordEggProduction(eggInput("historical-eggs", "2026-07-18", 10), owner, localStorage);
    updateSettingsConfiguration({
      capabilities: { "capability.production-purposes": { enabled: true, value: ["meat"] } },
    }, localStorage);

    expect(recordEggProduction(eggInput("disabled-eggs", "2026-07-19", 10), owner, localStorage)).toMatchObject({ ok: false, error: expect.stringContaining("disabled") });
    expect(() => recordEggProduction(eggInput("worker-eggs", "2026-07-19", 10), worker, localStorage)).toThrow(/permission/i);
    expect(deriveEggProductionSummaries(effectiveProductionEntries(localStorage), "2026-07-20").rolling.totalCollected).toBe(10);
  });
});

it("reconciles a cohort processing target into one Calendar event across saves and corrections", () => {
  const input = { operationId: "processing-1", type: "meat" as const, date: "2026-09-15", cohortGroupId: "cohort-broilers", event: "processing" as const, startCount: null, weight: null, feed: null, mortality: null, targetProcessingDate: "2099-09-24", outcome: "", inventoryReferenceIds: [], notes: "" };
  expect(recordMeatProduction({ ...input, targetProcessingDate: "" }, owner, localStorage)).toMatchObject({ ok: false });
  expect(loadProductionEntries(localStorage)).toHaveLength(0);
  const first = recordMeatProduction(input, owner, localStorage);
  expect(first.ok).toBe(true);
  synchronizeMeatProcessingTargets(localStorage);
  const event = allEvents().find(item => item.sourceRoutineId === "meat-processing-target")!;
  expect(event).toMatchObject({ startDate: "2099-09-24", sourceRecordId: "cohort-broilers" });
  const second = recordMeatProduction({ ...input, operationId: "processing-2", targetProcessingDate: "2099-09-26" }, owner, localStorage);
  synchronizeMeatProcessingTargets(localStorage);
  synchronizeMeatProcessingTargets(localStorage);
  expect(allEvents().filter(item => item.sourceRoutineId === "meat-processing-target")).toEqual([expect.objectContaining({ id: event.id, startDate: "2099-09-26" })]);
  if (!second.ok) throw new Error("Setup failed");
  expect(correctProductionEntry({ operationId: "processing-correction", targetEntryId: second.value.id, replacement: { ...second.value, targetProcessingDate: "2099-09-28" }, reason: "Correct target date" }, owner, localStorage).ok).toBe(true);
  synchronizeMeatProcessingTargets(localStorage);
  expect(allEvents().filter(item => item.sourceRoutineId === "meat-processing-target")).toEqual([expect.objectContaining({ id: event.id, startDate: "2099-09-28" })]);

});
