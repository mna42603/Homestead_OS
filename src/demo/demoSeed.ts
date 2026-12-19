import { DEMO_SCHEMA_VERSION, DEMO_SEED_VERSION } from "./demoRegistry";

export const DEMO_NATIVE_STORAGE_KEY = "homestead.demo.preview.v1.dataset";
export const DEMO_NATIVE_SESSION_KEY = "homestead.demo.preview.v1.session";

export type DemoAcknowledgement = {
  version: string;
  timestamp: string;
};

export type DemoDataset = {
  kind: "homestead-demo-dataset";
  schemaVersion: number;
  seedVersion: string;
  initializedAt: string;
  updatedAt: string;
  records: Record<string, string>;
  meta: {
    acknowledgement?: DemoAcknowledgement;
    lastExportAt?: string;
    starterRecordIds: Record<string, string[]>;
  };
};

const isoDate = (base: Date, offset: number) => {
  const value = new Date(base);
  value.setHours(12, 0, 0, 0);
  value.setDate(value.getDate() + offset);
  return value.toISOString().slice(0, 10);
};

export function createDemoSeed(now = new Date()): DemoDataset {
  const stamp = new Date(now);
  stamp.setMilliseconds(0);
  const createdAt = stamp.toISOString();
  const today = isoDate(stamp, 0);
  const tomorrow = isoDate(stamp, 1);
  const later = isoDate(stamp, 3);

  const tasks = [
    {
      id: "demo-seed-task-water",
      occurrenceId: "demo-seed-task-water-occurrence",
      title: "Begin hardening tomato starts",
      detail: "Garden / Kitchen Garden Beds",
      dueDate: today,
      time: "8:00 AM",
      done: false,
      tone: "sage",
      source: "manual",
      generated: false,
    },
    {
      id: "demo-seed-task-fence",
      occurrenceId: "demo-seed-task-fence-occurrence",
      title: "Walk the North Paddock fence line",
      detail: "Property / North Paddock",
      dueDate: tomorrow,
      time: "Before noon",
      done: false,
      tone: "gold",
      source: "manual",
      generated: false,
    },
    {
      id: "demo-seed-task-eggs",
      occurrenceId: "demo-seed-task-eggs-occurrence",
      title: "Record layer flock egg count",
      detail: "Livestock / Mobile Coop",
      dueDate: today,
      time: "5:30 PM",
      done: true,
      tone: "blue",
      source: "manual",
      generated: false,
    },
  ];

  const events = [
    {
      id: "demo-seed-event-garden",
      title: "Garden planning walk",
      description: "Calendar example for Garden planning.",
      categoryId: "garden",
      startDate: tomorrow,
      startTime: "09:30",
      endDate: tomorrow,
      endTime: "10:15",
      allDay: false,
      participantIds: ["demo-seed-participant-keeper"],
      visibility: "household",
      recurrence: "none",
      reminderMinutes: 30,
      source: "manual",
      generated: false,
      linkedTaskIds: [],
      location: "Kitchen Garden Beds",
      archived: false,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "demo-seed-event-maintenance",
      title: "Utility tractor inspection",
      description: "Maintenance example for the utility tractor.",
      categoryId: "property",
      startDate: later,
      startTime: "",
      endDate: later,
      endTime: "",
      allDay: true,
      participantIds: [],
      visibility: "household",
      recurrence: "monthly",
      reminderMinutes: 1440,
      source: "manual",
      generated: false,
      linkedTaskIds: [],
      location: "Equipment Shed",
      archived: false,
      createdAt,
      updatedAt: createdAt,
    },
  ];

  const animals = [
    {
      id: "demo-seed-animal-sheep",
      name: "Clover",
      species: "Sheep",
      breed: "Katahdin",
      tag: "DEMO-SH-01",
      age: "2 years",
      sex: "Female",
      location: "East Paddock",
      weight: "128 lb",
      status: "Healthy",
      careRoutines: [],
    },
    {
      id: "demo-seed-animal-goat",
      name: "Juniper",
      species: "Goat",
      breed: "Nigerian Dwarf",
      tag: "DEMO-GT-01",
      age: "18 months",
      sex: "Female",
      location: "Barn Lot",
      weight: "62 lb",
      status: "Watch",
      careRoutines: [],
    },
    {
      id: "demo-seed-animal-poultry",
      name: "Layer Flock",
      species: "Chickens",
      breed: "Mixed layers",
      tag: "DEMO-FLOCK-01",
      age: "1 year",
      sex: "Mixed",
      location: "Mobile Coop",
      weight: "Group record",
      status: "Healthy",
      careRoutines: [],
    },
  ];

  const profile = {
    version: 1,
    name: "Pine Hollow Demo",
    address: "Pine Hollow Demo Farm, Kansas",
    postalCode: "",
    propertyAcres: 24,
    latitude: null,
    longitude: null,
    hardinessZone: "6b",
    hardinessZoneSource: "manual",
    hardinessZoneDataYear: 2023,
    interests: ["livestock", "garden", "property"],
    practices: {
      animals: ["rotational-grazing"],
      garden: ["raised-beds", "no-till"],
      property: ["grazing", "water-management"],
    },
    updatedAt: createdAt,
    brandFont: "hearthland",
    applyBrandTheme: false,
    brandPrimary: "#2f5d50",
    brandSecondary: "#78906b",
    brandBackground: "#f4f1e8",
    brandSurface: "#fbfaf6",
    brandText: "#24342d",
    brandAccent: "#c58d52",
    logoDataUrl: "",
  };

  const growingAreas = [
    {
      id: "demo-seed-growing-area",
      homesteadId: "demo",
      name: "Kitchen Garden Beds",
      description: "Raised beds used for the Garden planning example.",
      typeId: "wood-raised-bed",
      configurationSchemaVersion: 2,
      status: "active",
      shape: "rectangle",
      dimensions: {
        length: { value: 24, unit: "ft", normalized: 24 },
        width: { value: 4, unit: "ft", normalized: 4 },
        depth: { value: 12, unit: "in", normalized: 1 },
      },
      quantity: 3,
      capacity: null,
      parentAreaId: null,
      mapLocationId: null,
      location: { latitude: 41.5868, longitude: -93.6250 },
      attributes: {
        "growing-medium": "soil",
        "irrigation-method": "drip",
        "sun-exposure": "full-sun",
      },
      userOverrides: {},
      tags: ["synthetic", "kitchen-garden"],
      createdAt,
      updatedAt: createdAt,
      archivedAt: null,
      source: { kind: "user", sourceId: null },
    },
    {
      id: "demo-seed-orchard",
      homesteadId: "demo",
      name: "West Orchard",
      description: "Synthetic orchard with fruit, sap, and nut tree records.",
      typeId: "orchard",
      configurationSchemaVersion: 3,
      status: "active",
      shape: "rectangle",
      dimensions: {
        length: { value: 300, unit: "ft", normalized: 300 },
        width: { value: 220, unit: "ft", normalized: 220 },
      },
      quantity: 1,
      capacity: null,
      parentAreaId: null,
      mapLocationId: "demo-land-feature-orchard",
      location: { latitude: 41.5874, longitude: -93.6261 },
      attributes: { "irrigation-method": "drip", "sun-exposure": "full-sun" },
      userOverrides: {},
      tags: ["synthetic", "orchard"],
      createdAt,
      updatedAt: createdAt,
      archivedAt: null,
      source: { kind: "user", sourceId: null },
    },
  ];

  const growingAreaDocument = {
    schemaVersion: 2,
    catalogVersion: "2026.07.19",
    areas: growingAreas,
    catalogOverrides: [],
    migratedAt: createdAt,
  };

  const gardenStage = (planId: string, stageId: string, label: string, startOffset: number, endOffset: number, selectedOffset: number) => ({
    id: `${planId}:stage:${stageId}`, stageId, label,
    recommendedWindow: { start: isoDate(stamp, startOffset), end: isoDate(stamp, endOffset) },
    selectedDate: isoDate(stamp, selectedOffset), actualDate: null, enabled: true,
    taskId: null, scheduleId: null, calendarEventId: null,
  });
  const gardenPlans = [
    {
      id: "demo-garden-plan-tomato", homesteadId: "demo", growingAreaId: "demo-seed-growing-area", cropId: "tomato", varietyId: "tomato-generic-garden", propagationMethodId: "indoor-seed-start", season: "spring", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false,
      placementScope: "row", placementLabel: "Bed 1 · north row", quantity: 8, spacing: "18 in centers",
      recommendationSnapshot: { synthetic: true, note: "Transplanted demonstration plan" }, recommendationRuleVersion: "demo-timing-v1", recommendationCatalogVersion: "2026.07.19",
      stages: [gardenStage("demo-garden-plan-tomato", "seed-start", "Start tomato seed", -42, -35, -39), gardenStage("demo-garden-plan-tomato", "hardening", "Begin hardening", 7, 12, 9), gardenStage("demo-garden-plan-tomato", "transplant", "Transplant tomatoes", 14, 24, 18), gardenStage("demo-garden-plan-tomato", "harvest", "Expected first harvest", 85, 105, 94), gardenStage("demo-garden-plan-tomato", "bed-release", "Final harvest / release bed", 118, 132, 125)],
      selectedAnchorStageId: "transplant", shiftDays: 0, advisoryState: "conditional", warnings: ["Frost dates are planning estimates; protection may be needed near the early boundary."], alternatives: ["Move transplanting later.", "Add temporary row-cover protection."], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt, updatedAt: createdAt,
    },
    {
      id: "demo-garden-plan-lettuce", homesteadId: "demo", growingAreaId: "demo-seed-growing-area", cropId: "lettuce", varietyId: "lettuce-generic-leaf", propagationMethodId: "direct-sow", season: "spring", status: "draft", placementId: null, specimenIds: [], trackIndividualSpecimens: false,
      placementScope: "section", placementLabel: "Bed 2 · west half", quantity: 24, spacing: "6 in centers",
      recommendationSnapshot: { synthetic: true, note: "Direct-sown demonstration plan" }, recommendationRuleVersion: "demo-timing-v1", recommendationCatalogVersion: "2026.07.19",
      stages: [gardenStage("demo-garden-plan-lettuce", "direct-sow", "Direct sow lettuce", 2, 12, 6), gardenStage("demo-garden-plan-lettuce", "harvest", "Expected harvest", 42, 65, 52), gardenStage("demo-garden-plan-lettuce", "bed-release", "Final harvest / release bed", 62, 76, 69)],
      selectedAnchorStageId: "direct-sow", shiftDays: 0, advisoryState: "supported", warnings: [], alternatives: ["Move sowing within the recommended window."], userProceedWithDates: false, manualOverrideStageIds: [], companionPlanIds: [], predecessorPlanId: null, acceptedAt: null, createdAt, updatedAt: createdAt,
    },
  ];
  const gardenRecords = {
    schemaVersion: 2,
    placements: [
      { id: "demo-placement-blueberry", homesteadId: "demo", growingAreaId: "demo-seed-growing-area", cropPlanId: null, cropId: "blueberry", varietyId: "blueberry-generic-highbush", quantity: 1, spacing: "6 ft", scope: "point", scopeLabel: "Bed 3 · northeast corner", coordinates: { latitude: 41.58684, longitude: -93.62491, accuracyMeters: null, source: "map", capturedAt: createdAt }, plannedStartDate: isoDate(stamp, -365), plannedEndDate: isoDate(stamp, 730), actualStartDate: isoDate(stamp, -360), actualEndDate: null, status: "active", relationship: "primary", relatedPlacementIds: [], history: [{ id: "demo-placement-history-blueberry", at: createdAt, action: "created", fromAreaId: null, toAreaId: "demo-seed-growing-area", detail: "Synthetic established perennial placement." }], createdAt, updatedAt: createdAt, archivedAt: null },
      ...[
        ["apple", "demo-specimen-apple-1", "Apple A-01", 41.58735, -93.62605, "M111", "Liberty"],
        ["sugar-maple", "demo-specimen-maple-1", "Maple M-01", 41.58755, -93.6262, "Seedling", ""],
        ["pecan", "demo-specimen-pecan-1", "Pecan P-01", 41.58775, -93.62635, "Seedling", "Pawnee"],
      ].map(([cropId, specimenId, tag, latitude, longitude, rootstock, graft]) => ({ id: `demo-placement-${cropId}`, homesteadId: "demo", growingAreaId: "demo-seed-orchard", cropPlanId: null, cropId, varietyId: cropId === "sugar-maple" ? "sugar-maple-generic" : null, quantity: 1, spacing: cropId === "pecan" ? "60 ft" : cropId === "sugar-maple" ? "40 ft" : "18 ft", scope: "point", scopeLabel: `${tag} map point`, coordinates: { latitude, longitude, accuracyMeters: null, source: "map", capturedAt: createdAt }, plannedStartDate: isoDate(stamp, -740), plannedEndDate: null, actualStartDate: isoDate(stamp, -730), actualEndDate: null, status: "active", relationship: "primary", relatedPlacementIds: [], history: [{ id: `demo-history-${specimenId}`, at: createdAt, action: "created", fromAreaId: null, toAreaId: "demo-seed-orchard", detail: "Synthetic mapped perennial placement." }], createdAt, updatedAt: createdAt, archivedAt: null })),
    ],
    specimens: [
      { id: "demo-specimen-blueberry-1", homesteadId: "demo", tag: "Blueberry B-01", plantId: "blueberry", varietyId: "blueberry-generic-highbush", rootstock: "Own-root", graft: "", source: "Synthetic nursery record", pollinationGroup: "Highbush A", acquisitionDate: isoDate(stamp, -367), plantingDate: isoDate(stamp, -360), growingAreaId: "demo-seed-growing-area", placementId: "demo-placement-blueberry", locationLabel: "Bed 3 · northeast corner", coordinates: { latitude: 41.58684, longitude: -93.62491, accuracyMeters: null, source: "map", capturedAt: createdAt }, coordinateHistory: [{ latitude: 41.58684, longitude: -93.62491, accuracyMeters: null, source: "map", capturedAt: createdAt }], status: "alive", predecessorSpecimenId: null, replacementSpecimenId: null, observations: [{ id: "demo-specimen-observation-1", kind: "observation", date: isoDate(stamp, -7), value: "Synthetic note: new growth and even leaf color.", taskId: null, calendarEventId: null }], createdAt, updatedAt: createdAt, archivedAt: null },
      ...[
        ["apple", "demo-specimen-apple-1", "Apple A-01", 41.58735, -93.62605, "M111", "Liberty"],
        ["sugar-maple", "demo-specimen-maple-1", "Maple M-01", 41.58755, -93.6262, "Seedling", ""],
        ["pecan", "demo-specimen-pecan-1", "Pecan P-01", 41.58775, -93.62635, "Seedling", "Pawnee"],
      ].map(([plantId, specimenId, tag, latitude, longitude, rootstock, graft]) => ({ id: specimenId, homesteadId: "demo", tag, plantId, varietyId: plantId === "sugar-maple" ? "sugar-maple-generic" : null, rootstock, graft, source: "Synthetic nursery record", pollinationGroup: "", acquisitionDate: isoDate(stamp, -745), plantingDate: isoDate(stamp, -730), growingAreaId: "demo-seed-orchard", placementId: `demo-placement-${plantId}`, locationLabel: `${tag} map point`, coordinates: { latitude, longitude, accuracyMeters: null, source: "map", capturedAt: createdAt }, coordinateHistory: [{ latitude, longitude, accuracyMeters: null, source: "map", capturedAt: createdAt }], status: "alive", predecessorSpecimenId: null, replacementSpecimenId: null, observations: [{ id: `${specimenId}-observation`, kind: "observation", date: isoDate(stamp, -14), value: "Synthetic seasonal health check.", taskId: null, calendarEventId: null }], createdAt, updatedAt: createdAt, archivedAt: null })),
    ],
    plans: gardenPlans,
    riskObservations: [{ id: "demo-garden-observation-aphids", homesteadId: "demo", growingAreaId: "demo-seed-growing-area", cropPlanId: "demo-garden-plan-tomato", placementId: null, specimenId: null, observedOn: isoDate(stamp, -1), notes: "Synthetic observation: a few curled growing tips and small insects under two leaves.", symptomTags: ["curled growth"], riskId: "garden-risk-aphids-v1", identification: "suspected", identificationSource: "", photoDocumentIds: [], createdAt, updatedAt: createdAt }],
    mitigationPlans: [{ id: "demo-garden-mitigation-scout", observationId: "demo-garden-observation-aphids", riskId: "garden-risk-aphids-v1", mitigationId: "garden-mitigation-scout-aphids-v1", homesteadId: "demo", growingAreaId: "demo-seed-growing-area", cropPlanId: "demo-garden-plan-tomato", placementId: null, specimenId: null, practice: "organic", plannedDate: isoDate(stamp, 1), status: "draft", snapshot: { contentPackVersion: "2026.07.19.4", ruleVersion: "garden-risk-rules-v1", inputSnapshot: { synthetic: true }, missingInformation: [], confidence: "medium", evidenceSourceIds: ["psu-ipm-garden-insects"], regionalScope: ["north-america"], explanation: "Synthetic advisory response for demo review; no Task or Calendar work exists until acceptance." }, taskId: null, scheduleId: null, calendarEventId: null, acceptedAt: null, completedAt: null, treatmentNotes: "", createdAt, updatedAt: createdAt }],
  };

  const assets = [
    {
      id: "demo-seed-asset-tractor",
      homesteadId: "demo",
      assetTypeId: "utility-tractor",
      configurationSchemaVersion: 1,
      name: "Pine Hollow utility tractor",
      description: "Utility tractor used in the maintenance walkthrough.",
      assetTag: "DEMO-ASSET-01",
      parentAssetId: null,
      relationshipType: null,
      currentLocation: "Example equipment shed",
      ownershipStatus: "owned",
      lifecycleStatus: "active",
      conditionRating: "good",
      acquisitionDate: "2024-04-15",
      inServiceDate: "2024-04-18",
      acquisitionCostCents: 1850000,
      currentEstimatedValueCents: null,
      attributes: { manufacturer: "Hearthland Equipment", model: "Field 40", "model-year": "2024" },
      createdAt,
      updatedAt: createdAt,
      archivedAt: null,
    },
  ];

  const participants = [
    {
      id: "demo-seed-participant-keeper",
      accountId: "demo-seed-participant-keeper",
      displayName: "Demo Keeper",
      color: "#52735f",
      type: "owner",
      active: true,
      updatedAt: createdAt,
      inactiveLabel: "Demo Keeper",
    },
  ];

  const climate = {
    latitude: 41.5868,
    longitude: -93.6250,
    hemisphere: "north",
    hardinessZone: "6b",
    zoneNumber: 6,
    zoneBand: "b",
    lastSpringFrost: isoDate(stamp, -65),
    firstFallFrost: isoDate(stamp, 105),
    averageLastSpringFrost: isoDate(stamp, -65),
    averageFirstFallFrost: isoDate(stamp, 105),
    seasonLengthDays: 170,
    medianGrowingSeasonDays: 170,
    climateFramework: { id: "usda-2023", label: "USDA Plant Hardiness Zone Map (2023)" },
    source: { provider: "Demo fixture profile", description: "Fixture climate inputs for the Garden planning walkthrough." },
    calculatedAt: createdAt,
    overrides: {},
    updatedAt: createdAt,
  };

  const weather = {
    provider: "open_meteo", location: "Pine Hollow Demo Farm", temperature: 58, apparentTemperature: 56, high: 67, low: 39, rainChance: 60, windSpeed: 9, weatherCode: 3, unit: "°F", windUnit: "mph", fetchedAt: createdAt, stale: false,
    daily: [
      { date: today, high: 67, low: 39, rainChance: 60, windSpeed: 9, weatherCode: 3 },
      { date: tomorrow, high: 71, low: 42, rainChance: 20, windSpeed: 8, weatherCode: 1 },
      { date: later, high: 75, low: 49, rainChance: 10, windSpeed: 7, weatherCode: 1 },
    ],
  };
  const weatherHistory = [
    { id: "demo-weather-yesterday", provider: "open_meteo", location: "Pine Hollow Demo Farm", temperature: 55, apparentTemperature: 53, high: 64, low: 37, rainChance: 55, windSpeed: 11, unit: "°F", windUnit: "mph", fetchedAt: new Date(stamp.getTime() - 86_400_000).toISOString() },
    { id: "demo-weather-two-days", provider: "open_meteo", location: "Pine Hollow Demo Farm", temperature: 62, apparentTemperature: 62, high: 72, low: 45, rainChance: 15, windSpeed: 6, unit: "°F", windUnit: "mph", fetchedAt: new Date(stamp.getTime() - 172_800_000).toISOString() },
  ];
  const records: Record<string, string> = {
    "homestead.chores.v1": JSON.stringify(tasks),
    "hearthland.calendar.events.v1": JSON.stringify(events),
    "homestead.livestock.animals.full": JSON.stringify(animals),
    "homestead.livestock.history.v1": JSON.stringify([]),
    "homestead.livestock.groups.v1": JSON.stringify([]),
    "homestead.livestock.count-adjustments.v1": JSON.stringify([]),
    "homestead.livestock.health.v1": JSON.stringify([]),
    "homestead.livestock.breeding.v1": JSON.stringify([]),
    "homestead.livestock.incubation.v1": JSON.stringify([]),
    "homestead.livestock.offspring.v1": JSON.stringify([]),
    "homestead.livestock.production.v1": JSON.stringify([]),
    "homestead.livestock.production-corrections.v1": JSON.stringify([]),
    "hearthland.garden.growing-areas.v2": JSON.stringify(growingAreaDocument),
    "hearthland.garden.climate.v1": JSON.stringify(climate),
    "hearthland.garden.records.v1": JSON.stringify(gardenRecords),
    "hearthland.assets.v1": JSON.stringify(assets),
    "hearthland.receipts.v1": JSON.stringify([]),
    "hearthland.expenses.v1": JSON.stringify([]),
    "hearthland.audit.v1": JSON.stringify([]),
    "hearthland.accounting-packages.v1": JSON.stringify([]),
    "hearthland.schedule.v2": JSON.stringify([]),
    "hearthland.participants.cache.v1": JSON.stringify(participants),
    "hearthland.homestead.profile.v1": JSON.stringify(profile),
    "hearthland.weather.forecast.v1": JSON.stringify(weather),
    "hearthland.weather.history.v1": JSON.stringify(weatherHistory),
  };

  return {
    kind: "homestead-demo-dataset",
    schemaVersion: DEMO_SCHEMA_VERSION,
    seedVersion: DEMO_SEED_VERSION,
    initializedAt: createdAt,
    updatedAt: createdAt,
    records,
    meta: {
      starterRecordIds: {
        task: tasks.map((item) => item.id),
        "calendar-event": events.map((item) => item.id),
        "livestock-record": animals.map((item) => item.id),
        "growing-area": growingAreas.map((item) => item.id),
        "garden-plan": gardenPlans.map((item) => item.id),
        "garden-observation": gardenRecords.riskObservations.map((item) => item.id),
        "garden-mitigation": gardenRecords.mitigationPlans.map((item) => item.id),
        asset: assets.map((item) => item.id),
      },
    },
  };
}

export const DEMO_EXPORTABLE_RECORD_KEYS = Object.freeze([
  "homestead.chores.v1",
  "hearthland.calendar.events.v1",
  "homestead.livestock.animals.full",
  "homestead.livestock.history.v1",
  "homestead.livestock.groups.v1",
  "homestead.livestock.count-adjustments.v1",
  "homestead.livestock.health.v1",
  "homestead.livestock.breeding.v1",
  "homestead.livestock.incubation.v1",
  "homestead.livestock.offspring.v1",
  "homestead.livestock.production.v1",
  "homestead.livestock.production-corrections.v1",
  "hearthland.garden.growing-areas.v2",
  "hearthland.garden.climate.v1",
  "hearthland.garden.records.v1",
  "hearthland.assets.v1",
  "hearthland.receipts.v1",
  "hearthland.expenses.v1",
  "hearthland.audit.v1",
  "hearthland.schedule.v2",
  "hearthland.homestead.profile.v1",
  "hearthland.weather.history.v1",
]);
