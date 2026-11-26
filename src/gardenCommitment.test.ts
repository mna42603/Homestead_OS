// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { allEvents } from "./eventRepository";
import { commitGardenPlan, recordActualGardenDate } from "./gardenCommitment";
import { listGardenPlans, listPlacements, listSpecimens, saveGardenPlan, type GardenPlan } from "./gardenRecords";
import { listTasks } from "./taskRepository";
import { completeTaskOccurrence } from "./taskOperations";
import { agricultureRegistry } from "./agricultureConfig";
import { calculateCoverCropTiming } from "./gardenTiming";

afterEach(() => localStorage.clear());
const plan = (overrides: Partial<GardenPlan> = {}): GardenPlan => ({ id: "plan-commit", homesteadId: "home", growingAreaId: "area-1", cropId: "blueberry", varietyId: "blueberry-generic-highbush", propagationMethodId: "perennial-establishment", season: "spring", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: true, placementScope: "point", placementLabel: "Orchard row A", placementCoordinates: { latitude: 41.58, longitude: -93.62, accuracyMeters: null, source: "map", capturedAt: "2026-01-01T00:00:00.000Z" }, quantity: 2, spacing: "6 ft", recommendationSnapshot: { inputs: "original" }, recommendationRuleVersion: "timing-v1", recommendationCatalogVersion: "catalog-v1", stages: [{ id: "plant-stage", stageId: "transplant", label: "Plant blueberry", recommendedWindow: { start: "2026-04-01", end: "2026-04-20" }, selectedDate: "2026-04-12", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }, { id: "harvest-stage", stageId: "harvest", label: "Expected harvest", recommendedWindow: { start: "2027-06-01", end: "2027-07-01" }, selectedDate: "2027-06-15", actualDate: null, enabled: false, taskId: null, scheduleId: null, calendarEventId: null }], selectedAnchorStageId: "transplant", shiftDays: 0, advisoryState: "conditional", warnings: ["Establishment depends on field conditions."], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", ...overrides });

describe("Garden plan commitment", () => {
  it("creates Calendar-only information without inventing an actionable Task", () => {
    saveGardenPlan(plan({ stages: [{ id: "harvest-prediction", stageId: "harvest", label: "Expected harvest", recommendedWindow: { start: "2027-06-01", end: "2027-07-01" }, selectedDate: "2027-06-15", actualDate: null, enabled: true, outputType: "informational", taskId: null, scheduleId: null, calendarEventId: null }] }));
    const result = commitGardenPlan("plan-commit");
    expect(result.created).toMatchObject({ tasks: 0, events: 1 });
    expect(listGardenPlans()[0].stages[0]).toMatchObject({ taskId: null, scheduleId: null });
    expect(allEvents()[0]).toMatchObject({ outputType: "informational", linkedTaskIds: [] });
  });
  it("creates one idempotent placement, specimen set, Task, schedule, and Calendar event", () => {
    saveGardenPlan(plan());
    const first = commitGardenPlan("plan-commit"), second = commitGardenPlan("plan-commit");
    expect(first.created).toMatchObject({ placement: true, specimens: 2, tasks: 1, events: 1 });
    expect(second.reused).toMatchObject({ placement: true, specimens: 2, tasks: 1, events: 1 });
    expect(listPlacements()).toHaveLength(1); expect(listSpecimens()).toHaveLength(2); expect(listTasks()).toHaveLength(1); expect(allEvents()).toHaveLength(1);
    expect(listTasks()[0].description).toContain("Planned for 2026-04-12");
    expect(listTasks()[0].workInstructions).toBe("Plant blueberry: Blueberry in Orchard row A. Planned for 2026-04-12.");
    expect(listTasks()[0].workInstructions).not.toContain("plan-commit");

    expect(allEvents()[0]).toMatchObject({ startDate: "2026-04-12", source: "garden" });
    expect(listPlacements()[0].coordinates).toMatchObject({ source: "map", latitude: 41.58 });
    expect(listSpecimens().every((item) => item.coordinates?.source === "map" && item.coordinateHistory.length === 1)).toBe(true);
  });

  it("keeps the accepted selection fixed when guidance changes and records actual field dates separately", () => {
    saveGardenPlan(plan()); commitGardenPlan("plan-commit");
    const accepted = listGardenPlans()[0];
    saveGardenPlan({ ...accepted, recommendationSnapshot: { inputs: "recalculated" }, stages: accepted.stages.map((stage) => ({ ...stage, recommendedWindow: stage.stageId === "transplant" ? { start: "2026-04-20", end: "2026-05-01" } : stage.recommendedWindow })) });
    recordActualGardenDate("plan-commit", "transplant", "2026-04-14");
    const current = listGardenPlans()[0].stages[0];
    expect(current.recommendedWindow?.start).toBe("2026-04-20"); expect(current.selectedDate).toBe("2026-04-12"); expect(current.actualDate).toBe("2026-04-14");
    expect(listTasks()[0].dueDate).toBe("2026-04-12");
  });

  it("allows an explicitly confirmed high-risk hard-date plan", () => {
    saveGardenPlan(plan({ id: "late-tomato", cropId: "tomato", varietyId: "tomato-generic-garden", trackIndividualSpecimens: false, advisoryState: "high-risk", userProceedWithDates: true, warnings: ["Late-fall frost exposure is likely."], stages: [{ id: "late-stage", stageId: "transplant", label: "Transplant tomato", recommendedWindow: { start: "2026-05-10", end: "2026-05-25" }, selectedDate: "2026-11-15", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }] }));
    expect(() => commitGardenPlan("late-tomato")).not.toThrow();
    expect(listTasks()[0].dueDate).toBe("2026-11-15");
    expect(listGardenPlans()[0]).toMatchObject({ advisoryState: "high-risk", userProceedWithDates: true });
  });

  it("records Task completion as an actual local field date without rewriting the selected date", () => {
    saveGardenPlan(plan()); commitGardenPlan("plan-commit");
    const owner = { id: "owner", accountId: "owner", displayName: "Owner", color: "#123", type: "owner" as const, active: true, updatedAt: new Date().toISOString(), inactiveLabel: "Owner" };
    const result = completeTaskOccurrence(listTasks()[0].id, { actorId: owner.id, participants: [owner], surface: "tasks" });
    expect(result.ok).toBe(true);
    const now = new Date(), expectedLocalDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const stage = listGardenPlans()[0].stages[0];
    expect(stage.selectedDate).toBe("2026-04-12"); expect(stage.actualDate).toBe(expectedLocalDate);
  });

  it("upgrades a legacy three-stage cover plan into the explicit lifecycle before commitment", () => {
    const component = agricultureRegistry.coverCropById.get("buckwheat")!;
    const climate = { latitude: 41, longitude: -93, hemisphere: "north" as const, hardinessZone: "5b", zoneNumber: 5, zoneBand: "b", averageLastSpringFrost: "2027-04-15", averageFirstFallFrost: "2026-10-15", medianGrowingSeasonDays: 180, climateFramework: { id: "usda-2023" as const, label: "USDA 2023" }, source: { provider: "test", description: "fixture" }, calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {} };
    const environment = { kind: "open" as const, name: "Open ground", artificialLighting: false }, terminationStrategy = { type: "winter-kill" as const };
    const timing = calculateCoverCropTiming({ components: [component], climate, environment, selectedPlantingDate: "2026-09-01", terminationStrategy });
    saveGardenPlan(plan({ id: "legacy-cover", cropId: component.id, varietyId: null, trackIndividualSpecimens: false, placementRelationship: "cover-crop", recommendationSnapshot: { timing: timing.inputSnapshot }, stages: [{ id: "legacy-sow", stageId: "sow-cover-crop", label: "Sow buckwheat", recommendedWindow: timing.recommendedSowingWindow, selectedDate: "2026-09-01", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }] }));
    commitGardenPlan("legacy-cover");
    const accepted = listGardenPlans()[0];
    expect(accepted.coverCropLifecycle).toMatchObject({ componentIds: ["buckwheat"], terminationMethod: "winter-kill" });
    expect(accepted.stages.find((stage) => stage.stageId === "terminate-cover-crop")).toMatchObject({ enabled: false, selectedDate: null });
    expect(accepted.stages.map((stage) => stage.stageId)).toContain("termination-verification");
  });
});
