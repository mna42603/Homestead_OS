import { describe, expect, it } from "vitest";
import type { ClimateProfile } from "./climateProfile";
import type { GrowingArea } from "./growingAreaStorage";
import type { CropHealthObservation, CropPlan } from "./gardenDomain";
import { calculateGardenSchedule, environmentAdjustmentDays, makeCropPlan } from "./gardenScheduling";
import { gardenCatalog, findPlantByCommonName, attributionBundle, canRedistributeSource } from "./gardenCatalog";
import { rankCoverCrops, evaluateCoverCropPlan, type CoverCropPlan } from "./coverCropPlanner";
import { differentialDiagnosis, validateTreatmentPlan } from "./cropHealth";

const climate: ClimateProfile = {
  latitude: 36.48, longitude: -93.96, hardinessZone: "7b", zoneNumber: 7, zoneBand: "b",
  averageLastSpringFrost: "2026-04-10", averageFirstFallFrost: "2026-10-20",
  medianGrowingSeasonDays: 193, source: { provider: "test", description: "test" },
  calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {},
};
function area(id: string, typeId: string, attributes: Record<string, unknown> = {}): GrowingArea {
  return { id, homesteadId: "local", name: id, typeId, configurationSchemaVersion: 1, status: "active", dimensions: {}, quantity: 1, attributes, userOverrides: {}, createdAt: "2026-01-01", updatedAt: "2026-01-01" };
}
function plan(input: Partial<CropPlan> = {}) {
  return makeCropPlan({
    id: input.id ?? "plan-1", name: input.name ?? "Tomatoes", plantId: input.plantId ?? "plant_tomato",
    growingAreaId: input.growingAreaId ?? "open", plantingMethod: input.plantingMethod ?? "indoor_seed_start_transplant",
    targetDate: input.targetDate ?? "2026-05-01", seedStartAreaId: input.seedStartAreaId ?? "rack",
    seasonMode: input.seasonMode, harvestDeadline: input.harvestDeadline, daysToMaturity: input.daysToMaturity,
    combinedLeadDays: input.combinedLeadDays, successionIntervalDays: input.successionIntervalDays,
    successionCount: input.successionCount, successionEndDate: input.successionEndDate,
  });
}

describe("Garden scheduling", () => {
  it("does not create an indoor-start task for a direct-sow-only crop", () => {
    const result = calculateGardenSchedule(plan({ plantId: "plant_carrot", plantingMethod: "direct_sow" }), area("open", "in-ground-garden"), climate);
    expect(result.stages.some(stage => stage.kind === "start_indoors")).toBe(false);
    expect(result.stages.some(stage => stage.kind === "direct_sow")).toBe(true);
  });

  it("uses combined lead time without double counting component durations", () => {
    const result = calculateGardenSchedule(plan({ combinedLeadDays: 30 }), area("open", "in-ground-garden"), climate);
    expect(result.seedStartDate).toBe("2026-04-01");
    expect(result.stages[0].inputSnapshot.leadTimeBasis).toBe("combined");
    expect(result.stages[0].inputSnapshot.leadDays).toBe(30);
  });

  it("materially distinguishes open, protected, unheated, heated, and indoor areas", () => {
    const values = [
      environmentAdjustmentDays(area("a", "in-ground-garden")),
      environmentAdjustmentDays(area("b", "low-tunnel")),
      environmentAdjustmentDays(area("c", "freestanding-greenhouse")),
      environmentAdjustmentDays(area("d", "freestanding-greenhouse", { heated: true })),
      environmentAdjustmentDays(area("e", "indoor-growing-rack")),
    ];
    expect(values).toEqual([0, 14, 28, 56, 84]);
  });

  it("warns when greenhouse heat lacks an operational minimum", () => {
    const result = calculateGardenSchedule(plan(), area("heated", "freestanding-greenhouse", { heated: true }), climate);
    expect(result.warnings.some(warning => warning.includes("minimum temperature"))).toBe(true);
  });

  it("schedules fall planting backward from the harvest deadline", () => {
    const result = calculateGardenSchedule(plan({ seasonMode: "fall", harvestDeadline: "2026-10-01", daysToMaturity: 60 }), area("open", "in-ground-garden"), climate);
    expect(result.transplantDate).toBe("2026-07-21");
    expect(result.harvestDate).toBe("2026-10-01");
  });

  it("supports tropical mode without inventing missing frost dates", () => {
    const tropical = { ...climate, averageLastSpringFrost: "", averageFirstFallFrost: "" };
    const result = calculateGardenSchedule(plan({ seasonMode: "tropical" }), area("open", "in-ground-garden"), tropical);
    expect(result.warnings.some(warning => warning.toLowerCase().includes("frost is missing"))).toBe(false);
  });

  it("generates stable succession occurrence and deduplication IDs", () => {
    const cropPlan = plan({ successionIntervalDays: 14, successionCount: 3 });
    const first = calculateGardenSchedule(cropPlan, area("open", "in-ground-garden"), climate);
    const second = calculateGardenSchedule(cropPlan, area("open", "in-ground-garden"), climate);
    expect(new Set(first.stages.map(stage => stage.occurrenceId)).size).toBe(3);
    expect(first.stages.map(stage => stage.dedupKey)).toEqual(second.stages.map(stage => stage.dedupKey));
  });

  it("keeps recommendations separate from accepted output types", () => {
    const recommended = calculateGardenSchedule(plan(), area("open", "in-ground-garden"), climate);
    const accepted = calculateGardenSchedule({ ...plan(), state: "accepted" }, area("open", "in-ground-garden"), climate);
    expect(recommended.stages.every(stage => stage.outputType === "recommendation")).toBe(true);
    expect(accepted.stages.some(stage => stage.outputType === "actionable")).toBe(true);
  });
});

describe("Garden knowledge and safety", () => {
  it("resolves unique common names without treating common names as identity", () => {
    const match = findPlantByCommonName("tomato");
    expect(match.status).toBe("resolved");
    if (match.status === "resolved") expect(match.plant.taxon.scientific_name).toBe("Solanum lycopersicum");
  });

  it("ranks cover crops by goals and detects following-crop conflicts", () => {
    const ranked = rankCoverCrops(["nitrogen_fixation"]);
    expect(ranked[0].crop.id).toBe("cover_crimson_clover");
    const coverPlan: CoverCropPlan = { id: "cover-plan", growingAreaId: "open", coverCropId: "cover_cereal_rye", goals: ["soil_cover"], precedingHarvestDate: "2026-08-31", followingPlantingDate: "2026-09-20", plantingDate: "2026-09-01", terminationDate: "2026-09-10", minimumEstablishmentDays: 45, terminationMethod: "mowing", livestockUse: false, state: "recommended" };
    const evaluation = evaluateCoverCropPlan(coverPlan);
    expect(evaluation.warnings.some(warning => warning.includes("establishment days"))).toBe(true);
    expect(evaluation.warnings.some(warning => warning.includes("following crop"))).toBe(true);
  });

  it("keeps observations separate and returns a differential diagnosis", () => {
    const observation: CropHealthObservation = { id: "obs", growingAreaId: "open", cropPlanId: null, observedAt: "2026-07-18", inspectedCount: 12, affectedCount: 3, symptoms: ["curling", "honeydew"], signs: [], severity: "low", distribution: "edge", trend: "new", notes: "", photoDataUrls: [] };
    const candidates = differentialDiagnosis(observation);
    expect(candidates[0].threat.id).toBe("threat_aphids");
    expect(candidates[0].score).toBeGreaterThan(0);
  });

  it("never validates a pesticide treatment for an abiotic disorder", () => {
    const threat = gardenCatalog.threatById.get("threat_overwatering")!;
    const mitigation = gardenCatalog.mitigationById.get("mitigation_regulated_product_application")!;
    const result = validateTreatmentPlan({ id: "t", observationId: "o", diagnosisId: "d", mitigationId: mitigation.id, state: "recommended", productName: "Example", productRegistration: "123", labelVersion: "2026", jurisdiction: "US-AR", eligibility: "allowed", acceptedAt: null, completedAt: null, outcomeNotes: "" }, threat, mitigation);
    expect(result.valid).toBe(false);
    expect(result.errors.some(error => error.includes("abiotic"))).toBe(true);
  });

  it("blocks uncertain redistribution and generates attribution bundles", () => {
    expect(canRedistributeSource("fao_ecocrop")).toBe(false);
    const bundle = attributionBundle(["homestead_internal_garden_spec", "sare_cover_crops"]);
    expect(bundle).toHaveLength(2);
    expect(bundle[0]).toHaveProperty("license");
  });
});
