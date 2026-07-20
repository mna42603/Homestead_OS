// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { agricultureRegistry, type CoverCropDefinition } from "./agricultureConfig";
import { allEvents } from "./eventRepository";
import { commitGardenPlan, recordActualGardenDate } from "./gardenCommitment";
import { buildCoverCropLifecycle } from "./gardenCoverCrop";
import { applyGardenPlanRecalculation, previewGardenPlanRecalculation } from "./gardenRecalculation";
import { listGardenPlans, listPlacements, saveGardenPlan, type GardenPlan } from "./gardenRecords";
import { calculateCoverCropTiming, type EnvironmentContext } from "./gardenTiming";
import { loadSchedule } from "./scheduling";
import { listTasks } from "./taskRepository";
import type { ClimateProfile } from "./climateProfile";

afterEach(() => localStorage.clear());
const environment: EnvironmentContext = { kind: "open", name: "Open ground", artificialLighting: false };
const climate: ClimateProfile = { latitude: 41, longitude: -93, hemisphere: "north", hardinessZone: "5b", zoneNumber: 5, zoneBand: "b", averageLastSpringFrost: "2027-04-15", averageFirstFallFrost: "2026-10-15", medianGrowingSeasonDays: 180, climateFramework: { id: "usda-2023", label: "USDA 2023" }, source: { provider: "test", description: "fixture" }, calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {} };
const cover = (id: string) => agricultureRegistry.coverCropById.get(id)!;

function acceptedCoverPlan() {
  const component = cover("crimson-clover"), strategy = { type: "before-next-crop" as const, method: "mechanical" as const, leadDays: [14, 21] as [number, number] };
  const timing = calculateCoverCropTiming({ components: [component], climate, environment, selectedPlantingDate: "2026-09-10", observedEmergenceDate: "2026-09-25", nextCropDate: "2027-04-20", terminationStrategy: strategy });
  const built = buildCoverCropLifecycle({ components: [component], timing, terminationStrategy: strategy, selectedSowingDate: "2026-09-10", predecessorPlanId: "cash-before", nextCropPlanId: "cash-after", nextCropDate: "2027-04-20" });
  const stamp = "2026-07-20T00:00:00.000Z";
  return { id: "cover-acceptance", homesteadId: "home", growingAreaId: "bed", cropId: component.id, varietyId: null, propagationMethodId: "direct-sow", season: "fall", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Bed", quantity: 1, spacing: "broadcast", placementRelationship: "cover-crop", recommendationSnapshot: { timing: timing.inputSnapshot }, recommendationRuleVersion: timing.ruleVersion, recommendationCatalogVersion: timing.catalogVersion, stages: built.stages, selectedAnchorStageId: "sow-cover-crop", shiftDays: 0, advisoryState: "conditional", warnings: timing.warnings.map((item) => item.message), alternatives: [], userProceedWithDates: false, manualOverrideStageIds: ["terminate-cover-crop"], companionPlanIds: [], predecessorPlanId: "cash-before", successionOccurrenceId: "garden-succession:cover-acceptance", coverCropLifecycle: built.lifecycle, acceptedAt: null, createdAt: stamp, updatedAt: stamp } satisfies GardenPlan;
}

describe("Garden epic cover-crop acceptance", () => {
  it("keeps recommendation, selection, prediction, observation, and actual completion separately queryable", () => {
    saveGardenPlan(acceptedCoverPlan());
    recordActualGardenDate("cover-acceptance", "sow-cover-crop", "2026-09-15");
    recordActualGardenDate("cover-acceptance", "termination-completion", "2027-04-02");
    const before = listGardenPlans()[0], sow = before.stages.find((item) => item.stageId === "sow-cover-crop")!, emergence = before.stages.find((item) => item.stageId === "emergence-check")!, completion = before.stages.find((item) => item.stageId === "termination-completion")!;
    expect(sow).toMatchObject({ recommendedWindow: expect.any(Object), selectedDate: "2026-09-10", actualDate: "2026-09-15" });
    expect(emergence).toMatchObject({ recommendedWindow: expect.any(Object), actualDate: "2026-09-25" });
    expect(completion).toMatchObject({ recommendedWindow: expect.any(Object), actualDate: "2027-04-02" });
    commitGardenPlan("cover-acceptance"); commitGardenPlan("cover-acceptance");
    expect(new Set(listTasks().map((item) => item.dedupKey)).size).toBe(listTasks().length);
    expect(new Set(allEvents().map((item) => item.dedupKey)).size).toBe(allEvents().length);
    expect(new Set(loadSchedule().map((item) => item.id)).size).toBe(loadSchedule().length);
    expect(listPlacements("bed")).toHaveLength(1);
  });

  it("preserves actual and manual dates when the next crop changes, while recalculating untouched future work once", () => {
    saveGardenPlan(acceptedCoverPlan()); commitGardenPlan("cover-acceptance");
    recordActualGardenDate("cover-acceptance", "sow-cover-crop", "2026-09-15"); recordActualGardenDate("cover-acceptance", "termination-completion", "2027-04-02");
    const current = listGardenPlans()[0], proposals = current.stages.map((stage) => ({ stageId: stage.stageId, selectedDate: stage.stageId === "prepare-following-crop" ? "2027-04-27" : stage.selectedDate, recommendedWindow: stage.stageId === "prepare-following-crop" ? { start: "2027-04-27", end: "2027-04-27" } : stage.recommendedWindow, enabled: stage.enabled }));
    const preview = previewGardenPlanRecalculation(current, proposals, "The next crop moved one week later.", "2026-07-20");
    applyGardenPlanRecalculation(preview, proposals); applyGardenPlanRecalculation(preview, proposals);
    const updated = listGardenPlans()[0];
    expect(updated.stages.find((item) => item.stageId === "sow-cover-crop")).toMatchObject({ selectedDate: "2026-09-10", actualDate: "2026-09-15" });
    expect(updated.stages.find((item) => item.stageId === "terminate-cover-crop")?.selectedDate).toBe(current.stages.find((item) => item.stageId === "terminate-cover-crop")?.selectedDate);
    expect(updated.stages.find((item) => item.stageId === "termination-completion")?.actualDate).toBe("2027-04-02");
    expect(updated.stages.find((item) => item.stageId === "prepare-following-crop")?.selectedDate).toBe("2027-04-27");
    expect(new Set(listTasks().map((item) => item.id)).size).toBe(listTasks().length);
    expect(new Set(allEvents().map((item) => item.id)).size).toBe(allEvents().length);
  });

  it("keeps relative predecessor dates explicit for early, late, zero-offset, delayed, and unresolved cases", () => {
    const base = { components: [cover("crimson-clover")], climate, environment, nextCropDate: "2027-04-20", terminationStrategy: { type: "planting-green" as const } };
    const zero = calculateCoverCropTiming({ ...base, predecessor: { relationshipSelected: true, plannedEndDate: "2026-08-20", offsetDays: 0 } });
    const delayed = calculateCoverCropTiming({ ...base, predecessor: { relationshipSelected: true, plannedEndDate: "2026-08-20", offsetDays: 7 } });
    const late = calculateCoverCropTiming({ ...base, predecessor: { relationshipSelected: true, plannedEndDate: "2026-08-20", actualReleaseDate: "2026-09-01", offsetDays: 7 } });
    const early = calculateCoverCropTiming({ ...base, predecessor: { relationshipSelected: true, plannedEndDate: "2026-08-20", actualReleaseDate: "2026-08-10", offsetDays: 0 } });
    const unresolved = calculateCoverCropTiming({ ...base, predecessor: { relationshipSelected: true, offsetDays: 0 } });
    expect(zero.recommendedSowingWindow).toEqual({ start: "2026-08-20", end: "2026-08-20" });
    expect(delayed.recommendedSowingWindow).toEqual({ start: "2026-08-27", end: "2026-08-27" });
    expect(late.recommendedSowingWindow).toEqual({ start: "2026-09-08", end: "2026-09-08" });
    expect(early.recommendedSowingWindow).toBeNull(); expect(early.warnings.map((item) => item.code)).toContain("anchor-outside-season");
    expect(unresolved.recommendedSowingWindow).toBeNull(); expect(unresolved.warnings.map((item) => item.code)).toContain("unresolved-predecessor");
  });

  it("identifies separate mixture constraints instead of averaging them", () => {
    const plantingLimiter: CoverCropDefinition = { ...cover("crimson-clover"), id: "planting-limiter", name: "Planting limiter", sowingLeadBeforeFirstFrostDays: [20, 35] };
    const terminationLimiter: CoverCropDefinition = { ...cover("cereal-rye"), id: "termination-limiter", name: "Termination limiter", sowingLeadBeforeFirstFrostDays: [30, 45], terminationMethods: ["chemical", "planting-green"] };
    const result = calculateCoverCropTiming({ components: [plantingLimiter, terminationLimiter], climate, environment, nextCropDate: "2027-04-20", terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] } });
    expect(result.limitingComponents).toContain("Planting limiter");
    expect(result.warnings.find((item) => item.code === "termination-method-conflict")?.message).toContain("Termination limiter");
    expect(result.recommendedTerminationWindow).toEqual({ start: "2027-03-30", end: "2027-04-06" });
  });
});
