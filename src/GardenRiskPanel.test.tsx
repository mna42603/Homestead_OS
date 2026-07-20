// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import { GardenRiskPanel } from "./GardenRiskPanel";
import { listGardenMitigationPlans, listGardenRiskObservations, saveGardenPlan, type GardenPlan } from "./gardenRecords";
import { migrateGrowingArea } from "./growingAreaStorage";
import { listTasks } from "./taskRepository";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => { document.body.innerHTML = ""; localStorage.clear(); });
const area = migrateGrowingArea({ id: "area-risk-ui", homesteadId: "home", name: "Kitchen bed", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: { length: 12, width: 4, depth: 1 }, quantity: 1, attributes: {}, tags: [], userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const plan = (): GardenPlan => ({ id: "crop-plan-risk", homesteadId: "home", growingAreaId: area.id, cropId: "tomato", varietyId: null, propagationMethodId: "transplant", season: "summer", status: "accepted", placementId: null, specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Kitchen bed", quantity: 4, spacing: "24 in", recommendationSnapshot: {}, recommendationRuleVersion: "test", recommendationCatalogVersion: "test", stages: [], selectedAnchorStageId: null, shiftDays: 0, advisoryState: "supported", warnings: [], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: "2026-07-01T00:00:00.000Z", createdAt: "2026-07-01T00:00:00.000Z", updatedAt: "2026-07-01T00:00:00.000Z" });

describe("Garden risk workspace", () => {
  it("records evidence, drafts an advisory response, and creates work only after acceptance", async () => {
    saveGardenPlan(plan());
    const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenRiskPanel area={area} season="summer" />));
    const notes = host.querySelector<HTMLTextAreaElement>('textarea[placeholder^="What is visible"]')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(notes, "A few curled tips and small insects under two leaves."); notes.dispatchEvent(new Event("input", { bubbles: true })); });
    const button = (text: string) => [...host.querySelectorAll<HTMLButtonElement>("button")].find((item) => item.textContent?.includes(text))!;
    await act(async () => button("Save observation").click());
    expect(listGardenRiskObservations(area.id)).toHaveLength(1);
    expect(listTasks({ source: "garden" })).toHaveLength(0);
    await act(async () => button("Draft this response").click());
    expect(listGardenMitigationPlans(area.id)[0].status).toBe("draft");
    expect(listTasks({ source: "garden" })).toHaveLength(0);
    await act(async () => button("Accept and create work").click());
    expect(listGardenMitigationPlans(area.id)[0].status).toBe("accepted");
    expect(listTasks({ source: "garden" })).toHaveLength(1);
    expect(host.textContent).toContain("General guidance only");
    await act(async () => root.unmount());
  });
});
