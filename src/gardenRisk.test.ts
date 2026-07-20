// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { migrateGrowingArea } from "./growingAreaStorage";
import { buildMitigationPlan, commitMitigationPlan, recommendRiskGuidance } from "./gardenRisk";
import { GARDEN_RECORDS_STORAGE_KEY, loadGardenRecords, saveGardenMitigationPlan, saveGardenRiskObservation, type GardenRiskObservation } from "./gardenRecords";

const area = migrateGrowingArea({ id: "area-risk", homesteadId: "home", name: "Kitchen bed", typeId: "wood-raised-bed", status: "active", shape: "rectangle", dimensions: { length: 12, width: 4, depth: 1 }, quantity: 1, attributes: {}, tags: [], userOverrides: {}, createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z" });
const observation = (): Omit<GardenRiskObservation, "createdAt" | "updatedAt"> => ({ id: crypto.randomUUID(), homesteadId: "home", growingAreaId: area.id, cropPlanId: "plan-tomato", placementId: "placement-tomato", specimenId: null, observedOn: "2026-07-20", notes: "Curled new growth and small insects under leaves.", symptomTags: ["curled growth"], riskId: "garden-risk-aphids-v1", identification: "suspected", identificationSource: "", photoDocumentIds: [] });

afterEach(() => localStorage.clear());

describe("Garden risk guidance", () => {
  it("migrates the prior Garden document without changing existing records", () => {
    localStorage.setItem(GARDEN_RECORDS_STORAGE_KEY, JSON.stringify({ schemaVersion: 1, placements: [{ id: "legacy-placement" }], specimens: [], plans: [] }));
    const migrated = loadGardenRecords();
    expect(migrated.schemaVersion).toBe(2);
    expect(migrated.placements[0].id).toBe("legacy-placement");
    expect(migrated.riskObservations).toEqual([]);
    expect(migrated.mitigationPlans).toEqual([]);
  });

  it("filters deterministically and explains practice incompatibility without hiding safety metadata", () => {
    const biological = recommendRiskGuidance({ area, cropId: "tomato", growthStage: "fruiting", season: "summer", regionId: "north-america", practice: "biological", observedRiskId: "garden-risk-aphids-v1" });
    expect(biological.risks.map((item) => item.id)).toContain("garden-risk-aphids-v1");
    expect(biological.missingInformation).toContain("Variety is not specified.");
    const product = biological.options.find((item) => item.definition.id === "garden-mitigation-labeled-product-review-v1")!;
    expect(product.compatible).toBe(false);
    expect(product.excludedBecause.join(" ")).toMatch(/biological practice/);
    expect(product.definition.safety.productLabelRequired).toBe(true);
    expect(product.definition.safety.pollinatorConcern).toBe("unknown");
  });

  it("keeps observation separate from identification and requires a source to confirm", () => {
    const saved = saveGardenRiskObservation(observation());
    expect(saved.identification).toBe("suspected");
    expect(loadGardenRecords().riskObservations).toHaveLength(1);
    expect(() => saveGardenRiskObservation({ ...observation(), identification: "confirmed", identificationSource: "" })).toThrow(/identification source/);
  });

  it("creates linked Task and Calendar work only after acceptance and remains idempotent", () => {
    const observed = saveGardenRiskObservation(observation());
    const guidance = recommendRiskGuidance({ area, cropId: "tomato", growthStage: "fruiting", season: "summer", regionId: "north-america", practice: "biological", observedRiskId: observed.riskId });
    const plan = buildMitigationPlan({ observation: observed, guidance, mitigationId: "garden-mitigation-scout-aphids-v1", practice: "biological", plannedDate: "2026-07-21" });
    saveGardenMitigationPlan(plan);
    expect(loadGardenRecords().mitigationPlans[0].taskId).toBeNull();
    const first = commitMitigationPlan(plan.id), second = commitMitigationPlan(plan.id);
    expect(first.created).toEqual({ tasks: 1, events: 1 });
    expect(second.reused).toEqual({ tasks: 1, events: 1 });
    expect(loadGardenRecords().mitigationPlans[0]).toMatchObject({ status: "accepted", taskId: `${plan.id}:task` });
  });
});
