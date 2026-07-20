// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { addSpecimenObservation, archiveSpecimen, areaOccupancy, correctPlacement, createPlacement, createSpecimen, deleteGardenPlan, endPlacement, listGardenPlans, listPlacements, listSpecimens, mergePlacements, movePlacement, restoreSpecimen, saveGardenPlan, splitPlacement, updateSpecimen, type GardenPlan } from "./gardenRecords";

afterEach(() => localStorage.clear());

const placement = () => createPlacement({ id: "placement-1", homesteadId: "home", growingAreaId: "area-a", cropPlanId: "plan-1", cropId: "tomato", varietyId: null, quantity: 4, spacing: "18 in", scope: "row", scopeLabel: "Row 1", coordinates: null, plannedStartDate: "2026-05-10", plannedEndDate: "2026-09-15", actualStartDate: null, actualEndDate: null, status: "planned", relationship: "primary", relatedPlacementIds: [] });

describe("Garden placement and specimen authorities", () => {
  it("derives current occupancy and preserves move, correction, split, and end history", () => {
    placement();
    expect(areaOccupancy("area-a", "2026-06-01")).toHaveLength(1);
    movePlacement("placement-1", "area-b", "section", "North half");
    correctPlacement("placement-1", { spacing: "24 in" }, "Corrected after field measurement.");
    const children = splitPlacement("placement-1", [1, 3]);
    expect(children).toHaveLength(2);
    expect(listPlacements().find((item) => item.id === "placement-1")?.history.map((entry) => entry.action)).toEqual(["created", "moved", "corrected", "ended"]);
    expect(listPlacements("area-b")).toHaveLength(3);
    const merged = mergePlacements([children[0].id, children[1].id], "Combined section");
    expect(merged).toMatchObject({ quantity: 4, scopeLabel: "Combined section", relatedPlacementIds: [children[0].id, children[1].id] });
    endPlacement(merged.id, "removed", "2026-08-20");
    expect(listPlacements().find((item) => item.id === merged.id)).toMatchObject({ status: "removed", actualEndDate: "2026-08-20" });
  });

  it("keeps immutable specimen identity with editable tags, coordinate history, and observations", () => {
    const captured = { latitude: 41.1, longitude: -93.5, accuracyMeters: 5, source: "device" as const, capturedAt: "2026-05-10T12:00:00.000Z" };
    createSpecimen({ id: "tree-1", homesteadId: "home", tag: "Apple A-1", plantId: "apple", varietyId: null, rootstock: "M111", graft: "Liberty", source: "Local nursery", pollinationGroup: "2", acquisitionDate: "2026-05-01", plantingDate: "2026-05-10", growingAreaId: "orchard", placementId: null, locationLabel: "Row A, tree 1", coordinates: captured, status: "alive", predecessorSpecimenId: null, replacementSpecimenId: null });
    updateSpecimen("tree-1", { tag: "North Liberty", coordinates: { ...captured, latitude: 41.1001, source: "manual", capturedAt: "2026-05-11T12:00:00.000Z" } });
    addSpecimenObservation("tree-1", { kind: "measurement", date: "2026-06-01", value: "Height 48 inches", taskId: null, calendarEventId: null });
    const specimen = listSpecimens()[0];
    expect(specimen.id).toBe("tree-1");
    expect(specimen.tag).toBe("North Liberty");
    expect(specimen.coordinateHistory).toHaveLength(2);
    expect(specimen.observations[0]).toMatchObject({ kind: "measurement", date: "2026-06-01" });
    updateSpecimen("tree-1", { status: "damaged" });
    archiveSpecimen("tree-1");
    expect(listSpecimens()[0]).toMatchObject({ status: "archived", archivedAt: expect.any(String) });
    expect(listSpecimens()[0].statusHistory.map((entry) => entry.to)).toEqual(["alive", "damaged", "archived"]);
    restoreSpecimen("tree-1");
    expect(listSpecimens()[0]).toMatchObject({ status: "dormant", archivedAt: null });
  });

  it("stores recommendation, selected, and actual dates as distinct values", () => {
    const stamp = "2026-01-01T00:00:00.000Z";
    const plan: GardenPlan = { id: "plan-date-semantics", homesteadId: "home", growingAreaId: "area", cropId: "tomato", varietyId: null, propagationMethodId: "direct-sow", season: "fall", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "area", quantity: 1, spacing: "", recommendationSnapshot: {}, recommendationRuleVersion: "v1", recommendationCatalogVersion: "v1", stages: [{ id: "stage", stageId: "direct-sow", label: "Direct sow", recommendedWindow: { start: "2026-04-01", end: "2026-04-10" }, selectedDate: "2026-10-15", actualDate: "2026-10-17", enabled: true, taskId: null, scheduleId: null, calendarEventId: null }], selectedAnchorStageId: "direct-sow", shiftDays: 0, advisoryState: "high-risk", warnings: ["Frost risk"], alternatives: [], userProceedWithDates: true, manualOverrideStageIds: ["direct-sow"], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt: stamp, updatedAt: stamp };
    const saved = saveGardenPlan(plan);
    expect(saved.stages[0]).toMatchObject({ recommendedWindow: { start: "2026-04-01" }, selectedDate: "2026-10-15", actualDate: "2026-10-17" });
    deleteGardenPlan(saved.id);
    expect(listGardenPlans()).toHaveLength(0);
    saveGardenPlan({ ...plan, status: "accepted", acceptedAt: stamp });
    expect(() => deleteGardenPlan(plan.id)).toThrow(/linked field history/);
  });
});
