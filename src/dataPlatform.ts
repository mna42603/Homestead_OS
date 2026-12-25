import { localApiRequest } from "./localApi";

export const DATA_PLATFORM_SCHEMA_VERSION = 6;
export const BROWSER_MIGRATION_SOURCE_VERSION = "browser-storage.v1";
export const RETIRED_BROWSER_SOURCES_KEY = "hearthland.data-platform.cache.v1";

export type DataOwner =
  | "context" | "identity" | "settings" | "tasks" | "calendar" | "scheduling" | "audit"
  | "garden" | "property" | "livestock" | "weather" | "homeschool" | "documents" | "inventory" | "accounting";

export type DataRecord = {
  id: string;
  farmContextId: string;
  owner: DataOwner;
  recordType: string;
  schemaVersion: number;
  recordVersion: number;
  status: string;
  payload: unknown;
  sourceOwner: string | null;
  sourceRecordId: string | null;
  sourceRoutineId: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type DataWrite = {
  id: string;
  owner: DataOwner;
  recordType: string;
  schemaVersion: number;
  expectedVersion: number | null;
  status?: "active" | "archived" | "deleted";
  payload: unknown;
  sourceOwner?: string | null;
  sourceRecordId?: string | null;
  sourceRoutineId?: string | null;
};

export type DataPage = { items: DataRecord[]; nextCursor: string | null; limit: number; coverage?: "owner" | "filtered" };
export type WorkQueryInput = { owner: "tasks" | "calendar"; workView: "current" | "completed" | "archived" | "calendar"; afterId?: string; limit?: number; fromDate?: string; throughDate?: string; archived?: boolean; categoryId?: string; participantId?: string; assetId?: string; locationId?: string; maintenanceOnly?: boolean };
export type WorkQuery = WorkQueryInput & { farmContextId: string };
export type SearchQueryInput = { owner: DataOwner; search: string; afterId?: string; limit?: number };
export type SearchQuery = SearchQueryInput & { farmContextId: string };
export type DataContext = { installationId: string; farmContextId: string; restricted?: boolean; readableOwners?: DataOwner[]; writableOwners?: DataOwner[]; sharedDocuments?: Array<{ owner: DataOwner; sourceKey: string; payload: object }> };
export type DataTransactionResult = { operationId: string; records: DataRecord[]; replayed: boolean };
export type JournalEntry = { position: number; operationId: string; owner: DataOwner; recordType: string; recordId: string; recordVersion: number; action: string; changedByUserId: string | null; changedAt: string };
export type JournalPage = { items: JournalEntry[]; highWatermark: number; nextPosition: number };
export type AttachmentMetadata = { id: string; farmContextId: string; owner: DataOwner; recordId: string; fileName: string; mediaType: string; byteLength: number; contentHash: string; relativePath: string; status: string; createdAt: string };
export type DataDiagnostics = {
  status: "ok" | "degraded";
  integrity: string;
  records: number;
  history: number;
  journalHighWatermark: number;
  openDiagnostics: number;
  orphanHistory: number;
  orphanAttachments: number;
  historyMismatches: number;
  incompatibleRecords: number;
  incompleteMigrations: number;
  schemaVersion: number;
};

export class DataPlatformClient {
  context() {
    return localApiRequest<DataContext>("/api/data/context");
  }
  list(input: { farmContextId: string; owner?: DataOwner; recordType?: string; status?: string; afterId?: string; limit?: number }) {
    const query = new URLSearchParams({ farmContextId: input.farmContextId });
    if (input.owner) query.set("owner", input.owner);
    if (input.recordType) query.set("recordType", input.recordType);
    if (input.status) query.set("status", input.status);
    if (input.afterId) query.set("afterId", input.afterId);
    if (input.limit) query.set("limit", String(input.limit));
    return localApiRequest<DataPage>(`/api/data/records?${query}`);
  }

  /** Standalone projection: never use this page to replace an owner's collection. */
  async queryWork(input: WorkQuery, signal?: AbortSignal): Promise<DataPage & { coverage: "filtered" }> {
    const query = new URLSearchParams({ farmContextId: input.farmContextId, owner: input.owner, workView: input.workView });
    for (const key of ["fromDate", "throughDate", "categoryId", "participantId", "assetId", "locationId"] as const) if (input[key]) query.set(key, input[key]);
    if (input.archived !== undefined) query.set("archived", String(input.archived));
    if (input.maintenanceOnly) query.set("maintenanceOnly", "true");
    if (input.afterId) query.set("afterId", input.afterId);
    if (input.limit !== undefined) query.set("limit", String(input.limit));
    const page = await localApiRequest<DataPage>(`/api/data/records?${query}`, { signal });
    // Older hosts ignore unknown query parameters; do not silently fetch full history.
    if (page.coverage !== "filtered") throw new Error("Update the local service before loading filtered work.");
    return { ...page, coverage: "filtered" };
  }

  /** Bounded owner search. Never hydrates or replaces a complete collection. */
  async searchRecords(input: SearchQuery, signal?: AbortSignal): Promise<DataPage & { coverage: "filtered" }> {
    const query = new URLSearchParams({ farmContextId: input.farmContextId, owner: input.owner, search: input.search });
    if (input.afterId) query.set("afterId", input.afterId);
    if (input.limit !== undefined) query.set("limit", String(input.limit));
    const page = await localApiRequest<DataPage>(`/api/data/records?${query}`, { signal });
    if (page.coverage !== "filtered") throw new Error("Update the local service before searching farm records.");
    return { ...page, coverage: "filtered" };
  }

  get(id: string, farmContextId: string) {
    return localApiRequest<DataRecord>(`/api/data/records/${encodeURIComponent(id)}?farmContextId=${encodeURIComponent(farmContextId)}`);
  }

  transact(operationId: string, farmContextId: string, writes: DataWrite[]) {
    return localApiRequest<DataTransactionResult>("/api/data/transactions", {
      method: "POST",
      body: JSON.stringify({ operationId, farmContextId, writes }),
    });
  }

  diagnostics() {
    return localApiRequest<DataDiagnostics>("/api/data/diagnostics");
  }

  journal(input: { farmContextId: string; owner?: DataOwner; after?: number; limit?: number }) {
    const query = new URLSearchParams({ farmContextId: input.farmContextId });
    if (input.owner) query.set("owner", input.owner);
    if (input.after !== undefined) query.set("after", String(input.after));
    if (input.limit) query.set("limit", String(input.limit));
    return localApiRequest<JournalPage>(`/api/data/journal?${query}`);
  }

  attachments(input: { farmContextId: string; owner: DataOwner; recordId?: string }) {
    const query = new URLSearchParams({ farmContextId: input.farmContextId, owner: input.owner });
    if (input.recordId) query.set("recordId", input.recordId);
    return localApiRequest<AttachmentMetadata[]>(`/api/data/attachments?${query}`);
  }

  addAttachment(input: Omit<AttachmentMetadata, "status" | "createdAt">) {
    return localApiRequest<AttachmentMetadata>("/api/data/attachments", { method: "POST", body: JSON.stringify(input) });
  }
}

type AuthorityRule = { owner: DataOwner; test: (key: string) => boolean };
const exact = (keys: string[]) => (key: string) => keys.includes(key);
const prefix = (value: string) => (key: string) => key.startsWith(value);

export const AUTHORITATIVE_BROWSER_KEY_RULES: readonly AuthorityRule[] = Object.freeze([
  { owner: "context", test: exact(["hearthland.context.registry.v1"]) },
  { owner: "identity", test: exact(["hearthland.identity.v1", "hearthland.participants.cache.v1"]) },
  { owner: "identity", test: exact(["hearthland.authorization.v1"]) },
  { owner: "settings", test: exact(["hearthland.settings.v1", "hearthland.homestead.profile.v1", "hearthland.weather.config.v1", "hearthland.land.map-settings.v1", "homestead.onboarding.location.v1", "homestead.onboarding.progress.v1"]) },
  { owner: "tasks", test: exact(["homestead.chores.v1"]) },
  { owner: "calendar", test: exact(["hearthland.calendar.events.v1", "hearthland.event-plans.v1"]) },
  { owner: "scheduling", test: exact(["hearthland.schedule.v2"]) },
  { owner: "audit", test: exact(["hearthland.audit.v1"]) },
  { owner: "garden", test: prefix("hearthland.garden.") },
  { owner: "property", test: key => key.startsWith("hearthland.land.") && key !== "hearthland.land.map-settings.v1" },
  { owner: "livestock", test: key =>
    key.startsWith("homestead.livestock.") ||
    ["homestead.poultry.animals.v1", "hearthland.poultry.animals.v1", "homestead.poultry.flocks.v1"].includes(key)
  },
  { owner: "weather", test: exact(["hearthland.weather.history.v1"]) },
  { owner: "homeschool", test: prefix("hearthland.homeschool.") },
  { owner: "documents", test: prefix("hearthland.documents.") },
  { owner: "inventory", test: prefix("hearthland.inventory.") },
  { owner: "accounting", test: exact(["hearthland.assets.v1", "hearthland.receipts.v1", "hearthland.expenses.v1", "hearthland.accounting.packages.v1", "hearthland.accounting-packages.v1"]) },
]);

// Notification read/snooze flags are browser-local presentation preferences,
// not authoritative farm records. Keep them mutable across SQLite cutover.
const ignored = (key: string) =>
  key.includes(".cache.") ||
  // These adapter records are local consent/diagnostics, never transferable farm authority.
  ["hearthland.external-consent.v1", "hearthland.external-consent-history.v1", "hearthland.external-health.v1", "hearthland.external-rate-limit.v1"].includes(key) ||
  ["hearthland.notifications.v1", "hearthland.weather.forecast.v1", "homestead.onboarding.migration.v1", "homestead.walkthrough.v1", "homestead.migration.installed-only.v1"].includes(key) ||
  key.startsWith("homestead.demo.") ||
  key.startsWith("hearthland.demo.") ||
  key.startsWith("hearthland.auth.");

function ownerFor(key: string): DataOwner | null {
  const matches = AUTHORITATIVE_BROWSER_KEY_RULES.filter(rule => rule.test(key));
  if (matches.length > 1) throw new Error(`Storage key ${key} has competing owners: ${matches.map(match => match.owner).join(", ")}.`);
  return matches[0]?.owner ?? null;
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

export async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

const recordType = (key: string) => key.replace(/^(hearthland|homestead)\./, "").replace(/\.v\d+(\.\w+)?$/, "").replace(/[^a-z0-9]+/gi, "-");
const sourceId = (value: unknown, index: number) =>
  value && typeof value === "object" && typeof (value as Record<string, unknown>).id === "string"
    ? String((value as Record<string, unknown>).id)
    : `document-${index + 1}`;
export const browserStableRecordId = (farmContextId: string, owner: DataOwner, key: string, id: string) =>
  [farmContextId, owner, key, id].map(encodeURIComponent).join(":");

export type BrowserMigrationItem = {
  storageKey: string;
  contentHash: string;
  authoritativeOwner: DataOwner;
  records: DataWrite[];
};
export type BrowserMigrationPlan = {
  runId: string;
  sourceVersion: typeof BROWSER_MIGRATION_SOURCE_VERSION;
  farmContextId: string;
  state: "ready" | "blocked";
  items: BrowserMigrationItem[];
  errors: string[];
};

export async function planBrowserMigration(storage: Pick<Storage, "length" | "key" | "getItem">, farmContextId: string): Promise<BrowserMigrationPlan> {
  const errors: string[] = [];
  const items: BrowserMigrationItem[] = [];
  let retired: Record<string, string> = {};
  try {
    retired = JSON.parse(storage.getItem(RETIRED_BROWSER_SOURCES_KEY) ?? "{}") as Record<string, string>;
  } catch {
    errors.push("The retired browser-source ledger is unreadable.");
  }
  const keys = Array.from({ length: storage.length }, (_, index) => storage.key(index)).filter((key): key is string => Boolean(key)).sort();
  for (const storageKey of keys) {
    if (ignored(storageKey)) continue;
    let owner: DataOwner | null;
    try { owner = ownerFor(storageKey); }
    catch (error) { errors.push(error instanceof Error ? error.message : String(error)); continue; }
    if (!owner) {
      if (/^(hearthland|homestead)\./.test(storageKey)) errors.push(`Storage key ${storageKey} has no authoritative owner.`);
      continue;
    }
    const raw = storage.getItem(storageKey);
    if (raw === null) continue;
    let decoded: unknown;
    try { decoded = JSON.parse(raw); }
    catch { errors.push(`Storage key ${storageKey} contains unreadable JSON; no migration writes were planned.`); continue; }
    const contentHash = await sha256(canonical(decoded));
    if (retired[storageKey]) {
      if (retired[storageKey] !== contentHash) errors.push(`Retired browser source ${storageKey} changed after SQLite cutover.`);
      continue;
    }
    const values = Array.isArray(decoded) ? decoded : [decoded];
    if (values.some(value => !value || typeof value !== "object" || Array.isArray(value))) {
      errors.push(`Storage key ${storageKey} contains a non-record value; no migration writes were planned.`);
      continue;
    }
    const writes = values.map((payload, index): DataWrite => {
      const originalId = sourceId(payload, index);
      return {
        id: browserStableRecordId(farmContextId, owner!, storageKey, originalId),
        owner: owner!,
        recordType: recordType(storageKey),
        schemaVersion: DATA_PLATFORM_SCHEMA_VERSION,
        expectedVersion: 0,
        payload,
        sourceOwner: owner,
        sourceRecordId: originalId,
        sourceRoutineId: null,
      };
    });
    items.push({ storageKey, contentHash, authoritativeOwner: owner, records: writes });
  }
  const fingerprint = await sha256(canonical(items.map(item => [item.storageKey, item.contentHash])));
  return {
    runId: `browser:${farmContextId}:${fingerprint.slice(0, 24)}`,
    sourceVersion: BROWSER_MIGRATION_SOURCE_VERSION,
    farmContextId,
    state: errors.length ? "blocked" : "ready",
    items,
    errors,
  };
}

export type BrowserMigrationResult = { runId: string; imported: number; skipped: number };

export async function executeBrowserMigration(plan: BrowserMigrationPlan): Promise<BrowserMigrationResult> {
  if (plan.state !== "ready" || plan.errors.length) throw new Error("Browser migration is blocked; no writes were sent.");
  return localApiRequest<BrowserMigrationResult>("/api/data/migrations/browser", {
    method: "POST",
    body: JSON.stringify({ runId: plan.runId, sourceVersion: plan.sourceVersion, items: plan.items }),
  });
}
