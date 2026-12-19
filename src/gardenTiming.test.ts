import { describe, expect, it } from "vitest";
import { agricultureRegistry, type CoverCropDefinition } from "./agricultureConfig";
import type { ClimateProfile } from "./climateProfile";
import {
  addDateOnlyDays,
  calculateCoverCropTiming,
  calculateCropTiming,
  daysBetweenDateOnly,
  planningSeasonsForGrowingArea,
  type EnvironmentContext,
} from "./gardenTiming";

const open: EnvironmentContext = { kind: "open", name: "Open air", artificialLighting: false };
const tunnel: EnvironmentContext = { kind: "tunnel", name: "High tunnel", artificialLighting: false };
const heated: EnvironmentContext = { kind: "heated-greenhouse", name: "Heated greenhouse", maintainedMinimumTemperature: { value: 55, unit: "F" }, artificialLighting: false };
const indoor: EnvironmentContext = { kind: "indoor", name: "Indoor controlled environment", maintainedMinimumTemperature: { value: 68, unit: "F" }, artificialLighting: true };

function climate(values: Partial<ClimateProfile> = {}): ClimateProfile {
  return {
    latitude: 41,
    longitude: -93,
    hemisphere: "north",
    hardinessZone: "5b",
    zoneNumber: 5,
    zoneBand: "b",
    averageLastSpringFrost: "2026-04-15",
    averageFirstFallFrost: "2026-10-15",
    medianGrowingSeasonDays: 180,
    climateFramework: { id: "usda-2023", label: "USDA Plant Hardiness Zone Map (2023)" },
    source: { provider: "test", description: "deterministic fixture" },
    calculatedAt: "2026-01-01T00:00:00.000Z",
    overrides: {},
    ...values,
  };
}

const crop = (id: string) => agricultureRegistry.cropById.get(id)!;
const cover = (id: string) => agricultureRegistry.coverCropById.get(id)!;

describe("Garden crop timing", () => {
  it("keeps transplant timing when indoor seed start is the selected method", () => {
    const result = calculateCropTiming({ crop: { ...crop("lettuce"), propagationMethodIds: ["indoor-seed-start"] }, climate: climate(), environment: open, season: "spring" });
    expect(result.operations.map(item => item.id)).toEqual(expect.arrayContaining(["seed-start", "hardening", "transplant", "harvest"]));
    expect(result.warnings.some(item => item.code === "non-seed-propagation")).toBe(false);
    expect(result.operations.find(item => item.id === "transplant")?.effectiveWindow).not.toBeNull();
  });
  it("uses date-only arithmetic without time-zone boundary shifts", () => {
    expect(addDateOnlyDays("2026-03-08", 1)).toBe("2026-03-09");
    expect(addDateOnlyDays("2026-11-01", 1)).toBe("2026-11-02");
    expect(daysBetweenDateOnly("2026-03-08", "2026-03-09")).toBe(1);
  });

  it("produces distinct bounded schedules for open, tunnel, heated, and indoor environments", () => {
    const lettuce = crop("lettuce");
    const openResult = calculateCropTiming({ crop: lettuce, climate: climate(), environment: open, season: "spring" });
    const tunnelResult = calculateCropTiming({ crop: lettuce, climate: climate(), environment: tunnel, season: "spring" });
    const heatedResult = calculateCropTiming({ crop: lettuce, climate: climate(), environment: heated, season: "spring" });
    const indoorResult = calculateCropTiming({ crop: lettuce, climate: climate(), environment: indoor, season: "spring", selectedPlantingDate: "2026-02-01" });
    const sow = (result: typeof openResult) => result.operations.find((item) => item.id === "direct-sow")!.guidanceWindow;
    expect(sow(tunnelResult)!.start < sow(openResult)!.start).toBe(true);
    expect(sow(heatedResult)!.start < sow(tunnelResult)!.start).toBe(true);
    expect(sow(indoorResult)).toEqual({ start: "2026-02-01", end: "2026-02-01" });
    expect(openResult.operations.some((item) => item.id === "protection")).toBe(false);
    expect(tunnelResult.operations.find((item) => item.id === "protection")?.state).toBe("recommendation");
  });

  it("offers four calendar seasons only to indoor and heated growing areas", () => {
    const area = (typeId: string, attributes: Record<string, unknown> = {}) => ({ typeId, attributes } as import("./growingAreaStorage").GrowingArea);
    expect(planningSeasonsForGrowingArea(area("in-ground-garden"))).toEqual(["spring", "fall"]);
    expect(planningSeasonsForGrowingArea(area("indoor-growing-rack"))).toEqual(["spring", "summer", "fall", "winter"]);
    expect(planningSeasonsForGrowingArea(area("freestanding-greenhouse", { heated: true }))).toEqual(["spring", "summer", "fall", "winter"]);
    expect(planningSeasonsForGrowingArea(area("freestanding-greenhouse", { heated: false }))).toEqual(["spring", "fall"]);
    expect(planningSeasonsForGrowingArea(area("high-tunnel", { heated: true }))).toEqual(["spring", "summer", "fall", "winter"]);
  });

  it("calculates hemisphere-aware summer and winter windows for frost-independent environments", () => {
    const summer = calculateCropTiming({ crop: crop("lettuce"), climate: climate(), environment: indoor, season: "summer" });
    const winter = calculateCropTiming({ crop: crop("lettuce"), climate: climate(), environment: heated, season: "winter" });
    expect(summer.operations.find((item) => item.id === "direct-sow")?.guidanceWindow).toEqual({ start: "2026-06-01", end: "2026-08-31" });
    expect(winter.operations.find((item) => item.id === "direct-sow")?.guidanceWindow).toEqual({ start: "2026-12-01", end: "2027-02-28" });
    expect(summer.warnings.map((item) => item.code)).not.toContain("missing-frost-date");
  });

  it("does not invent transplant steps for direct-sow-only crops", () => {
    const result = calculateCropTiming({ crop: crop("carrot"), climate: climate(), environment: open, season: "spring" });
    expect(result.operations.map((item) => item.id)).toEqual(["direct-sow", "harvest"]);
    expect(result.operations[0].guidanceWindow).toEqual({ start: "2026-03-25", end: "2026-04-15" });
  });

  it("calculates seed start, hardening, transplant, and harvest windows for transplanted crops", () => {
    const result = calculateCropTiming({ crop: crop("tomato"), variety: agricultureRegistry.varietyById.get("tomato-generic-garden"), climate: climate(), environment: open, season: "spring" });
    expect(result.operations.map((item) => item.id)).toEqual(["seed-start", "transplant", "hardening", "harvest"]);
    expect(result.operations.every((item) => item.guidanceWindow)).toBe(true);
    expect(result.operations.find((item) => item.id === "seed-start")!.guidanceWindow!.end < result.operations.find((item) => item.id === "transplant")!.guidanceWindow!.start).toBe(true);
  });

  it("returns unknowns and reduced confidence when Farm Profile inputs are missing", () => {
    const result = calculateCropTiming({ crop: crop("tomato"), climate: climate({ latitude: null, longitude: null, hemisphere: "unknown", hardinessZone: "", zoneNumber: null, averageLastSpringFrost: "", averageFirstFallFrost: "", medianGrowingSeasonDays: null, climateFramework: { id: "unknown", label: "Unknown" } }), environment: open, season: "spring" });
    expect(result.confidence.level).toBe("low");
    expect(result.warnings.map((item) => item.code)).toEqual(expect.arrayContaining(["missing-frost-date", "missing-location", "missing-zone", "missing-hemisphere", "unknown-climate-framework"]));
    expect(result.operations.find((item) => item.id === "transplant")!.state).toBe("unknown");
  });

  it("warns when the season is shorter than establishment and maturity ranges", () => {
    const result = calculateCropTiming({ crop: crop("pepper"), climate: climate({ medianGrowingSeasonDays: 90 }), environment: open, season: "spring" });
    expect(result.warnings.map((item) => item.code)).toContain("short-season");
  });

  it("calculates fall sowing backward from the frost and harvest window", () => {
    const result = calculateCropTiming({ crop: crop("lettuce"), climate: climate(), environment: open, season: "fall" });
    const sowing = result.operations.find((item) => item.id === "direct-sow")!.guidanceWindow!;
    expect(sowing.end < "2026-10-15").toBe(true);
    expect(result.operations.find((item) => item.id === "harvest")!.guidanceWindow).not.toBeNull();
  });

  it("preserves actual dates and manual overrides instead of silently recalculating them", () => {
    const result = calculateCropTiming({ crop: crop("lettuce"), climate: climate(), environment: open, season: "spring", actualPlantingDate: "2026-04-20", manualOverrides: { harvest: { start: "2026-06-01", end: "2026-06-10" } } });
    expect(result.observations).toEqual([{ id: "planting", date: "2026-04-20", state: "observation" }]);
    expect(result.operations.find((item) => item.id === "harvest")!.effectiveWindow).toEqual({ start: "2026-06-01", end: "2026-06-10" });
    expect(result.warnings.map((item) => item.code)).toContain("manual-override-differs");
  });
});

describe("cover-crop timing", () => {
  it("predicts germination from the selected planting date and keeps emergence distinct", () => {
    const result = calculateCoverCropTiming({ components: [cover("crimson-clover")], climate: climate(), environment: open, selectedPlantingDate: "2026-09-01", observedEmergenceDate: "2026-09-12", terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    expect(result.predictedGerminationWindow).toEqual({ start: "2026-09-08", end: "2026-09-16" });
    expect(result.predictedEmergenceWindow).toEqual({ start: "2026-09-10", end: "2026-09-19" });
    expect(result.observedEmergence).toEqual({ date: "2026-09-12", state: "observation" });
    expect(result.outputStates).toMatchObject({ sowing: "recommendation", germination: "prediction", emergence: "prediction", observedEmergence: "observation", termination: "recommendation" });
    expect(result.basis).toContain("component sowing and establishment ranges");
  });

  it("recalculates predictions from delayed actual sowing while preserving recommendation and outside observations", () => {
    const result = calculateCoverCropTiming({ components: [cover("crimson-clover")], climate: climate(), environment: open, selectedPlantingDate: "2026-09-01", actualPlantingDate: "2026-09-10", observedEmergenceDate: "2026-10-05", terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    expect(result.recommendedSowingWindow).not.toBeNull();
    expect(result.predictedGerminationWindow).toEqual({ start: "2026-09-17", end: "2026-09-25" });
    expect(result.observedEmergence?.date).toBe("2026-10-05");
    expect(result.warnings.map((item) => item.code)).toContain("emergence-outside-prediction");
  });

  it("intersects cover-crop guidance with environment extension and explicit temperature constraints", () => {
    const protectedArea: EnvironmentContext = { kind: "protected", name: "Protected row", artificialLighting: false };
    const component = cover("crimson-clover");
    const openResult = calculateCoverCropTiming({ components: [component], climate: climate(), environment: open, soilTemperature: { value: 55, unit: "F" }, terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    const protectedResult = calculateCoverCropTiming({ components: [component], climate: climate(), environment: protectedArea, soilTemperature: { value: 55, unit: "F" }, terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    const coldResult = calculateCoverCropTiming({ components: [component], climate: climate(), environment: open, soilTemperature: { value: 40, unit: "F" }, terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    expect(protectedResult.recommendedSowingWindow!.end > openResult.recommendedSowingWindow!.end).toBe(true);
    expect(coldResult.recommendedSowingWindow).toBeNull();
    expect(coldResult.warnings.map((item) => item.code)).toContain("temperature-below-germination");
  });

  it("anchors southern seasons to their supplied frost dates without northern inversion", () => {
    const north = calculateCoverCropTiming({ components: [cover("cereal-rye")], climate: climate(), environment: open, terminationStrategy: { type: "winter-kill" } });
    const south = calculateCoverCropTiming({ components: [cover("cereal-rye")], climate: climate({ latitude: -34, hemisphere: "south", averageLastSpringFrost: "2025-10-01", averageFirstFallFrost: "2026-04-15", climateFramework: { id: "unknown", label: "Local observations" } }), environment: open, terminationStrategy: { type: "winter-kill" } });
    expect(north.recommendedSowingWindow!.start.startsWith("2026-08")).toBe(true);
    expect(south.recommendedSowingWindow!.start.startsWith("2026-02")).toBe(true);
  });

  it("uses strategy-specific termination windows for winter-kill, mechanical, chemical, and planting-green plans", () => {
    const buckwheat = cover("buckwheat");
    const winter = calculateCoverCropTiming({ components: [buckwheat], climate: climate(), environment: open, terminationStrategy: { type: "winter-kill" } });
    const mechanical = calculateCoverCropTiming({ components: [buckwheat], climate: climate(), environment: open, nextCropDate: "2027-04-20", terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] } });
    const chemical = calculateCoverCropTiming({ components: [buckwheat], climate: climate(), environment: open, nextCropDate: "2027-04-20", terminationStrategy: { type: "before-next-crop", method: "chemical", leadDays: [5, 10] } });
    const green = calculateCoverCropTiming({ components: [buckwheat], climate: climate(), environment: open, nextCropDate: "2027-04-20", terminationStrategy: { type: "planting-green" } });
    expect(new Set([winter.recommendedTerminationWindow!.start, mechanical.recommendedTerminationWindow!.start, chemical.recommendedTerminationWindow!.start, green.recommendedTerminationWindow!.start]).size).toBe(4);
    expect(green.recommendedTerminationWindow).toEqual({ start: "2027-04-20", end: "2027-04-20" });
  });

  it("surfaces mixture conflicts and limiting components instead of averaging dates", () => {
    const early: CoverCropDefinition = { ...cover("crimson-clover"), id: "early", name: "Early component", sowingLeadBeforeFirstFrostDays: [100, 120] };
    const late: CoverCropDefinition = { ...cover("cereal-rye"), id: "late", name: "Late component", sowingLeadBeforeFirstFrostDays: [20, 30] };
    const result = calculateCoverCropTiming({ components: [early, late], climate: climate(), environment: open, terminationStrategy: { type: "before-next-crop", method: "mechanical", leadDays: [14, 21] }, nextCropDate: "2027-04-15" });
    expect(result.recommendedSowingWindow).toBeNull();
    expect(result.limitingComponents).toEqual(expect.arrayContaining(["Early component", "Late component"]));
    expect(result.warnings.map((item) => item.code)).toContain("mixture-conflict");
  });

  it("uses actual predecessor release over planned end, supports offset zero, and reports unresolved anchors", () => {
    const resolved = calculateCoverCropTiming({ components: [cover("crimson-clover")], climate: climate(), environment: open, predecessor: { relationshipSelected: true, plannedEndDate: "2026-08-20", actualReleaseDate: "2026-09-01", offsetDays: 0 }, nextCropDate: "2027-04-15", terminationStrategy: { type: "planting-green" } });
    expect(resolved.recommendedSowingWindow).toEqual({ start: "2026-09-01", end: "2026-09-01" });
    const unresolved = calculateCoverCropTiming({ components: [cover("crimson-clover")], climate: climate(), environment: open, predecessor: { relationshipSelected: true, offsetDays: 0 }, terminationStrategy: { type: "winter-kill" } });
    expect(unresolved.recommendedSowingWindow).toBeNull();
    expect(unresolved.warnings.map((item) => item.code)).toContain("unresolved-predecessor");
  });

  it("preserves sowing overrides and warns when the next crop leaves too little establishment time", () => {
    const result = calculateCoverCropTiming({ components: [cover("cereal-rye")], climate: climate(), environment: open, manualSowingOverride: { start: "2026-10-01", end: "2026-10-01" }, nextCropDate: "2026-10-10", terminationStrategy: { type: "planting-green" } });
    expect(result.effectiveSowingWindow).toEqual({ start: "2026-10-01", end: "2026-10-01" });
    expect(result.warnings.map((item) => item.code)).toEqual(expect.arrayContaining(["manual-override-differs", "insufficient-establishment"]));
  });
});
