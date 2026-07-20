import {
  DEMO_DISCLOSURE_VERSION,
  DEMO_SCHEMA_VERSION,
  DEMO_SEED_VERSION,
  demoCapabilityRegistry,
} from "./demoRegistry";
import {
  createDemoSeed,
  DEMO_EXPORTABLE_RECORD_KEYS,
  DEMO_NATIVE_SESSION_KEY,
  DEMO_NATIVE_STORAGE_KEY,
  type DemoAcknowledgement,
  type DemoDataset,
} from "./demoSeed";

export type DemoStorageState =
  | { state: "ready" }
  | { state: "incompatible" | "unavailable"; message: string };

export type DemoTroubleshootingExport = {
  kind: "homestead-demo-troubleshooting-export";
  warning: string;
  conversionPackage: false;
  exportedAt: string;
  registry: {
    buildVersion: string;
    buildId: string;
    schemaVersion: number;
    seedVersion: string;
    disclosureVersion: string;
  };
  records: Record<string, unknown>;
  starterRecordIds: Record<string, string[]>;
};

export class DemoDataIncompatibleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DemoDataIncompatibleError";
  }
}

type Clock = () => Date;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function recordStrings(value: unknown): Record<string, string> {
  if (!isRecord(value)) throw new DemoDataIncompatibleError("The demo record collection is not readable.");
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item !== "string") throw new DemoDataIncompatibleError(`Demo record ${key} has an incompatible format.`);
    result[key] = item;
  }
  return result;
}

function migrateGardenRecords(records: Record<string, string>, stamp: string) {
  const legacyKey = "hearthland.garden.growing-areas.v1";
  const nextKey = "hearthland.garden.growing-areas.v2";
  if (records[nextKey]) return records;
  let legacy: unknown[] = [];
  try { const parsed = JSON.parse(records[legacyKey] ?? "[]"); legacy = Array.isArray(parsed) ? parsed : []; } catch { legacy = []; }
  const areas = legacy.filter(isRecord).map((area) => {
    const dimensions = isRecord(area.dimensions) ? Object.fromEntries(Object.entries(area.dimensions).map(([id, raw]) => {
      if (isRecord(raw)) return [id, raw];
      const value = Number(raw) || 0, unit = id === "depth" ? "in" : id === "containerVolume" ? "gal" : ["siteCount", "levelCount"].includes(id) ? "count" : "ft";
      return [id, { value, unit, normalized: id === "depth" ? value / 12 : value }];
    })) : {};
    const status = area.status === "archived" ? "archived" : typeof area.status === "string" ? area.status : "active";
    return { ...area, description: typeof area.description === "string" ? area.description : "", configurationSchemaVersion: 2, status, shape: typeof area.shape === "string" ? area.shape : "rectangle", dimensions, capacity: area.capacity ?? null, parentAreaId: area.parentAreaId ?? null, mapLocationId: area.mapLocationId ?? null, tags: Array.isArray(area.tags) ? area.tags : [], archivedAt: status === "archived" ? area.archivedAt ?? stamp : null, source: isRecord(area.source) ? area.source : { kind: "migration", sourceId: null } };
  });
  const next: Record<string, string> = { ...records, [nextKey]: JSON.stringify({ schemaVersion: 2, catalogVersion: "2026.07.19", areas, catalogOverrides: [], migratedAt: stamp }) };
  delete next[legacyKey];
  return next;
}

function migrateGardenRiskRecords(records: Record<string, string>) {
  const key = "hearthland.garden.records.v1";
  if (!records[key]) return records;
  try {
    const document = JSON.parse(records[key]);
    if (!isRecord(document)) return records;
    return { ...records, [key]: JSON.stringify({ ...document, schemaVersion: 2, placements: Array.isArray(document.placements) ? document.placements : [], specimens: Array.isArray(document.specimens) ? document.specimens : [], plans: Array.isArray(document.plans) ? document.plans : [], riskObservations: Array.isArray(document.riskObservations) ? document.riskObservations : [], mitigationPlans: Array.isArray(document.mitigationPlans) ? document.mitigationPlans : [] }) };
  } catch { return records; }
}

export function migrateDemoDataset(value: unknown, now: Clock = () => new Date()): DemoDataset {
  if (!isRecord(value) || value.kind !== "homestead-demo-dataset") {
    throw new DemoDataIncompatibleError("This browser contains an unrecognized demo dataset.");
  }
  const schemaVersion = Number(value.schemaVersion);
  if (!Number.isInteger(schemaVersion) || schemaVersion < 0) {
    throw new DemoDataIncompatibleError("The demo schema version is missing or invalid.");
  }
  if (schemaVersion > DEMO_SCHEMA_VERSION) {
    throw new DemoDataIncompatibleError(
      `This browser has demo schema ${schemaVersion}, but this build supports schema ${DEMO_SCHEMA_VERSION}. Export before changing builds or resetting.`,
    );
  }

  let working = { ...value } as Record<string, unknown>;
  let version = schemaVersion;
  while (version < DEMO_SCHEMA_VERSION) {
    if (version === 0) {
      const stamp = now().toISOString();
      working = {
        ...working,
        schemaVersion: 1,
        seedVersion: typeof working.seedVersion === "string" ? working.seedVersion : "legacy-demo-seed",
        initializedAt: typeof working.initializedAt === "string" ? working.initializedAt : stamp,
        updatedAt: stamp,
        records: recordStrings(working.records),
        meta: isRecord(working.meta)
          ? { ...working.meta, starterRecordIds: isRecord(working.meta.starterRecordIds) ? working.meta.starterRecordIds : {} }
          : { starterRecordIds: {} },
      };
      version = 1;
      continue;
    }
    if (version === 1) {
      const stamp = now().toISOString();
      working = { ...working, schemaVersion: 2, updatedAt: stamp, records: migrateGardenRecords(recordStrings(working.records), stamp) };
      version = 2;
      continue;
    }
    if (version === 2) {
      const stamp = now().toISOString();
      working = { ...working, schemaVersion: 3, updatedAt: stamp, records: migrateGardenRiskRecords(recordStrings(working.records)) };
      version = 3;
      continue;
    }
    throw new DemoDataIncompatibleError(`No compatible migration exists for demo schema ${version}.`);
  }

  const meta = isRecord(working.meta) ? working.meta : {};
  const starterRecordIds = isRecord(meta.starterRecordIds)
    ? Object.fromEntries(
        Object.entries(meta.starterRecordIds).map(([key, ids]) => [
          key,
          Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [],
        ]),
      )
    : {};

  const acknowledgement = isRecord(meta.acknowledgement)
    && typeof meta.acknowledgement.version === "string"
    && typeof meta.acknowledgement.timestamp === "string"
      ? {
          version: meta.acknowledgement.version,
          timestamp: meta.acknowledgement.timestamp,
        }
      : undefined;

  return {
    kind: "homestead-demo-dataset",
    schemaVersion: DEMO_SCHEMA_VERSION,
    seedVersion: typeof working.seedVersion === "string" ? working.seedVersion : DEMO_SEED_VERSION,
    initializedAt: typeof working.initializedAt === "string" ? working.initializedAt : now().toISOString(),
    updatedAt: typeof working.updatedAt === "string" ? working.updatedAt : now().toISOString(),
    records: recordStrings(working.records),
    meta: {
      starterRecordIds,
      ...(acknowledgement ? { acknowledgement } : {}),
      ...(typeof meta.lastExportAt === "string" ? { lastExportAt: meta.lastExportAt } : {}),
    },
  };
}

function isolatedStorage(
  getRecords: () => Record<string, string>,
  persist: () => void,
  readOnly = false,
): Storage {
  return {
    get length() {
      return Object.keys(getRecords()).length;
    },
    clear() {
      if (readOnly) throw new DemoDataIncompatibleError("Demo storage is unavailable until the incompatibility is resolved.");
      for (const key of Object.keys(getRecords())) delete getRecords()[key];
      persist();
    },
    getItem(key: string) {
      return Object.prototype.hasOwnProperty.call(getRecords(), key) ? getRecords()[key] : null;
    },
    key(index: number) {
      return Object.keys(getRecords()).sort()[index] ?? null;
    },
    removeItem(key: string) {
      if (readOnly) throw new DemoDataIncompatibleError("Demo storage is unavailable until the incompatibility is resolved.");
      delete getRecords()[key];
      persist();
    },
    setItem(key: string, value: string) {
      if (readOnly) throw new DemoDataIncompatibleError("Demo storage is unavailable until the incompatibility is resolved.");
      getRecords()[key] = String(value);
      persist();
    },
  };
}

function sanitizeForExport(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sanitizeForExport);
  if (!isRecord(value)) return value;
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value)) {
    if (/(?:password|passphrase|token|secret|credential|authorization|api.?key|cookie)/i.test(key)) continue;
    result[key] = sanitizeForExport(item);
  }
  return result;
}

function parsedExportRecords(dataset: DemoDataset) {
  const records: Record<string, unknown> = {};
  for (const key of DEMO_EXPORTABLE_RECORD_KEYS) {
    const raw = dataset.records[key];
    if (raw === undefined) continue;
    try {
      records[key] = sanitizeForExport(JSON.parse(raw));
    } catch {
      records[key] = "[unreadable demo record omitted]";
    }
  }
  return records;
}

export type DemoStorageRuntime = {
  state: DemoStorageState;
  nativeKey: string;
  sessionNativeKey: string;
  acknowledgement(): DemoAcknowledgement | null;
  acknowledgementCurrent(): boolean;
  acknowledge(): DemoAcknowledgement;
  lastExportAt(): string | null;
  createExport(): DemoTroubleshootingExport;
  downloadExport(documentRef?: Document): DemoTroubleshootingExport;
  downloadRaw(documentRef?: Document): void;
  reset(): void;
  datasetSnapshot(): DemoDataset | null;
  destroy(): void;
};

let installedRuntime: DemoStorageRuntime | null = null;

export function installDemoStorage(
  windowRef: Window = window,
  now: Clock = () => new Date(),
): DemoStorageRuntime {
  if (installedRuntime) return installedRuntime;

  const nativeLocal = windowRef.localStorage;
  const nativeSession = windowRef.sessionStorage;
  const localDescriptor = Object.getOwnPropertyDescriptor(windowRef, "localStorage");
  const sessionDescriptor = Object.getOwnPropertyDescriptor(windowRef, "sessionStorage");
  let dataset: DemoDataset | null = null;
  let sessionRecords: Record<string, string> = {};
  let rawIncompatible = "";
  let state: DemoStorageState = { state: "ready" };

  try {
    const raw = nativeLocal.getItem(DEMO_NATIVE_STORAGE_KEY);
    if (raw === null) {
      dataset = createDemoSeed(now());
      nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
    } else {
      rawIncompatible = raw;
      dataset = migrateDemoDataset(JSON.parse(raw), now);
      nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
    }
    const rawSession = nativeSession.getItem(DEMO_NATIVE_SESSION_KEY);
    sessionRecords = rawSession ? recordStrings(JSON.parse(rawSession)) : {};
  } catch (error) {
    state = {
      state: error instanceof DemoDataIncompatibleError ? "incompatible" : "unavailable",
      message: error instanceof Error ? error.message : "Browser demo storage is unavailable.",
    };
  }

  const localProxy = isolatedStorage(
    () => dataset?.records ?? {},
    () => {
      if (!dataset) return;
      dataset.updatedAt = now().toISOString();
      nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
    },
    state.state !== "ready",
  );
  const sessionProxy = isolatedStorage(
    () => sessionRecords,
    () => nativeSession.setItem(DEMO_NATIVE_SESSION_KEY, JSON.stringify(sessionRecords)),
    state.state !== "ready",
  );

  try {
    Object.defineProperty(windowRef, "localStorage", { configurable: true, value: localProxy });
    Object.defineProperty(windowRef, "sessionStorage", { configurable: true, value: sessionProxy });
  } catch (error) {
    state = {
      state: "unavailable",
      message: error instanceof Error ? error.message : "The browser does not allow isolated demo storage.",
    };
  }

  const restore = (name: "localStorage" | "sessionStorage", descriptor?: PropertyDescriptor) => {
    if (descriptor) Object.defineProperty(windowRef, name, descriptor);
    else delete (windowRef as unknown as Record<string, unknown>)[name];
  };

  const triggerDownload = (payload: string, fileName: string, documentRef: Document) => {
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = documentRef.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const runtime: DemoStorageRuntime = {
    state,
    nativeKey: DEMO_NATIVE_STORAGE_KEY,
    sessionNativeKey: DEMO_NATIVE_SESSION_KEY,
    acknowledgement: () => dataset?.meta.acknowledgement ?? null,
    acknowledgementCurrent: () => dataset?.meta.acknowledgement?.version === DEMO_DISCLOSURE_VERSION,
    acknowledge: () => {
      if (!dataset) throw new DemoDataIncompatibleError("The demo disclosure cannot be acknowledged while storage is unavailable.");
      const acknowledgement = {
        version: DEMO_DISCLOSURE_VERSION,
        timestamp: now().toISOString(),
      };
      dataset.meta.acknowledgement = acknowledgement;
      dataset.updatedAt = acknowledgement.timestamp;
      nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
      return acknowledgement;
    },
    lastExportAt: () => dataset?.meta.lastExportAt ?? null,
    createExport: () => {
      if (!dataset) throw new DemoDataIncompatibleError("The incompatible dataset can only be downloaded as raw preservation data.");
      return {
        kind: "homestead-demo-troubleshooting-export",
        warning: "Temporary browser-local preservation export only. This is not a supported full-install conversion package.",
        conversionPackage: false,
        exportedAt: now().toISOString(),
        registry: {
          buildVersion: demoCapabilityRegistry.buildVersion,
          buildId: demoCapabilityRegistry.buildId,
          schemaVersion: demoCapabilityRegistry.schemaVersion,
          seedVersion: dataset.seedVersion,
          disclosureVersion: demoCapabilityRegistry.disclosureVersion,
        },
        records: parsedExportRecords(dataset),
        starterRecordIds: dataset.meta.starterRecordIds,
      };
    },
    downloadExport: (documentRef = document) => {
      const value = runtime.createExport();
      triggerDownload(
        JSON.stringify(value, null, 2),
        `homestead-demo-${value.exportedAt.slice(0, 10)}.json`,
        documentRef,
      );
      if (dataset) {
        dataset.meta.lastExportAt = value.exportedAt;
        dataset.updatedAt = value.exportedAt;
        nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
      }
      return value;
    },
    downloadRaw: (documentRef = document) => {
      triggerDownload(
        rawIncompatible || nativeLocal.getItem(DEMO_NATIVE_STORAGE_KEY) || "{}",
        `homestead-demo-incompatible-${now().toISOString().slice(0, 10)}.json`,
        documentRef,
      );
    },
    reset: () => {
      dataset = createDemoSeed(now());
      sessionRecords = {};
      nativeLocal.setItem(DEMO_NATIVE_STORAGE_KEY, JSON.stringify(dataset));
      nativeSession.setItem(DEMO_NATIVE_SESSION_KEY, JSON.stringify(sessionRecords));
      state = { state: "ready" };
      runtime.state = state;
    },
    datasetSnapshot: () => dataset ? structuredClone(dataset) : null,
    destroy: () => {
      restore("localStorage", localDescriptor);
      restore("sessionStorage", sessionDescriptor);
      if (installedRuntime === runtime) installedRuntime = null;
    },
  };

  installedRuntime = runtime;
  return runtime;
}

export function getDemoStorageRuntime() {
  if (!installedRuntime) throw new Error("Demo storage has not been installed.");
  return installedRuntime;
}
