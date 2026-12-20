// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { initializeSettingsAuthority } from "./settingsRegistry";
import { LEGACY_GROWING_AREA_STORAGE_KEY } from "./growingAreaStorage";
import { listGardenPlans, listGardenRiskObservations, listPlacements, listSpecimens } from "./gardenRecords";
import { logGardenNote, plantSomething } from "./gardenQuickActions";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  initializeContextAuthority(localStorage);
  initializeSettingsAuthority(localStorage);
  localStorage.setItem(LEGACY_GROWING_AREA_STORAGE_KEY, JSON.stringify([{ id: "demo-seed-growing-area", homesteadId: "demo", name: "Example Kitchen Beds", typeId: "wood-raised-bed", status: "active", dimensions: { length: 24, width: 4, depth: 12 }, quantity: 1, attributes: { "sun-exposure": "full-sun" }, userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" }]));
});

describe("garden short planting path", () => {
  it("creates a plan and placement with unspecified variety and whole-area defaults", () => {
    const result = plantSomething({ cropId: "tomato", areaId: "demo-seed-growing-area" });
    expect(result.ok, "error" in result ? result.error : "").toBe(true);
    const plan = listGardenPlans("demo-seed-growing-area")[0];
    const placement = listPlacements("demo-seed-growing-area")[0];
    expect(plan?.varietyId).toBeNull();
    expect(plan?.placementScope).toBe("whole-area");
    expect(plan?.status).toBe("accepted");
    expect(placement?.cropId).toBe("tomato");
    expect(placement?.scope).toBe("whole-area");
  });

  it("keeps optional placement, date, and companion choices when More details is used", () => {
    const result = plantSomething({ cropId: "tomato", areaId: "demo-seed-growing-area", scope: "row", placementLabel: "Row 2", plantDate: "2026-05-01", companionCropIds: ["basil"] });
    expect(result.ok, "error" in result ? result.error : "").toBe(true);
    const plans = listGardenPlans("demo-seed-growing-area");
    const primary = plans.find((plan) => plan.cropId === "tomato");
    expect(primary?.placementScope).toBe("row");
    expect(primary?.placementLabel).toBe("Row 2");
    expect(primary?.companionPlanIds.length).toBeGreaterThan(0);
    expect(plans.some((plan) => plan.cropId === "basil")).toBe(true);
  });

  it("writes an observation note and a pest observation with safe defaults", () => {
    const planted = plantSomething({ cropId: "tomato", areaId: "demo-seed-growing-area" });
    expect(planted.ok).toBe(true);
    const placement = listPlacements("demo-seed-growing-area")[0]!;
    expect(logGardenNote({ placementId: placement.id, note: "Leaves look healthy" }).ok).toBe(true);
    expect(listSpecimens("demo-seed-growing-area")[0]?.observations.some((item) => item.value.includes("Leaves look healthy"))).toBe(true);
    expect(logGardenNote({ placementId: placement.id, note: "Chewed leaves", pestProblem: "holes in leaves" }).ok).toBe(true);
    expect(listGardenRiskObservations("demo-seed-growing-area")[0]?.identification).toBe("observation");
  });
});
