// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { activeFarmContextId } from "./contextModel";
import { addPlantingResult, addPlantingSource, createPlacement, listPlacements, loadGardenRecords, mergePlacements, saveCustomPlant, splitPlacement, voidPlantingResult, GARDEN_RECORDS_STORAGE_KEY } from "./gardenRecords";
import { comparePlantSuppliers } from "./plantComparison";
import { agricultureRegistry } from "./agricultureConfig";
import { plantCare, plantImages } from "./plantReference";
import type { PlantingResultInput, PlantingSourceInput } from "./plantLibraryTypes";

afterEach(() => localStorage.clear());
const source = (name = "Seed Cooperative"): PlantingSourceInput => ({ supplierId: "", supplierName: name, sourceKind: "seed", lot: "2026-A", product: "Untreated", acquiredOn: "2026-04-01", variety: "Cherokee Purple", notes: "", reason: "Initial record" });
function planting(id = "p1", cropId = "tomato", quantity = 4, farm = activeFarmContextId()) {
  return createPlacement({ id, homesteadId: farm, growingAreaId: "bed1", cropPlanId: null, cropId, varietyId: null, quantity, spacing: "24 in", scope: "row", scopeLabel: "North row", coordinates: null, plannedStartDate: "2026-05-01", plannedEndDate: null, actualStartDate: "2026-05-01", actualEndDate: null, status: "active", relationship: "primary", relatedPlacementIds: [] });
}
const harvest = (amount: number | null = 10, unit: "kg" | "lb" | "count" = "kg"): PlantingResultInput => ({ date: "2026-08-01", kind: "harvest", amount, unit, attempted: null, notes: "Marketable fruit" });
function result(id = "p1", input = harvest()) { return addPlantingResult(id, input, listPlacements().find((p) => p.id === id)!.sourceHistory!.at(-1)!.id); }

describe("plant library and per-planting evidence", () => {
  it("preserves legacy records and custom additions through ordinary Garden writes", () => {
    const initial = planting();
    const plant = saveCustomPlant({ name: "Family squash", scientificName: "", variety: "Grandma's", lifecycle: "annual", growingNotes: "Saved from 2025." });
    planting("p2", plant.id);
    const edited = saveCustomPlant({ ...plant, name: "Family winter squash" }, plant.id);
    expect(edited.revision).toBe(2);
    expect(edited.history.map((v) => v.name)).toEqual(["Family squash", "Family winter squash"]);
    expect(loadGardenRecords().placements[0]).toEqual(initial);
    expect(loadGardenRecords().customPlants?.[0].id).toBe(plant.id);
  });
  it("retains plant and supplier snapshots across later revisions and seasons", () => {
    const plant = saveCustomPlant({ name: "Family squash", scientificName: "", variety: "", lifecycle: "annual", growingNotes: "" });
    planting("p1", plant.id); addPlantingSource("p1", source(), 0); result();
    const original = listPlacements()[0].sourceHistory![0];
    saveCustomPlant({ ...plant, name: "Renamed squash" }, plant.id);
    addPlantingSource("p1", { ...source("Nursery B"), reason: "Corrected packet attribution" }, 1);
    planting("p2", plant.id); addPlantingSource("p2", source("Nursery B"), 0);
    const p = listPlacements()[0];
    expect(p.sourceHistory?.[0]).toEqual(original);
    expect(p.results?.[0].sourceRevisionId).toBe(original.id);
    expect(original.plantName).toBe("Family squash");
    expect(comparePlantSuppliers(listPlacements()).find((row) => row.supplierName === "Seed Cooperative")?.harvestKg).toBe(10);
  });
  it("normalizes pounds but keeps counts and missing evidence distinct from measured zero", () => {
    for (const id of ["p1", "p2", "p3"]) { planting(id); addPlantingSource(id, source(), 0); }
    result("p1", harvest(10, "lb")); result("p1", harvest(8, "count")); result("p2", harvest(0));
    const rows = comparePlantSuppliers(listPlacements());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ trials: 3, measuredTrials: 2, harvestCount: 8 });
    expect(rows[0].harvestKg).toBeCloseTo(4.5359237);
    expect(rows[0].kgPerPlant).toBeCloseTo(4.5359237 / 8);
  });
  it("reports no harvest data as unknown and records pooled germination samples and issues", () => {
    planting(); addPlantingSource("p1", source(), 0);
    result("p1", { ...harvest(8, "count"), kind: "germination", attempted: 10 });
    result("p1", { ...harvest(1, "count"), kind: "germination", attempted: 2 });
    result("p1", { ...harvest(null), kind: "issue", notes: "Observed leaf spots; cause unknown" });
    expect(comparePlantSuppliers(listPlacements())[0]).toMatchObject({ harvestKg: null, harvestCount: null, kgPerPlant: null, tested: 12, germinated: 9, issueTrials: 1, issueCount: 1 });
  });
  it("rejects impossible results, stale source edits, and stale result attribution", () => {
    planting(); addPlantingSource("p1", source(), 0);
    expect(() => result("p1", harvest(-2))).toThrow(/nonnegative/);
    expect(() => result("p1", harvest(null))).toThrow(/nonnegative/);
    expect(() => result("p1", { ...harvest(), date: "2026-02-30" })).toThrow(/valid result date/);
    expect(() => result("p1", { ...harvest(), date: "2026-04-30" })).toThrow(/after planting/);
    expect(() => result("p1", { ...harvest(11), kind: "germination", attempted: 10 })).toThrow(/number tested/);
    expect(() => result("p1", harvest(1.2, "count"))).toThrow(/whole number/);
    expect(() => addPlantingSource("p1", source(), 0)).toThrow(/source changed/);
    expect(() => addPlantingResult("p1", harvest(), "stale-source")).toThrow(/current planting source/);
  });
  it("voids incorrect measurements without erasing the original or its supplier", () => {
    planting(); addPlantingSource("p1", source(), 0); result();
    const original = listPlacements()[0].results![0];
    voidPlantingResult("p1", original.id, "Used pounds, not kilograms");
    result("p1", harvest(10, "lb"));
    expect(listPlacements()[0].results![0]).toMatchObject({ ...original, voidReason: "Used pounds, not kilograms" });
    expect(comparePlantSuppliers(listPlacements())[0].harvestKg).toBeCloseTo(4.5359237);
  });
  it("prevents cross-farm source writes and custom edits", () => {
    planting("other", "tomato", 4, "farm:other");
    expect(() => addPlantingSource("other", source(), 0)).toThrow(/homestead/);
    expect(() => saveCustomPlant({ name: "Plant", scientificName: "", variety: "", lifecycle: "unknown", growingNotes: "" }, "other")).toThrow(/homestead/);
  });
  it("does not lose or double count supplier trials through splitting or merging", () => {
    planting(); planting("p2"); addPlantingSource("p1", source(), 0);
    expect(() => splitPlacement("p1", [2, 2])).toThrow(/source history/);
    expect(() => mergePlacements(["p1", "p2"], "Combined")).toThrow(/source history/);
    expect(listPlacements().every((p) => p.status === "active")).toBe(true);
  });
  it("loads older Garden documents without inventing source or plant history", () => {
    localStorage.setItem(GARDEN_RECORDS_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, placements: [], plans: [], specimens: [] }));
    expect(loadGardenRecords()).toEqual({ schemaVersion: 2, placements: [], plans: [], specimens: [], riskObservations: [], mitigationPlans: [] });
  });
  it("supplies a locally bundled, attributed, openly licensed photo and care reference for every catalog plant", () => {
    for (const plant of agricultureRegistry.plants) {
      const photo = plantImages[plant.id];
      expect(photo.src).toBe(`./plant-images/${plant.id}.webp`);
      expect(photo.creator.length).toBeGreaterThan(0);
      expect(photo.licenseUrl).toMatch(/^https?:\/\/creativecommons.org\/(licenses\/(by|by-sa)\/|publicdomain\/(mark|zero)\/)/);
      expect(photo.license).not.toMatch(/NC|ND/);
      expect(photo.sourceUrl).toMatch(/^https:\/\/plants.ces.ncsu.edu\/plants\//);
      expect(plantCare[plant.id].growing.length).toBeGreaterThan(20);
    }
  });
});
