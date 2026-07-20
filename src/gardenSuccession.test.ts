import { describe, expect, it } from "vitest";
import { buildPlantingAreaChain, successorGuidance } from "./gardenSuccession";
import type { GardenPlan } from "./gardenRecords";

const plan = (id: string, cropId: string, start: string, end: string, predecessorPlanId: string | null = null, relation: GardenPlan["placementRelationship"] = "succession"): GardenPlan => ({ id, homesteadId: "home", growingAreaId: "bed", cropId, varietyId: null, propagationMethodId: "direct-sow", season: "spring", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Bed", placementRelationship: relation, quantity: 1, spacing: "", recommendationSnapshot: {}, recommendationRuleVersion: "v1", recommendationCatalogVersion: "v1", stages: [{ id: `${id}-start`, stageId: relation === "cover-crop" ? "sow-cover-crop" : "direct-sow", label: "Start", recommendedWindow: null, selectedDate: start, actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }, { id: `${id}-end`, stageId: relation === "cover-crop" ? "termination-completion" : "bed-release", label: "End", recommendedWindow: null, selectedDate: end, actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }], selectedAnchorStageId: relation === "cover-crop" ? "sow-cover-crop" : "direct-sow", shiftDays: 0, advisoryState: "supported", warnings: [], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId, acceptedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });

describe("planting-area succession chain", () => {
  it("shows cash, cover, and next cash crops chronologically with gaps and overlaps", () => {
    const first = plan("first", "tomato", "2027-05-01", "2027-08-20", null, "primary");
    const cover = plan("cover", "crimson-clover", "2027-08-20", "2028-03-25", "first", "cover-crop");
    const next = plan("next", "lettuce", "2028-03-20", "2028-05-20", "cover");
    const chain = buildPlantingAreaChain([next, first, cover]);
    expect(chain.map((item) => item.plan.id)).toEqual(["first", "cover", "next"]);
    expect(chain.map((item) => item.relationToPrevious)).toEqual(["first", "touching", "overlap"]);
    expect(chain[2].intervalDays).toBe(-5);
  });

  it("explains rotation and soil-health tradeoffs without a universal companion score", () => {
    const guidance = successorGuidance({ predecessor: plan("first", "tomato", "2027-05-01", "2027-08-20"), availableDays: 20, soilHealthGoals: ["nitrogen-fixation"] });
    expect(guidance.find((item) => item.id === "pepper")?.warnings.join(" ")).toMatch(/rotation diversity/i);
    expect(guidance.find((item) => item.id === "crimson-clover")?.benefits).toContain("nitrogen-fixation");
    expect(guidance.find((item) => item.id === "crimson-clover")?.warnings.join(" ")).toMatch(/shorter/i);
    expect(guidance.every((item) => !("score" in item))).toBe(true);
  });
});
