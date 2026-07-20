// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GardenNextPlanting } from "./GardenNextPlanting";
import { migrateGrowingArea } from "./growingAreaStorage";
import type { GardenPlan } from "./gardenRecords";
import type { ClimateProfile } from "./climateProfile";

afterEach(() => { document.body.innerHTML = ""; });
const area = migrateGrowingArea({ id: "bed", homesteadId: "home", name: "Bed", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: { length: 8, width: 4, depth: 12 }, quantity: 1, attributes: { "sun-exposure": "full-sun" }, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const climate: ClimateProfile = { latitude: 41, longitude: -93, hemisphere: "north", hardinessZone: "5b", zoneNumber: 5, zoneBand: "b", averageLastSpringFrost: "2027-04-15", averageFirstFallFrost: "2026-10-15", medianGrowingSeasonDays: 180, climateFramework: { id: "usda-2023", label: "USDA 2023" }, source: { provider: "test", description: "fixture" }, calculatedAt: "2026-01-01T00:00:00.000Z", overrides: {} };
const coverPlan: GardenPlan = { id: "cover", homesteadId: "home", growingAreaId: "bed", cropId: "crimson-clover", varietyId: null, propagationMethodId: "direct-sow", season: "fall", status: "accepted", placementId: "placement", specimenIds: [], trackIndividualSpecimens: false, placementScope: "whole-area", placementLabel: "Bed", placementRelationship: "cover-crop", quantity: 1, spacing: "broadcast", recommendationSnapshot: {}, recommendationRuleVersion: "v1", recommendationCatalogVersion: "v1", stages: [{ id: "sow", stageId: "sow-cover-crop", label: "Sow", recommendedWindow: { start: "2026-08-15", end: "2026-09-15" }, selectedDate: "2026-09-01", actualDate: null, enabled: true, taskId: null, scheduleId: null, calendarEventId: null }], selectedAnchorStageId: "sow-cover-crop", shiftDays: 0, advisoryState: "supported", warnings: [], alternatives: [], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: "tomato", coverCropLifecycle: { componentIds: ["crimson-clover"], soilHealthGoals: ["nitrogen-fixation"], predecessorPlanId: "tomato", nextCropPlanId: null, winterState: "pending", emergenceCondition: "", terminationMethod: "mechanical", nextCropStrategy: "open", separationDays: 0, terminationEffective: null, followingCropReady: null }, acceptedAt: "2026-09-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" };

describe("next planting after cover crop", () => {
  it("previews the handoff before creating anything and supports planting-green", async () => {
    const host = document.createElement("div"), onConfirm = vi.fn(); document.body.append(host); const root = createRoot(host);
    await act(async () => root.render(<GardenNextPlanting area={area} climate={climate} plans={[coverPlan]} onConfirm={onConfirm} />));
    const selects = host.querySelectorAll<HTMLSelectElement>("select"), crop = selects[0], strategy = selects[1], plantingDate = host.querySelector<HTMLInputElement>('input[type="date"]')!;
    await act(async () => { crop.value = "lettuce"; crop.dispatchEvent(new Event("change", { bubbles: true })); });
    await act(async () => { const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!; setter.call(plantingDate, "2027-04-20"); plantingDate.dispatchEvent(new Event("input", { bubbles: true })); });
    await act(async () => { strategy.value = "planting-green"; strategy.dispatchEvent(new Event("change", { bubbles: true })); });
    expect(onConfirm).not.toHaveBeenCalled();
    const previewButton = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Preview handoff"))!;
    await act(async () => previewButton.click());
    expect(host.textContent).toContain("Same-day planting-green handoff");
    expect(onConfirm).not.toHaveBeenCalled();
    const confirm = [...host.querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent?.includes("Confirm and create"))!;
    await act(async () => confirm.click());
    expect(onConfirm).toHaveBeenCalledWith(expect.objectContaining({ cropId: "lettuce", plantingDate: "2027-04-20", strategy: { type: "planting-green" } }));
    root.unmount();
  });
});
