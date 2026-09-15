import {
  agricultureRegistry,
  type CoverCropDefinition,
  type CropDefinition,
  type EnvironmentTimingProfile,
  type NumberRange,
  type PlantVariety,
} from "./agricultureConfig";
import type { ClimateProfile, Hemisphere } from "./climateProfile";
import type { GrowingArea } from "./growingAreaStorage";

export type DateOnly = string;
export type DateWindow = { start: DateOnly; end: DateOnly };
export type TimingWarning = { code: string; message: string };
export type TimingState = "recommendation" | "prediction" | "observation" | "unknown";
export type Confidence = { availableInputs: number; expectedInputs: number; ratio: number; level: "high" | "medium" | "low" };
export type Assessment = { status: "suitable" | "conditional" | "unsuitable" | "unknown"; reasons: string[] };
export type TimingOperation = {
  id: "seed-start" | "direct-sow" | "hardening" | "transplant" | "protection" | "harvest";
  label: string;
  state: TimingState;
  guidanceWindow: DateWindow | null;
  effectiveWindow: DateWindow | null;
  basis: string[];
  overridePreserved: boolean;
};
export type EnvironmentKind = EnvironmentTimingProfile["id"];
export type PlanningSeason = "spring" | "summer" | "fall" | "winter";
export type EnvironmentContext = {
  kind: EnvironmentKind;
  name: string;
  maintainedMinimumTemperature?: { value: number; unit: "F" };
  artificialLighting: boolean;
};
export type CropTimingRequest = {
  crop: CropDefinition;
  variety?: PlantVariety;
  climate: ClimateProfile;
  environment: EnvironmentContext;
  season: PlanningSeason;
  plantingAreaId?: string;
  selectedPlantingDate?: DateOnly;
  actualPlantingDate?: DateOnly;
  manualOverrides?: Partial<Record<TimingOperation["id"], DateWindow>>;
};
export type CropTimingResult = {
  cropId: string;
  varietyId: string | null;
  season: PlanningSeason;
  operations: TimingOperation[];
  observations: Array<{ id: "planting"; date: DateOnly; state: "observation" }>;
  confidence: Confidence;
  warnings: TimingWarning[];
  assessments: {
    climateSuitability: Assessment;
    currentSeasonTiming: Assessment;
    growingMethodFit: Assessment;
    areaCapacity: Assessment;
    interventionFeasibility: Assessment;
  };
  ruleVersion: string;
  catalogVersion: string;
  inputSnapshot: Record<string, unknown>;
};

export type TemperatureInput = { value: number; unit: "F" | "C" };
export type CoverCropPredecessor = { relationshipSelected: boolean; plannedEndDate?: DateOnly; actualReleaseDate?: DateOnly; offsetDays: number };
export type TerminationStrategy =
  | { type: "winter-kill" }
  | { type: "planting-green" }
  | { type: "before-next-crop"; method: "mechanical" | "chemical"; leadDays: NumberRange };
export type CoverCropTimingRequest = {
  components: CoverCropDefinition[];
  climate: ClimateProfile;
  environment: EnvironmentContext;
  predecessor?: CoverCropPredecessor;
  nextCropDate?: DateOnly;
  selectedPlantingDate?: DateOnly;
  actualPlantingDate?: DateOnly;
  observedEmergenceDate?: DateOnly;
  manualSowingOverride?: DateWindow;
  soilTemperature?: TemperatureInput;
  airTemperature?: TemperatureInput;
  terminationStrategy: TerminationStrategy;
};
export type CoverCropTimingResult = {
  componentIds: string[];
  recommendedSowingWindow: DateWindow | null;
  effectiveSowingWindow: DateWindow | null;
  predictedGerminationWindow: DateWindow | null;
  predictedEmergenceWindow: DateWindow | null;
  observedEmergence: { date: DateOnly; state: "observation" } | null;
  recommendedTerminationWindow: DateWindow | null;
  limitingComponents: string[];
  outputStates: { sowing: "recommendation"; germination: "prediction"; emergence: "prediction" | "unknown"; observedEmergence: "observation" | "unknown"; termination: "recommendation" };
  basis: string[];
  warnings: TimingWarning[];
  confidence: Confidence;
  ruleVersion: string;
  catalogVersion: string;
  inputSnapshot: Record<string, unknown>;
};

const DAY_MS = 86_400_000;
const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

function serial(value: DateOnly) {
  const match = DATE_ONLY.exec(value);
  if (!match) throw new Error(`Invalid local date-only value: ${value}`);
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const result = Date.UTC(year, month - 1, day);
  const check = new Date(result);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) throw new Error(`Invalid local date-only value: ${value}`);
  return result;
}

function dateFromSerial(value: number): DateOnly {
  const date = new Date(value);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function addDateOnlyDays(value: DateOnly, days: number): DateOnly { return dateFromSerial(serial(value) + days * DAY_MS); }
export function daysBetweenDateOnly(start: DateOnly, end: DateOnly) { return Math.round((serial(end) - serial(start)) / DAY_MS); }
function window(start: DateOnly, end: DateOnly): DateWindow { return serial(start) <= serial(end) ? { start, end } : { start: end, end: start }; }
function point(value: DateOnly): DateWindow { serial(value); return { start: value, end: value }; }
function shift(value: DateWindow, days: number): DateWindow { return { start: addDateOnlyDays(value.start, days), end: addDateOnlyDays(value.end, days) }; }
function addRange(value: DateWindow, days: NumberRange): DateWindow { return window(addDateOnlyDays(value.start, days[0]), addDateOnlyDays(value.end, days[1])); }
function subtractRange(value: DateWindow, days: NumberRange): DateWindow { return window(addDateOnlyDays(value.start, -days[1]), addDateOnlyDays(value.end, -days[0])); }
function intersect(values: DateWindow[]): DateWindow | null {
  if (!values.length) return null;
  const start = values.reduce((latest, value) => serial(value.start) > serial(latest) ? value.start : latest, values[0].start);
  const end = values.reduce((earliest, value) => serial(value.end) < serial(earliest) ? value.end : earliest, values[0].end);
  return serial(start) <= serial(end) ? { start, end } : null;
}
function asRange(value: unknown, fallback?: NumberRange): NumberRange | undefined {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) ? [Number(value[0]), Number(value[1])] : fallback;
}
function confidence(availableInputs: number, expectedInputs: number): Confidence {
  const ratio = expectedInputs ? availableInputs / expectedInputs : 1;
  return { availableInputs, expectedInputs, ratio, level: ratio >= .8 ? "high" : ratio >= .5 ? "medium" : "low" };
}
function warning(code: string, message: string): TimingWarning { return { code, message }; }
function profileForEnvironment(kind: EnvironmentKind) {
  const profile = agricultureRegistry.timing.environmentProfiles.find((item) => item.id === kind);
  if (!profile) throw new Error(`Unknown timing environment: ${kind}`);
  return profile;
}

const seasonMonths: Record<"north" | "south", Record<PlanningSeason, [number, number]>> = {
  north: { spring: [3, 5], summer: [6, 8], fall: [9, 11], winter: [12, 2] },
  south: { spring: [9, 11], summer: [12, 2], fall: [3, 5], winter: [6, 8] },
};

function lastDay(year: number, month: number) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }
function seasonalCalendarWindow(season: PlanningSeason, hemisphere: Hemisphere, year: number): DateWindow {
  const region = hemisphere === "south" ? "south" : "north";
  const [startMonth, endMonth] = seasonMonths[region][season], endYear = endMonth < startMonth ? year + 1 : year;
  return { start: `${year}-${String(startMonth).padStart(2, "0")}-01`, end: `${endYear}-${String(endMonth).padStart(2, "0")}-${lastDay(endYear, endMonth)}` };
}

export function environmentForGrowingArea(area: GrowingArea): EnvironmentContext {
  const type = agricultureRegistry.typeById.get(area.typeId);
  if (!type) throw new Error(`Unknown growing-area type ${area.typeId}`);
  const tags = new Set(type.compatibilityTags);
  const heated = area.attributes.heated === true;
  let kind: EnvironmentKind = "open";
  if (tags.has("indoor") || tags.has("controlled")) kind = "indoor";
  else if (heated && (tags.has("greenhouse") || tags.has("high-tunnel") || tags.has("covered"))) kind = "heated-greenhouse";
  else if (tags.has("greenhouse")) kind = "unheated-greenhouse";
  else if (tags.has("high-tunnel")) kind = "tunnel";
  else if (tags.has("cold-frame")) kind = "cold-frame";
  else if (tags.has("covered")) kind = "protected";
  const raw = area.attributes["minimum-temperature"];
  const maintained = raw && typeof raw === "object" && "normalized" in raw && Number.isFinite(Number((raw as { normalized: unknown }).normalized))
    ? { value: Number((raw as { normalized: unknown }).normalized), unit: "F" as const }
    : undefined;
  return { kind, name: heated && kind === "heated-greenhouse" ? `${type.name} with active heat` : profileForEnvironment(kind).name, maintainedMinimumTemperature: maintained, artificialLighting: area.attributes["artificial-lighting"] === true };
}

export function planningSeasonsForGrowingArea(area: GrowingArea): PlanningSeason[] {
  return profileForEnvironment(environmentForGrowingArea(area).kind).frostIndependent ? ["spring", "summer", "fall", "winter"] : ["spring", "fall"];
}

function operation(id: TimingOperation["id"], label: string, guidanceWindow: DateWindow | null, basis: string[], overrides: CropTimingRequest["manualOverrides"], state: "recommendation" | "prediction" = "recommendation"): TimingOperation {
  const override = overrides?.[id];
  return { id, label, state: guidanceWindow || override ? state : "unknown", guidanceWindow, effectiveWindow: override ?? guidanceWindow, basis, overridePreserved: Boolean(override) };
}

export function calculateCropTiming(request: CropTimingRequest): CropTimingResult {
  const { crop, variety, climate, environment, season } = request;
  const environmentProfile = profileForEnvironment(environment.kind);
  const frostProfile = agricultureRegistry.timing.frostToleranceProfiles.find((item) => item.id === crop.frostTolerance);
  const overrides = variety?.schedulingOverrides ?? {};
  const germination = asRange(overrides.germinationDays, crop.germinationDays);
  const seedling = asRange(overrides.seedlingDays, crop.seedlingDays);
  const hardening = asRange(overrides.hardeningDays, crop.hardeningDays);
  const maturity = asRange(overrides.daysToMaturity, crop.daysToMaturity);
  const methods = variety?.propagationMethodIds ?? crop.propagationMethodIds ?? agricultureRegistry.plantById.get(crop.id)?.propagationMethodIds ?? [];
  const transplanted = methods.some((id) => id === "transplant" || id === "purchased-transplant" || id === "indoor-seed-start");
  const seedStarted = methods.includes("indoor-seed-start");
  const directSown = methods.includes("direct-sow");
  const warnings: TimingWarning[] = [];
  const frostDate = season === "spring" ? climate.averageLastSpringFrost : season === "fall" ? climate.averageFirstFallFrost : "";
  if (!frostDate && !environmentProfile.frostIndependent && (season === "spring" || season === "fall")) warnings.push(warning("missing-frost-date", `Enter the average ${season === "spring" ? "last spring" : "first fall"} frost date before calendar guidance can be calculated.`));
  if (!environmentProfile.frostIndependent && (season === "summer" || season === "winter")) warnings.push(warning("unsupported-season", `${environment.name} supports spring and fall planning only.`));
  if (climate.latitude === null || climate.longitude === null) warnings.push(warning("missing-location", "Farm location is not set, so local timing may be less accurate."));
  if (!climate.hardinessZone) warnings.push(warning("missing-zone", "No climate or hardiness zone is configured."));
  if (climate.hemisphere === "unknown") warnings.push(warning("missing-hemisphere", "The farm's region is not set, so the seasons cannot be confirmed."));
  if (climate.climateFramework.id === "unknown") warnings.push(warning("unknown-climate-framework", "Regional climate information is not set. Enter frost dates to calculate planting dates."));
  if (!maturity) warnings.push(warning("missing-maturity", "The catalog has no maturity range for this crop."));
  if (!germination) warnings.push(warning("missing-germination", "The catalog has no germination range for this crop."));
  if (crop.photoperiod === undefined) warnings.push(warning("unknown-photoperiod", "Day-length sensitivity is not listed for this crop, so timing uses climate and maturity data only."));
  if (!environmentProfile.frostIndependent && climate.medianGrowingSeasonDays !== null && maturity && climate.medianGrowingSeasonDays < maturity[1] + (seedling?.[1] ?? 0)) warnings.push(warning("short-season", "This crop may not have enough frost-free days to reach maturity."));
  if (environmentProfile.frostIndependent && !environment.maintainedMinimumTemperature && environment.kind !== "indoor") warnings.push(warning("missing-maintained-temperature", "Enter the lowest maintained temperature to check cold-season growing."));

  let plantingWindow: DateWindow | null = null;
  const basis = [`${season} ${environment.name}`, `frost tolerance: ${crop.frostTolerance}`, `timing rules ${agricultureRegistry.timing.version}`];
  if (environmentProfile.frostIndependent) {
    const reference = climate.averageLastSpringFrost || climate.averageFirstFallFrost;
    const year = DATE_ONLY.exec(reference)?.[1] ? Number(DATE_ONLY.exec(reference)![1]) : new Date().getFullYear();
    plantingWindow = seasonalCalendarWindow(season, climate.hemisphere, year);
    basis.push("frost-independent calendar season");
  } else if (frostDate && frostProfile) {
    if (season === "spring") {
      plantingWindow = window(
        addDateOnlyDays(frostDate, frostProfile.springOffsetDays[0] - environmentProfile.springExtensionDays[1]),
        addDateOnlyDays(frostDate, frostProfile.springOffsetDays[1] - environmentProfile.springExtensionDays[0]),
      );
    } else if (maturity) {
      const harvestTarget = window(
        addDateOnlyDays(frostDate, frostProfile.fallToleranceDays[0] + environmentProfile.fallExtensionDays[0]),
        addDateOnlyDays(frostDate, frostProfile.fallToleranceDays[1] + environmentProfile.fallExtensionDays[1]),
      );
      plantingWindow = subtractRange(harvestTarget, maturity);
    }
  }
  if (request.selectedPlantingDate || request.actualPlantingDate) plantingWindow = point(request.actualPlantingDate ?? request.selectedPlantingDate!);

  const operations: TimingOperation[] = [];
  if (directSown) operations.push(operation("direct-sow", "Direct sow", plantingWindow, basis, request.manualOverrides));
  if (transplanted) operations.push(operation("transplant", "Transplant", plantingWindow, basis, request.manualOverrides));
  if (environment.kind !== "open" && !environmentProfile.frostIndependent && frostDate && plantingWindow) {
    const protectionWindow = season === "spring" ? window(plantingWindow.start, frostDate) : window(frostDate, addDateOnlyDays(frostDate, environmentProfile.fallExtensionDays[1]));
    operations.push(operation("protection", "Maintain protection", protectionWindow, [...basis, "configured environment extension range"], request.manualOverrides));
  }
  if (seedStarted) {
    const transplantWindow = plantingWindow;
    const seedStart = transplantWindow && seedling && hardening ? subtractRange(transplantWindow, [seedling[0] + hardening[0], seedling[1] + hardening[1]]) : null;
    const hardeningWindow = transplantWindow && hardening ? subtractRange(transplantWindow, hardening) : null;
    operations.unshift(operation("seed-start", "Start seed", seedStart, [...basis, "seedling and hardening ranges"], request.manualOverrides));
    operations.push(operation("hardening", "Begin hardening", hardeningWindow, [...basis, "hardening range"], request.manualOverrides));
  }
  const harvestAnchor = operations.find((item) => item.id === "transplant")?.effectiveWindow ?? operations.find((item) => item.id === "direct-sow")?.effectiveWindow ?? plantingWindow;
  operations.push(operation("harvest", "Expected harvest", harvestAnchor && maturity ? addRange(harvestAnchor, maturity) : null, [...basis, "catalog maturity range"], request.manualOverrides, "prediction"));
  if (!directSown && !transplanted) warnings.push(warning("non-seed-propagation", "This crop uses establishment or vegetative propagation; no seed-start or direct-sow operation applies."));
  for (const item of operations) if (item.overridePreserved && item.guidanceWindow && item.effectiveWindow && (item.effectiveWindow.start !== item.guidanceWindow.start || item.effectiveWindow.end !== item.guidanceWindow.end)) warnings.push(warning("manual-override-differs", `${item.label} uses your saved dates instead of the newly recommended dates.`));

  const expected = 8;
  const available = [climate.latitude !== null && climate.longitude !== null, climate.hemisphere !== "unknown", Boolean(frostDate) || environmentProfile.frostIndependent, Boolean(climate.hardinessZone), climate.medianGrowingSeasonDays !== null, Boolean(germination), Boolean(maturity), methods.length > 0].filter(Boolean).length;
  const temperatureKnown = environment.kind === "open" || Boolean(environment.maintainedMinimumTemperature);
  return {
    cropId: crop.id,
    varietyId: variety?.id ?? null,
    season,
    operations,
    observations: request.actualPlantingDate ? [{ id: "planting", date: request.actualPlantingDate, state: "observation" }] : [],
    confidence: confidence(available, expected),
    warnings,
    assessments: {
      climateSuitability: { status: frostDate || environmentProfile.frostIndependent ? "conditional" : "unknown", reasons: frostDate ? ["Frost dates are planning estimates or user overrides."] : environmentProfile.frostIndependent ? ["The configured environment supports frost-independent planning."] : ["Frost anchor is missing."] },
      currentSeasonTiming: { status: operations.some((item) => item.guidanceWindow) ? "conditional" : "unknown", reasons: operations.some((item) => item.guidanceWindow) ? ["Bounded date windows were calculated."] : ["A calendar anchor or crop duration is missing."] },
      growingMethodFit: { status: methods.length ? "suitable" : "unknown", reasons: methods.length ? [`Catalog methods: ${methods.join(", ")}.`] : ["Propagation method is unknown."] },
      areaCapacity: { status: "unknown", reasons: ["Crop spacing or site requirement is not present in this catalog version; capacity was not invented."] },
      interventionFeasibility: { status: temperatureKnown ? "conditional" : "unknown", reasons: temperatureKnown ? ["Environment capability is represented, but weather remains variable."] : ["Maintained temperature is missing."] },
    },
    ruleVersion: agricultureRegistry.timing.version,
    catalogVersion: agricultureRegistry.datasetVersion,
    inputSnapshot: { cropId: crop.id, varietyId: variety?.id ?? null, plantingAreaId: request.plantingAreaId ?? null, climate, environment, season, selectedPlantingDate: request.selectedPlantingDate ?? null, actualPlantingDate: request.actualPlantingDate ?? null, manualOverrides: request.manualOverrides ?? {} },
  };
}

export function calculateAreaCropTiming(area: GrowingArea, crop: CropDefinition, climate: ClimateProfile, season: PlanningSeason = "spring") {
  const rawOverrides = area.userOverrides.timing;
  const manualOverrides = rawOverrides && typeof rawOverrides === "object" ? rawOverrides as CropTimingRequest["manualOverrides"] : undefined;
  return calculateCropTiming({ crop, climate, environment: environmentForGrowingArea(area), season, plantingAreaId: area.id, manualOverrides });
}

function temperatureF(input: TemperatureInput) { return input.unit === "C" ? input.value * 9 / 5 + 32 : input.value; }
function componentSeasonWindow(component: CoverCropDefinition, climate: ClimateProfile, environment: EnvironmentContext) {
  if (!climate.averageFirstFallFrost) return null;
  const lead = component.sowingLeadBeforeFirstFrostDays;
  const extension = profileForEnvironment(environment.kind).fallExtensionDays;
  return window(addDateOnlyDays(climate.averageFirstFallFrost, extension[0] - lead[1]), addDateOnlyDays(climate.averageFirstFallFrost, extension[1] - lead[0]));
}

export function calculateCoverCropTiming(request: CoverCropTimingRequest): CoverCropTimingResult {
  if (!request.components.length) throw new Error("At least one cover-crop component is required.");
  const warnings: TimingWarning[] = [];
  const componentWindows = request.components.map((component) => ({ component, window: componentSeasonWindow(component, request.climate, request.environment) }));
  if (!request.climate.averageFirstFallFrost) warnings.push(warning("missing-fall-frost", "Enter the first fall frost date to bound the seasonal sowing window."));
  if (request.climate.hemisphere === "unknown") warnings.push(warning("missing-hemisphere", "Hemisphere is unknown; the seasonal basis cannot be verified."));
  let guidance = componentWindows.every((item) => item.window) ? intersect(componentWindows.map((item) => item.window!)) : null;
  const limiting = new Set<string>();
  if (componentWindows.length > 1 && componentWindows.every((item) => item.window)) {
    const latestStart = Math.max(...componentWindows.map((item) => serial(item.window!.start)));
    const earliestEnd = Math.min(...componentWindows.map((item) => serial(item.window!.end)));
    for (const item of componentWindows) if (serial(item.window!.start) === latestStart || serial(item.window!.end) === earliestEnd) limiting.add(item.component.name);
    if (!guidance) warnings.push(warning("mixture-conflict", `Mixture component sowing windows do not overlap: ${request.components.map((item) => item.name).join(", ")}.`));
  }
  if (request.predecessor?.relationshipSelected) {
    const anchor = request.predecessor.actualReleaseDate ?? request.predecessor.plannedEndDate;
    if (!anchor) { guidance = null; warnings.push(warning("unresolved-predecessor", "Add the date the current crop leaves this bed before planning the next crop.")); }
    else {
      const relative = point(addDateOnlyDays(anchor, request.predecessor.offsetDays));
      if (request.predecessor.offsetDays < 0) warnings.push(warning("predecessor-overlap", "The next crop starts before the current crop leaves the bed. Continue only if the overlap is intentional."));
      guidance = guidance ? intersect([guidance, relative]) : relative;
      if (!guidance) warnings.push(warning("anchor-outside-season", "The planned start date is outside this cover crop's normal planting season."));
    }
  }
  const maxEstablishment = Math.max(...request.components.map((item) => item.establishmentDays[1]));
  if (request.nextCropDate && guidance) {
    const latestEstablishmentStart = addDateOnlyDays(request.nextCropDate, -maxEstablishment);
    const constrained = intersect([guidance, { start: guidance.start, end: latestEstablishmentStart }]);
    if (!constrained) warnings.push(warning("insufficient-establishment", "The available window is too short to reach establishment before the next crop."));
    guidance = constrained;
  }
  const temperature = request.soilTemperature ?? request.airTemperature;
  if (!temperature) warnings.push(warning("missing-temperature", "Soil and air temperatures are not set, so germination timing is less certain."));
  else {
    const value = temperatureF(temperature);
    const tooCold = request.components.filter((item) => value < temperatureF({ value: item.germinationTemperature.minimum, unit: item.germinationTemperature.unit }));
    if (tooCold.length) { guidance = null; warnings.push(warning("temperature-below-germination", `Expected temperature is below the catalog minimum for ${tooCold.map((item) => item.name).join(", ")}; no suitable recommended window remains.`)); }
  }
  const effective = request.manualSowingOverride ?? guidance;
  if (request.manualSowingOverride && guidance && (request.manualSowingOverride.start !== guidance.start || request.manualSowingOverride.end !== guidance.end)) warnings.push(warning("manual-override-differs", "Your saved sowing dates differ from the newly recommended dates."));
  if (request.nextCropDate && effective && daysBetweenDateOnly(effective.end, request.nextCropDate) < maxEstablishment) warnings.push(warning("insufficient-establishment", "The effective sowing date leaves too little time for establishment before the next crop."));
  const plantingAnchor = request.actualPlantingDate ?? request.selectedPlantingDate;
  const germinationRange: NumberRange = [Math.min(...request.components.map((item) => item.germinationDays[0])), Math.max(...request.components.map((item) => item.germinationDays[1]))];
  const emergenceRanges = request.components.map((item) => item.emergenceDays).filter((value): value is NumberRange => Boolean(value));
  const emergenceRange: NumberRange | null = emergenceRanges.length === request.components.length ? [Math.min(...emergenceRanges.map((item) => item[0])), Math.max(...emergenceRanges.map((item) => item[1]))] : null;
  const germinationWindow = plantingAnchor ? addRange(point(plantingAnchor), germinationRange) : null;
  const emergenceWindow = plantingAnchor && emergenceRange ? addRange(point(plantingAnchor), emergenceRange) : null;
  if (!plantingAnchor) warnings.push(warning("missing-planting-anchor", "Select or record a planting date before germination and emergence can be predicted."));
  if (!emergenceRange) warnings.push(warning("missing-emergence-range", "Emergence timing is unavailable for at least one crop in this mix, so no emergence date is shown."));
  if (request.observedEmergenceDate && emergenceWindow && (request.observedEmergenceDate < emergenceWindow.start || request.observedEmergenceDate > emergenceWindow.end)) warnings.push(warning("emergence-outside-prediction", "Observed emergence was outside the predicted window. The observation is preserved; review temperature, moisture, seed condition, and field notes."));
  let termination: DateWindow | null = null;
  if (request.terminationStrategy.type === "planting-green") {
    if (request.nextCropDate) termination = point(request.nextCropDate); else warnings.push(warning("missing-next-crop", "Planting-green termination requires the next crop target date."));
    warnings.push(warning("planting-green-risks", "Review water competition, pest or disease bridging, residue, and next-crop establishment before planting green."));
  } else if (request.terminationStrategy.type === "before-next-crop") {
    const strategy = request.terminationStrategy;
    if (!request.nextCropDate) warnings.push(warning("missing-next-crop", "Termination before the next crop requires its target date."));
    else termination = subtractRange(point(request.nextCropDate), strategy.leadDays);
    const unsupported = request.components.filter((item) => !item.terminationMethods.includes(strategy.method));
    if (unsupported.length) warnings.push(warning("termination-method-conflict", `${strategy.method} termination is not cataloged for ${unsupported.map((item) => item.name).join(", ")}.`));
  } else {
    const unsupported = request.components.filter((item) => item.winterBehavior !== "winter-kill" || !item.winterKillAfterFrostDays);
    if (unsupported.length) warnings.push(warning("winter-kill-conflict", `Winter-kill termination is not supported for ${unsupported.map((item) => item.name).join(", ")}.`));
    else if (request.climate.averageFirstFallFrost) {
      const response: NumberRange = [Math.min(...request.components.map((item) => item.winterKillAfterFrostDays![0])), Math.max(...request.components.map((item) => item.winterKillAfterFrostDays![1]))];
      termination = addRange(point(request.climate.averageFirstFallFrost), response);
    }
  }
  if (termination && effective && daysBetweenDateOnly(effective.end, termination.start) < maxEstablishment) warnings.push(warning("termination-before-establishment", "Termination may occur before every component reaches its catalog establishment range."));
  const expected = 8;
  const available = [request.climate.hemisphere !== "unknown", Boolean(request.climate.averageFirstFallFrost), Boolean(effective), Boolean(plantingAnchor), Boolean(temperature), Boolean(request.nextCropDate) || request.terminationStrategy.type === "winter-kill", request.components.every((item) => Boolean(item.establishmentDays)), request.components.every((item) => Boolean(item.germinationDays))].filter(Boolean).length;
  return {
    componentIds: request.components.map((item) => item.id),
    recommendedSowingWindow: guidance,
    effectiveSowingWindow: effective,
    predictedGerminationWindow: germinationWindow,
    predictedEmergenceWindow: emergenceWindow,
    observedEmergence: request.observedEmergenceDate ? { date: request.observedEmergenceDate, state: "observation" } : null,
    recommendedTerminationWindow: termination,
    limitingComponents: [...limiting],
    outputStates: { sowing: "recommendation", germination: "prediction", emergence: emergenceRange ? "prediction" : "unknown", observedEmergence: request.observedEmergenceDate ? "observation" : "unknown", termination: "recommendation" },
    basis: ["component sowing and establishment ranges", `${request.environment.name} capability`, `${request.climate.hemisphere} hemisphere frost anchors`, request.predecessor?.relationshipSelected ? "predecessor release relationship" : "seasonal window", `termination strategy: ${request.terminationStrategy.type}`],
    warnings,
    confidence: confidence(available, expected),
    ruleVersion: agricultureRegistry.timing.version,
    catalogVersion: agricultureRegistry.datasetVersion,
    inputSnapshot: { componentIds: request.components.map((item) => item.id), climate: request.climate, environment: request.environment, predecessor: request.predecessor ?? null, nextCropDate: request.nextCropDate ?? null, selectedPlantingDate: request.selectedPlantingDate ?? null, actualPlantingDate: request.actualPlantingDate ?? null, observedEmergenceDate: request.observedEmergenceDate ?? null, manualSowingOverride: request.manualSowingOverride ?? null, soilTemperature: request.soilTemperature ?? null, airTemperature: request.airTemperature ?? null, terminationStrategy: request.terminationStrategy },
  };
}

export function seasonLabel(hemisphere: Hemisphere, season: PlanningSeason) { return hemisphere === "unknown" ? season : `${season} (${hemisphere}ern hemisphere)`; }
