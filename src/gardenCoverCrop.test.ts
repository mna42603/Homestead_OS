// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { agricultureRegistry } from "./agricultureConfig";
import { buildCoverCropLifecycle } from "./gardenCoverCrop";
import { calculateCoverCropTiming, type EnvironmentContext } from "./gardenTiming";
import { listGardenPlans, recordCoverCropFieldState, saveGardenPlan, type GardenPlan } from "./gardenRecords";
import type { ClimateProfile } from "./climateProfile";

afterEach(() => localStorage.clear());
const environment: EnvironmentContext = { kind: "open", name: "Open ground", artificialLighting: false };
const climate: ClimateProfile = { latitude: 41, longitude: -93, hemisphere: "north", hardinessZone: "5b", zoneNumber: 5, zoneBand: "b", averageLastSpringFrost: "2027-04-15", averageFirstFallFrost: "2026-10-15", medianGrowingSeasonDays: 180, climateFramework: { id: "usda-2023", label: "USDA 2023" }, source: { provider: "test", description: "fixture" }, calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {} };
const cover = (id: string) => agricultureRegistry.coverCropById.get(id)!;

describe("cover-crop lifecycle", () => {
  it("represents an overwintering crop through termination and readiness as distinct stages", () => {
    const strategy = { type: "before-next-crop" as const, method: "mechanical" as const, leadDays: [14, 21] as [number, number] };
    const timing = calculateCoverCropTiming({ components: [cover("cereal-rye")], climate, environment, selectedPlantingDate: "2026-09-10", nextCropDate: "2027-04-20", terminationStrategy: strategy });
    const result = buildCoverCropLifecycle({ components: [cover("cereal-rye")], timing, terminationStrategy: strategy, nextCropDate: "2027-04-20" });
    expect(result.stages.map((item) => item.stageId)).toEqual(expect.arrayContaining(["sow-cover-crop", "emergence-check", "winter-survival", "terminate-cover-crop", "termination-completion", "termination-verification", "prepare-following-crop"]));
    expect(result.lifecycle).toMatchObject({ winterState: "pending", terminationMethod: "mechanical", nextCropStrategy: "preplant-interval", separationDays: 14 });
  });

  it("models intentional winter kill without fabricating manual termination work", () => {
    const strategy = { type: "winter-kill" as const };
    const component = cover("buckwheat"), timing = calculateCoverCropTiming({ components: [component], climate, environment, selectedPlantingDate: "2026-09-01", terminationStrategy: strategy });
    const result = buildCoverCropLifecycle({ components: [component], timing, terminationStrategy: strategy });
    expect(result.stages.find((item) => item.stageId === "winter-survival")).toMatchObject({ enabled: true, outputType: "informational" });
    expect(result.stages.find((item) => item.stageId === "terminate-cover-crop")).toMatchObject({ enabled: false, selectedDate: null });
  });

  it("stores soil-health goals and idempotent field verification separately from predictions", () => {
    const strategy = { type: "planting-green" as const }, component = cover("crimson-clover");
    const timing = calculateCoverCropTiming({ components: [component], climate, environment, selectedPlantingDate: "2026-09-01", nextCropDate: "2027-04-20", terminationStrategy: strategy });
    const built = buildCoverCropLifecycle({ components: [component], timing, terminationStrategy: strategy, nextCropDate: "2027-04-20" });
    const stamp = "2026-01-01T00:00:00.000Z";
    const plan = { id: "cover", homesteadId: "home", growingAreaId: "bed", cropId: component.id, varietyId: null, propagationMethodId: "direct-sow", season: "fall", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Bed", quantity: 1, spacing: "broadcast", recommendationSnapshot: {}, recommendationRuleVersion: "v1", recommendationCatalogVersion: "v1", stages: built.stages, selectedAnchorStageId: "sow-cover-crop", shiftDays: 0, advisoryState: "conditional", warnings: [], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, coverCropLifecycle: built.lifecycle, acceptedAt: null, createdAt: stamp, updatedAt: stamp } satisfies GardenPlan;
    saveGardenPlan(plan); recordCoverCropFieldState("cover", { emergenceCondition: "Even stand", terminationEffective: true, followingCropReady: true }); recordCoverCropFieldState("cover", { terminationEffective: true });
    expect(listGardenPlans()[0].coverCropLifecycle).toMatchObject({ soilHealthGoals: expect.arrayContaining(["nitrogen-fixation"]), emergenceCondition: "Even stand", terminationEffective: true, followingCropReady: true });
  });
});
