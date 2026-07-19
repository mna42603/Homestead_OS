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
      title: "Water the example greenhouse starts",
      detail: "Synthetic Garden / Demo greenhouse",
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
      title: "Inspect the demo paddock fence",
      detail: "Synthetic Property / North example paddock",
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
      title: "Record sample flock egg count",
      detail: "Synthetic Livestock / Demo layers",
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
      title: "Example garden planning walk",
      description: "Synthetic event for exploring the Calendar workflow.",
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
      location: "Demo garden",
      archived: false,
      createdAt,
      updatedAt: createdAt,
    },
    {
      id: "demo-seed-event-maintenance",
      title: "Synthetic tractor inspection",
      description: "A fictional maintenance calendar entry.",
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
      location: "Example equipment shed",
      archived: false,
      createdAt,
      updatedAt: createdAt,
    },
  ];

  const animals = [
    {
      id: "demo-seed-animal-sheep",
      name: "Sample Clover",
      species: "Sheep",
      breed: "Example Katahdin",
      tag: "DEMO-SH-01",
      age: "2 years",
      sex: "Female",
      location: "Synthetic east paddock",
      weight: "128 lb",
      status: "Healthy",
      careRoutines: [],
    },
    {
      id: "demo-seed-animal-goat",
      name: "Sample Juniper",
      species: "Goat",
      breed: "Example Nigerian Dwarf",
      tag: "DEMO-GT-01",
      age: "18 months",
      sex: "Female",
      location: "Synthetic barn lot",
      weight: "62 lb",
      status: "Watch",
      careRoutines: [],
    },
    {
      id: "demo-seed-animal-poultry",
      name: "Sample Layer Flock",
      species: "Poultry",
      breed: "Example mixed layers",
      tag: "DEMO-FLOCK-01",
      age: "1 year",
      sex: "Mixed",
      location: "Synthetic mobile coop",
      weight: "Group record",
      status: "Healthy",
      careRoutines: [],
    },
  ];

  const salesAnimals = animals.map((animal, index) => ({
    ...animal,
    id: index + 1,
    weight: Number.parseInt(animal.weight, 10) || 0,
  }));

  const profile = {
    version: 1,
    name: "Pine Hollow Demo",
    address: "100 Example Lane, Sampletown, KS 66002",
    postalCode: "66002",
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
      name: "Example Kitchen Beds",
      description: "Synthetic raised beds for lifecycle and dependency feedback.",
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
  ];

  const growingAreaDocument = {
    schemaVersion: 2,
    catalogVersion: "2026.07.19",
    areas: growingAreas,
    catalogOverrides: [],
    migratedAt: createdAt,
  };

  const assets = [
    {
      id: "demo-seed-asset-tractor",
      homesteadId: "demo",
      assetTypeId: "utility-tractor",
      configurationSchemaVersion: 1,
      name: "Sample Utility Tractor",
      description: "Synthetic asset for demonstration only.",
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
      attributes: { manufacturer: "Example Works", model: "Field 40", "model-year": "2024" },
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
    hardinessZone: "6b",
    lastSpringFrost: isoDate(stamp, -65),
    firstFallFrost: isoDate(stamp, 105),
    seasonLengthDays: 170,
    updatedAt: createdAt,
  };

  const weather = {
    provider: "open_meteo",
    location: "Sampletown (synthetic)",
    temperature: 72,
    apparentTemperature: 72,
    high: 79,
    low: 58,
    rainChance: 10,
    windSpeed: 6,
    weatherCode: 1,
    unit: "°F",
    windUnit: "mph",
    fetchedAt: createdAt,
    stale: false,
    daily: [],
  };

  const records: Record<string, string> = {
    "homestead.chores.v1": JSON.stringify(tasks),
    "hearthland.calendar.events.v1": JSON.stringify(events),
    "homestead.livestock.animals.full": JSON.stringify(animals),
    "homestead.livestock.history.v1": JSON.stringify([]),
    "hearthland.animals.v1": JSON.stringify(salesAnimals),
    "hearthland.garden.growing-areas.v2": JSON.stringify(growingAreaDocument),
    "hearthland.garden.climate.v1": JSON.stringify(climate),
    "hearthland.assets.v1": JSON.stringify(assets),
    "hearthland.receipts.v1": JSON.stringify([]),
    "hearthland.expenses.v1": JSON.stringify([]),
    "hearthland.audit.v1": JSON.stringify([]),
    "hearthland.accounting-packages.v1": JSON.stringify([]),
    "hearthland.schedule.v2": JSON.stringify([]),
    "hearthland.participants.cache.v1": JSON.stringify(participants),
    "hearthland.homestead.profile.v1": JSON.stringify(profile),
    "hearthland.weather.forecast.v1": JSON.stringify(weather),
    "hearthland.weather.history.v1": JSON.stringify([]),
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
  "hearthland.animals.v1",
  "hearthland.garden.growing-areas.v2",
  "hearthland.garden.climate.v1",
  "hearthland.assets.v1",
  "hearthland.receipts.v1",
  "hearthland.expenses.v1",
  "hearthland.audit.v1",
  "hearthland.schedule.v2",
  "hearthland.homestead.profile.v1",
  "hearthland.weather.history.v1",
]);
