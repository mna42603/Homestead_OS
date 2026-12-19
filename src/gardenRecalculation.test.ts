// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { allEvents } from "./eventRepository";
import { commitGardenPlan } from "./gardenCommitment";
import { applyGardenPlanRecalculation, cancelGardenPlanRecalculation, previewGardenPlanRecalculation } from "./gardenRecalculation";
import { listGardenPlans, saveGardenPlan, type GardenPlan } from "./gardenRecords";
import { listTasks, updateTask } from "./taskRepository";

afterEach(() => localStorage.clear());
const basePlan = (): GardenPlan => ({ id: "succession-plan", homesteadId: "home", growingAreaId: "bed", cropId: "lettuce", varietyId: null, propagationMethodId: "direct-sow", season: "fall", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "section", placementLabel: "North half", quantity: 10, spacing: "10 in", recommendationSnapshot: {}, recommendationRuleVersion: "v1", recommendationCatalogVersion: "v1", stages: [
  { id: "sow", stageId: "direct-sow", label: "Direct sow", recommendedWindow: { start: "2027-03-01", end: "2027-03-10" }, selectedDate: "2027-03-05", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null },
  { id: "harvest", stageId: "harvest", label: "Expected harvest", recommendedWindow: { start: "2027-05-01", end: "2027-05-10" }, selectedDate: "2027-05-05", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null },
], selectedAnchorStageId: "direct-sow", shiftDays: 0, advisoryState: "supported", warnings: [], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });

describe("future-only Garden recalculation", () => {
  it("previews and explicitly applies untouched future changes through existing Task and Calendar records", () => {
    saveGardenPlan(basePlan()); commitGardenPlan("succession-plan");
    const accepted = listGardenPlans()[0];
    const proposals = accepted.stages.map((stage) => ({ stageId: stage.stageId, selectedDate: stage.stageId === "direct-sow" ? "2027-03-12" : stage.selectedDate, recommendedWindow: stage.recommendedWindow, enabled: stage.enabled }));
    const preview = previewGardenPlanRecalculation(accepted, proposals, "Climate inputs changed.", "2026-07-19");
    expect(listGardenPlans()[0].stages[0].selectedDate).toBe("2027-03-05");
    applyGardenPlanRecalculation(preview, proposals);
    expect(listGardenPlans()[0].stages[0].selectedDate).toBe("2027-03-12");
    expect(listTasks().find((item) => item.sourceRoutineId === "direct-sow")?.dueDate).toBe("2027-03-12");
    expect(allEvents().find((item) => item.sourceStageId === "direct-sow")?.startDate).toBe("2027-03-12");
    expect(listGardenPlans()[0].recalculationHistory).toHaveLength(1);
  });

  it("preserves manual, actual, completed, and user-overridden dates and records cancellation", () => {
    saveGardenPlan({ ...basePlan(), manualOverrideStageIds: ["direct-sow"] }); commitGardenPlan("succession-plan");
    const accepted = listGardenPlans()[0], harvest = accepted.stages.find((item) => item.stageId === "harvest")!;
    if (harvest.taskId) updateTask(harvest.taskId, { userOverriddenFields: ["dueDate"] });
    const proposals = accepted.stages.map((stage) => ({ stageId: stage.stageId, selectedDate: stage.stageId === "direct-sow" ? "2027-03-12" : "2027-05-12", recommendedWindow: stage.recommendedWindow, enabled: stage.enabled }));
    const preview = previewGardenPlanRecalculation(listGardenPlans()[0], proposals, "Upstream crop ended late.", "2026-07-19");
    expect(preview.changes.every((item) => item.locked)).toBe(true);
    cancelGardenPlanRecalculation(preview);
    expect(listGardenPlans()[0].stages.map((item) => item.selectedDate)).toEqual(["2027-03-05", "2027-05-05"]);
    expect(listGardenPlans()[0].recalculationHistory?.[0].decision).toBe("cancelled");
  });

  it("archives obsolete untouched future work without deleting history or creating duplicates", () => {
    saveGardenPlan(basePlan()); commitGardenPlan("succession-plan");
    const accepted = listGardenPlans()[0], proposals = accepted.stages.map((stage) => ({ stageId: stage.stageId, selectedDate: stage.selectedDate, recommendedWindow: stage.recommendedWindow, enabled: stage.stageId !== "harvest" }));
    const preview = previewGardenPlanRecalculation(accepted, proposals, "The harvest reminder is no longer part of this future recommendation.", "2026-07-19");
    applyGardenPlanRecalculation(preview, proposals); applyGardenPlanRecalculation(preview, proposals);
    expect(listGardenPlans()[0].stages.find((item) => item.stageId === "harvest")?.enabled).toBe(false);
    expect(listTasks({ archived: true }).filter((item) => item.sourceRoutineId === "harvest")).toHaveLength(1);
    expect(allEvents().filter((item) => item.sourceStageId === "harvest" && item.archived)).toHaveLength(1);
    expect(listTasks()).toHaveLength(2);
    expect(allEvents()).toHaveLength(2);
  });

  it("refreshes guidance around a locked user date without moving that date", () => {
    const plan: GardenPlan = { ...basePlan(), manualOverrideStageIds: ["direct-sow"] };
    const proposals = plan.stages.map((stage) => ({ stageId: stage.stageId, selectedDate: stage.selectedDate, recommendedWindow: stage.stageId === "direct-sow" ? { start: "2027-03-08", end: "2027-03-18" } : stage.recommendedWindow, enabled: stage.enabled }));
    saveGardenPlan(plan);
    const preview = previewGardenPlanRecalculation(plan, proposals, "Climate guidance changed.", "2026-07-19");
    expect(preview.changes[0]).toMatchObject({ action: "refresh-guidance", locked: false, from: "2027-03-05", to: "2027-03-05" });
    applyGardenPlanRecalculation(preview, proposals);
    expect(listGardenPlans()[0].stages[0]).toMatchObject({ selectedDate: "2027-03-05", recommendedWindow: { start: "2027-03-08", end: "2027-03-18" } });
  });
});

it("requires another preview if work completes while a change is being reviewed", () => {
  saveGardenPlan(basePlan()); commitGardenPlan("succession-plan");
  const accepted = listGardenPlans()[0];
  const proposals = accepted.stages.map(stage => ({ ...stage, selectedDate: "2027-06-01" }));
  const preview = previewGardenPlanRecalculation(accepted, proposals, "Weather delay");
  updateTask(accepted.stages[0].taskId!, { done: true });
  expect(() => applyGardenPlanRecalculation(preview, proposals)).toThrow("Preview again");
  expect(listGardenPlans()[0].stages[0].selectedDate).toBe("2027-03-05");
});

it("allows explicit rescheduling of manually chosen dates while retaining actual history", () => {
 const plan={...basePlan(),manualOverrideStageIds:["direct-sow" as const],stages:basePlan().stages.map(stage=>stage.stageId==="harvest"?{...stage,actualDate:"2027-05-06"}:stage)};
 const proposals=plan.stages.map(stage=>({...stage,selectedDate:"2027-06-01"}));
 const preview=previewGardenPlanRecalculation(plan,proposals,"Explicit owner change","2026-09-17",true);
 expect(preview.changes.find(change=>change.stageId==="direct-sow")?.locked).toBe(false);
 expect(preview.changes.find(change=>change.stageId==="harvest")?.locked).toBe(true);
});
