import { gardenDocumentKeys, splitGardenDocument, joinGardenDocument, isPartitionedGardenDocument } from "./gardenDocumentParts";
import { isUntouchedBootstrapDefault } from "./bootstrapDefaults";
import {
  DATA_PLATFORM_SCHEMA_VERSION,
  DataPlatformClient,
  RETIRED_BROWSER_SOURCES_KEY,
  browserStableRecordId,
  executeBrowserMigration,
  planBrowserMigration,
  type BrowserMigrationPlan,
  type DataContext,
  type DataOwner,
  type DataPage,
  type DataRecord,
  type DataTransactionResult,
  type DataWrite,
  type SearchQuery,
  type WorkQuery,
} from "./dataPlatform";
import { clearCompatibilityFallback, markCompatibilityFallback, shouldSkipFallbackReimport } from "./startupCompatibility";

export type OwnerLoadState = "pending" | "loading" | "ready" | "error" | "denied";
export type PlatformRuntimeState = "compatibility" | "starting" | "authoritative" | "blocked";
export type SourceRecordChange = { owner: DataOwner; sourceKey: string; recordType: string; value: object; expectedVersion: number; status?: "active" | "deleted" };
export const INSTALLED_RECORDS_ONLY_KEY = "homestead.migration.installed-only.v1";

type RuntimeClient = {
  context(): Promise<DataContext>;
  list(input: { farmContextId: string; owner?: DataOwner; recordType?: string; status?: string; afterId?: string; limit?: number }): Promise<DataPage>;
  transact(operationId: string, farmContextId: string, writes: DataWrite[]): Promise<DataTransactionResult>;
  migrate(plan: BrowserMigrationPlan): Promise<unknown>;
  queryWork?(input: WorkQuery, signal?: AbortSignal): Promise<DataPage>;
  searchRecords?(input: SearchQuery, signal?: AbortSignal): Promise<DataPage>;
  get?(id: string, farmContextId: string): Promise<DataRecord>;
};

const defaultClient = (): RuntimeClient => {
  const client = new DataPlatformClient();
  return {
    context: () => client.context(),
    list: input => client.list(input),
    transact: (operationId, farmContextId, writes) => client.transact(operationId, farmContextId, writes),
    migrate: plan => executeBrowserMigration(plan),
    queryWork: (input, signal) => client.queryWork(input, signal),
    searchRecords: (input, signal) => client.searchRecords(input, signal),
    get: (id, farm) => client.get(id, farm),
  };
};

const platformOwners: DataOwner[] = ["context", "identity", "settings", "tasks", "calendar", "scheduling", "audit", "garden", "property", "livestock", "weather", "homeschool", "documents", "inventory", "accounting"];
const sourceKeys: Partial<Record<DataOwner, string>> = {
  tasks: "homestead.chores.v1",
  calendar: "hearthland.calendar.events.v1",
  scheduling: "hearthland.schedule.v2",
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

const payloadId = (value: unknown) =>
  value && typeof value === "object" && typeof (value as Record<string, unknown>).id === "string"
    ? String((value as Record<string, unknown>).id)
    : null;

export class DataPlatformRuntime {
  state: PlatformRuntimeState = "compatibility";
  error: string | null = null;
  compatibilityFallback = false;
  get usesPagedWork() { return this.state !== "compatibility" && this.deferSecondary && Boolean(this.client.queryWork); }
  async queryWork(input: Omit<WorkQuery, "farmContextId">, signal?: AbortSignal): Promise<DataPage> {
    const context = this.contextValue;
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (!context || !this.client.queryWork) throw new Error("The work service is not ready.");
    if (!this.canReadOwner(input.owner)) return { items: [], nextCursor: null, limit: input.limit ?? 100, coverage: "filtered" };
    const generation = this.sessionGeneration;
    const page = await this.client.queryWork({ ...input, farmContextId: context.farmContextId } as WorkQuery, signal);
    if (this.discarded || generation !== this.sessionGeneration) throw new Error("Account records were cleared. Reload before reading.");
    if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
    if (page.coverage !== "filtered" || page.items.some(record => record.owner !== input.owner || record.farmContextId !== context.farmContextId)) throw new Error("The work response did not match the requested scope.");
    if (page.items.some(record => (this.records.get(record.owner)?.get(record.id)?.recordVersion ?? 0) > record.recordVersion)) throw new Error("Work changed while loading. Retry this page.");
    this.acceptReadRecords(page.items);
    return page;
  }
  async searchRecords(input: Omit<SearchQuery, "farmContextId">, signal?: AbortSignal): Promise<DataPage> {
    const context = this.contextValue;
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (!context || !this.client.searchRecords) throw new Error("The work service is not ready.");
    if (!this.canReadOwner(input.owner)) return { items: [], nextCursor: null, limit: input.limit ?? 100, coverage: "filtered" };
    const generation = this.sessionGeneration;
    const page = await this.client.searchRecords({ ...input, farmContextId: context.farmContextId }, signal);
    if (this.discarded || generation !== this.sessionGeneration) throw new Error("Account records were cleared. Reload before reading.");
    if (signal?.aborted) throw new DOMException("The request was cancelled.", "AbortError");
    if (page.coverage !== "filtered" || page.items.some(record => record.owner !== input.owner || record.farmContextId !== context.farmContextId)) throw new Error("The search response did not match the requested scope.");
    this.acceptReadRecords(page.items);
    return page;
  }
  private acceptReadRecords(items: DataRecord[]) {
    if (this.discarded) return;
    for (const record of items) {
      const records = this.records.get(record.owner) ?? new Map<string, DataRecord>();
      const prior = records.get(record.id);
      if (!prior || prior.recordVersion <= record.recordVersion) records.set(record.id, structuredClone(record));
      this.records.set(record.owner, records);
    }
  }
  cachedSourceRecord<T extends object>(owner: DataOwner, sourceKey: string, id: string): T | null {
    if (!this.contextValue || !this.canReadOwner(owner)) return null;
    const optimistic = this.sourceViews.get(`${owner}:${sourceKey}`)?.find(value => payloadId(value) === id);
    if (optimistic) return structuredClone(optimistic as T);
    const record = this.records.get(owner)?.get(browserStableRecordId(this.contextValue.farmContextId, owner, sourceKey, id));
    return record?.status === "active" ? structuredClone(record.payload as T) : null;
  }
  async fetchSourceRecord<T extends object>(owner: DataOwner, sourceKey: string, id: string): Promise<T> {
    if (!this.contextValue || !this.client.get || !this.canReadOwner(owner)) throw new Error("This record is not available.");
    const record = await this.client.get(browserStableRecordId(this.contextValue.farmContextId, owner, sourceKey, id), this.contextValue.farmContextId);
    if (record.owner !== owner || record.farmContextId !== this.contextValue.farmContextId) throw new Error("The record did not match this farm.");
    this.acceptReadRecords([record]);
    const value = this.cachedSourceRecord<T>(owner, sourceKey, id);
    if (!value) throw new Error("This record is no longer available.");
    return value;
  }
  async ensureWorkOwners() {
    if (this.state === "compatibility") return;
    await Promise.all((["tasks", "calendar", "scheduling"] as DataOwner[]).map(owner => this.ensureOwner(owner)));
  }
  private readonly readySources = new Set<string>();
  private activeReads = 0;
  private readonly waitingReads: Array<() => void> = [];
  isSourceReady(owner: DataOwner, sourceKey: string) { return this.isOwnerReady(owner) || this.readySources.has(`${owner}:${sourceKey}`); }
  private async loadWorkReferences() {
    const generation = this.sessionGeneration;
    const sources: Array<[DataOwner,string,string[]]> = [["accounting","hearthland.assets.v1",["asset","assets"]],["property","hearthland.land.features.v1",["farm-location","land-features"]]];
    await Promise.allSettled(sources.map(async ([owner,key,types]) => {
      if (!this.canReadOwner(owner)) return;
      await Promise.all(types.map(type => this.hydrate(owner,type)));
      if (generation !== this.sessionGeneration) return;
      this.readySources.add(`${owner}:${key}`);
      if (typeof window !== "undefined") window.dispatchEvent(new Event(owner === "accounting" ? "hearthland-assets-change" : "hearthland-land-change"));
    }));
  }
  private readonly ownerStates = new Map<DataOwner, OwnerLoadState>();
  private readonly ownerLoads = new Map<DataOwner, Promise<void>>();
  private readonly ownerErrors = new Map<DataOwner, Error>();
  private sessionGeneration = 0;
  private discarded = false;
  ownerState(owner: DataOwner): OwnerLoadState { return !this.canReadOwner(owner) ? "denied" : this.ownerStates.get(owner) ?? "pending"; }
  isOwnerReady(owner: DataOwner) { return this.state === "compatibility" || ["ready", "denied"].includes(this.ownerState(owner)); }
  /** Drop in-memory farm records before an account switch so a late read cannot revive them. */
  discardCachedFarm() {
    this.sessionGeneration++;
    this.discarded = true;
    this.startPromise = null;
    this.state = "starting";
    this.error = null;
    this.records.clear();
    this.views.clear();
    this.sourceViews.clear();
    this.ownerStates.clear();
    this.ownerLoads.clear();
    this.ownerErrors.clear();
    this.readySources.clear();
    this.committedAt.clear();
    this.queuedWrites.length = 0;
    this.stagedWrites = null;
  }
  async ensureOwner(owner: DataOwner): Promise<void> {
    if (this.state === "compatibility") return;
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (!this.canReadOwner(owner)) return;
    if (this.ownerStates.get(owner) === "ready") return;
    const existing = this.ownerLoads.get(owner); if (existing) return existing;
    const generation = this.sessionGeneration;
    this.ownerStates.set(owner, "loading");
    const loading = this.hydrate(owner).then(() => {
      if (generation !== this.sessionGeneration) return;
      this.ownerStates.set(owner, "ready"); this.ownerErrors.delete(owner);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("hearthland-data-owner-change"));
        if (owner === "accounting") window.dispatchEvent(new Event("hearthland-assets-change"));
        if (owner === "property") window.dispatchEvent(new Event("hearthland-land-change"));
      }
    }).catch(reason => {
      if (generation !== this.sessionGeneration) return;
      const error = reason instanceof Error ? reason : new Error(String(reason));
      this.ownerStates.set(owner, "error"); this.ownerErrors.set(owner, error); throw error;
    });
    this.ownerLoads.set(owner, loading);
    return loading;
  }
  async retryOwnerLoads() {
    const failed = [...this.ownerStates].filter(([,state]) => state === "error").map(([owner]) => owner);
    for (const owner of failed) { this.ownerLoads.delete(owner); this.ownerStates.set(owner,"pending"); }
    await Promise.all(failed.map(owner => this.ensureOwner(owner)));
  }
  requireOwners(owners: DataOwner[]) {
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (this.state === "compatibility") return;
    for (const owner of owners) if (this.ownerState(owner) === "error") throw this.ownerErrors.get(owner)!;
    const pending = owners.filter(owner => !this.isOwnerReady(owner));
    if (pending.length) throw Promise.all(pending.map(owner => this.ensureOwner(owner)));
  }
  private requireOwner(owner: DataOwner) {
    if (this.isOwnerReady(owner)) return;
    if (this.ownerStates.get(owner) === "error") throw this.ownerErrors.get(owner)!;
    throw this.ensureOwner(owner);
  }
  private contextValue: DataContext | null = null;
  private readonly records = new Map<DataOwner, Map<string, DataRecord>>();
  private commandSequence = 0;
  private readonly committedAt = new Map<string, number>();
  private readonly views = new Map<DataOwner, object[]>();
  private readonly sourceViews = new Map<string, object[]>();
  private startPromise: Promise<void> | null = null;
  private pending: Promise<void> = Promise.resolve();
  private readonly queuedWrites: Array<() => Promise<void>> = [];
  private stagedWrites: Map<string, { owner: DataOwner; sourceKey: string; recordType: string; values: object[] }> | null = null;
  get isRestricted() { return this.contextValue?.restricted === true; }
  canReadOwner(owner: DataOwner) { return !this.isRestricted || this.contextValue?.readableOwners?.includes(owner) === true; }
  canWriteOwner(owner: DataOwner) { return !this.contextValue?.writableOwners || this.contextValue.writableOwners.includes(owner); }
  recordVersion(owner: DataOwner, sourceId: string): number | null {
    const record = [...(this.records.get(owner)?.values() ?? [])].find(item => item.sourceRecordId === sourceId && item.status === "active");
    return record?.recordVersion ?? null;
  }
  acceptCommandResult(result: DataTransactionResult) {
    if (this.discarded) return;
    const sequence = ++this.commandSequence;
    const affected = new Set<DataOwner>();
    for (const record of result.records) {
      const records = this.records.get(record.owner) ?? new Map<string, DataRecord>();
      if ((records.get(record.id)?.recordVersion ?? 0) <= record.recordVersion) {
        records.set(record.id, structuredClone(record));
        this.committedAt.set(record.id, sequence);
      }
      this.records.set(record.owner, records);
      affected.add(record.owner);
    }
    for (const owner of affected) {
      const records = this.records.get(owner)!;
      this.views.set(owner, [...records.values()].filter(item => item.status === "active").map(item => structuredClone(item.payload as object)));
      for (const key of this.sourceViews.keys()) if (key.startsWith(owner + ":")) this.sourceViews.delete(key);
    }
    for (const event of ["hearthland-task-change", "hearthland-schedule-change", "hearthland-calendar-change", "hearthland-garden-records-change", "hearthland-maintenance-change"]) window.dispatchEvent(new Event(event));
  }
  get hasPendingWrites() { return this.queuedWrites.length > 0; }

  constructor(private readonly client: RuntimeClient = defaultClient(), private readonly deferSecondary = false) {}

  fallbackToCompatibility(reason: string | null = null, storage: Pick<Storage, "setItem"> | null = typeof localStorage === "undefined" ? null : localStorage) {
    this.startPromise = null;
    this.state = "compatibility";
    this.error = reason;
    this.contextValue = null;
    this.compatibilityFallback = true;
    if (storage) markCompatibilityFallback(storage);
  }

  start(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">): Promise<void> {
    if (this.hasPendingWrites && !this.discarded) return this.retryWrites();
    if (this.state === "authoritative" && !this.discarded) return Promise.resolve();
    if (this.startPromise) return this.startPromise;
    for (const [owner, status] of this.ownerStates) if (status === "error") { this.ownerStates.delete(owner); this.ownerLoads.delete(owner); }
    this.state = "starting";
    this.discarded = false;
    this.startPromise = this.initialize(storage).catch(error => {
      this.startPromise = null;
      this.state = "blocked";
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    });
    return this.startPromise;
  }

  private async initialize(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">) {
    const generation = this.sessionGeneration;
    const context = await this.client.context();
    if (generation !== this.sessionGeneration) return;
    if (this.contextValue && this.contextValue.farmContextId !== context.farmContextId) {
      this.records.clear();
      this.views.clear();
      this.sourceViews.clear();
      this.ownerStates.clear();
      this.ownerLoads.clear();
      this.ownerErrors.clear();
      this.readySources.clear();
      this.committedAt.clear();
    }
    this.contextValue = context;
    const migrationStorage = this.isRestricted || storage.getItem(INSTALLED_RECORDS_ONLY_KEY) === this.contextValue.farmContextId || shouldSkipFallbackReimport(storage)
      ? { length: 0, key: () => null, getItem: () => null }
      : storage;
    let plan = await planBrowserMigration(migrationStorage, this.contextValue.farmContextId);
    if (plan.state !== "ready") throw new Error(`SQLite migration blocked: ${plan.errors.join(" ")}`);
    const supersededDefaults = new Map<string, string>();
    for (const item of plan.items) {
      if (!isUntouchedBootstrapDefault(storage, item.storageKey)) continue;
      await this.hydrate(item.authoritativeOwner);
      const records = this.records.get(item.authoritativeOwner)!;
      if (item.records.length && item.records.every(record => records.has(record.id))) supersededDefaults.set(item.storageKey, item.contentHash);
    }
    if (supersededDefaults.size) {
      plan = await planBrowserMigration({ length: storage.length, key: index => storage.key(index), getItem: key => supersededDefaults.has(key) ? null : storage.getItem(key) }, this.contextValue.farmContextId);
    }
    if (plan.items.length) {
      await this.client.migrate(plan);
      let retired: Record<string, string> = {};
      try { retired = JSON.parse(storage.getItem(RETIRED_BROWSER_SOURCES_KEY) ?? "{}") as Record<string, string>; }
      catch { throw new Error("The retired browser-source ledger is unreadable."); }
      for (const item of plan.items) retired[item.storageKey] = item.contentHash;
      storage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify(retired));
    }
    const permitted = this.contextValue.readableOwners ?? platformOwners;
    const daily: DataOwner[] = ["tasks", "calendar", "scheduling"];
    const priority: DataOwner[] = ["context", "identity", "settings", ...(this.usesPagedWork ? [] : daily)];
    const secondary = permitted.filter(owner => !priority.includes(owner) && !(this.usesPagedWork && daily.includes(owner)));
    const phases = [priority.filter(owner => permitted.includes(owner)), ...(this.deferSecondary ? [] : [secondary])];
    // Coordination finishes first. Bound remote reads and finish each batch even
    // on failure before permitting retry; migration stays ordered above.
    for (const owners of phases) {
      for (let offset = 0; offset < owners.length; offset += 4) {
        const results = await Promise.allSettled(owners.slice(offset, offset + 4).map(owner => this.ensureOwner(owner)));
        const failed = results.find(result => result.status === "rejected");
        if (failed?.status === "rejected") throw failed.reason;
      }
    }
    if (supersededDefaults.size) {
      const retired = JSON.parse(storage.getItem(RETIRED_BROWSER_SOURCES_KEY) ?? "{}");
      storage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify({ ...retired, ...Object.fromEntries(supersededDefaults) }));
    }
    if (generation !== this.sessionGeneration) return;
    this.state = "authoritative";
    this.error = null;
    this.compatibilityFallback = false;
    this.discarded = false;
    clearCompatibilityFallback(storage);
    if (this.deferSecondary) void this.loadWorkReferences();
    if (this.deferSecondary) void (async () => {
      for (let offset = 0; offset < secondary.length; offset += 4)
        await Promise.allSettled(secondary.slice(offset, offset + 4).map(owner => this.ensureOwner(owner)));
    })();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hearthland-data-platform-ready"));
      window.dispatchEvent(new Event("hearthland-task-change"));
      window.dispatchEvent(new Event("hearthland-calendar-change"));
      window.dispatchEvent(new Event("hearthland-schedule-change"));
    }
  }

  private async hydrate(owner: DataOwner, recordType?: string) {
    if (this.activeReads >= 4) await new Promise<void>(resolve => this.waitingReads.push(resolve));
    else this.activeReads++;
    try { await this.hydrateRecords(owner, recordType); }
    finally { const next = this.waitingReads.shift(); if (next) next(); else this.activeReads--; }
  }
  private async hydrateRecords(owner: DataOwner, recordType?: string) {
    if (!this.contextValue) throw new Error("Canonical data context is unavailable.");
    const generation = this.sessionGeneration;
    const farmContextId = this.contextValue.farmContextId;
    const readStartedAt = this.commandSequence;
    const records = new Map<string, DataRecord>();
    let afterId: string | undefined;
    do {
      const page = await this.client.list({ farmContextId, owner, ...(recordType ? {recordType} : {}), status: "active", afterId, limit: 500 });
      if (generation !== this.sessionGeneration) return;
      if (!recordType && page.coverage === "filtered") throw new Error("A partial work view cannot replace the complete record owner.");
      page.items.forEach(record => records.set(record.id, record));
      afterId = page.nextCursor ?? undefined;
    } while (afterId);
    if (generation !== this.sessionGeneration) return;
    // A command may commit while a background page is in flight. Preserve its newer version.
    for (const [id, current] of this.records.get(owner) ?? []) {
      const fetched = records.get(id);
      const unrelatedType = recordType !== undefined && current.recordType !== recordType;
      const committedDuringRead = (this.committedAt.get(id) ?? 0) > readStartedAt;
      if (unrelatedType || (fetched ? current.recordVersion > fetched.recordVersion : current.status !== "active" || committedDuringRead)) records.set(id, current);
    }
    this.records.set(owner, records);
    this.views.set(owner, [...records.values()].filter(record => record.status === "active").map(record => structuredClone(record.payload as object)));
  }

  readCollection<T extends object>(owner: DataOwner): T[] | null {
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (this.state !== "authoritative" && !(this.state === "blocked" && this.contextValue)) return null;
    this.requireOwner(owner);
    const sourceKey = sourceKeys[owner];
    if (sourceKey) return this.readSourceCollection<T>(owner, sourceKey);
    return (this.views.get(owner) ?? []).map(value => structuredClone(value as T));
  }

  writeCollection(owner: DataOwner, recordType: string, values: object[]): boolean {
    const sourceKey = sourceKeys[owner];
    if (!sourceKey) return false;
    return this.writeSourceCollection(owner, sourceKey, recordType, values);
  }

  readSourceCollection<T extends object>(owner: DataOwner, sourceKey: string): T[] | null {
    if (this.discarded) throw new Error("Account records were cleared. Reload before reading.");
    if (!this.contextValue || !["authoritative", "blocked"].includes(this.state)) return null;
    const shared = this.contextValue.sharedDocuments?.find(item => item.owner === owner && item.sourceKey === sourceKey);
    if (shared) return [structuredClone(shared.payload as T)];
    if (this.contextValue.readableOwners && !this.contextValue.readableOwners.includes(owner)) return [];
    if (!this.isSourceReady(owner, sourceKey)) this.requireOwner(owner);
    const viewKey = `${owner}:${sourceKey}`;
    const optimistic = this.sourceViews.get(viewKey);
    if (optimistic) return optimistic.map(value => structuredClone(value as T));
    const prefix = browserStableRecordId(this.contextValue.farmContextId, owner, sourceKey, "");
    return [...(this.records.get(owner)?.values() ?? [])]
      .filter(record => record.status === "active" && record.id.startsWith(prefix))
      .map(record => structuredClone(record.payload as T));
  }

  readDocument<T extends object>(owner: DataOwner, sourceKey: string): T | null {
    const values = this.readSourceCollection<T>(owner, sourceKey);
    const value = values && gardenDocumentKeys.has(sourceKey) ? joinGardenDocument(values) as T | null : values?.[0];
    if (!value && this.isRestricted && !this.contextValue?.readableOwners?.includes(owner)) throw new Error("This account cannot read that document.");
    return value ?? null;
  }

  writeDocument(owner: DataOwner, sourceKey: string, recordType: string, value: object): boolean {
    const prior = gardenDocumentKeys.has(sourceKey) ? this.readSourceCollection<object>(owner, sourceKey) ?? [] : [];
    return this.writeSourceCollection(owner, sourceKey, recordType, splitGardenDocument(sourceKey, value, isPartitionedGardenDocument(prior)));
  }

  writeSourceCollection(owner: DataOwner, sourceKey: string, recordType: string, values: object[]): boolean {
    if (this.discarded) throw new Error("Account records were cleared. Reload before saving.");
    if (this.state === "blocked") throw new Error("Saving is paused. Retry the pending changes before entering more work.");
    if (this.state !== "authoritative" || !this.contextValue) return false;
    if (this.contextValue.sharedDocuments?.some(item => item.owner === owner && item.sourceKey === sourceKey)) throw new Error("This startup view is read-only.");
    if (this.contextValue.writableOwners && !this.contextValue.writableOwners.includes(owner)) throw new Error("This account cannot change that record owner.");
    if (this.ownerStates.get(owner) === "error") throw this.ownerErrors.get(owner)!;
    if (!this.isSourceReady(owner, sourceKey)) throw new Error("These records are still loading. Wait before saving changes.");
    const desired = structuredClone(values);
    this.views.set(owner, desired);
    this.sourceViews.set(`${owner}:${sourceKey}`, desired);
    if (this.stagedWrites) {
      this.stagedWrites.set(`${owner}:${sourceKey}`, { owner, sourceKey, recordType, values: desired });
      return true;
    }
    const context = this.contextValue;
    const operationId = crypto.randomUUID();
    this.queuedWrites.push(async () => {
      const current = this.records.get(owner) ?? new Map<string, DataRecord>();
      const writes = this.prepareWrites(owner, sourceKey, recordType, desired);
      if (!writes.length) return;
      const result = await this.client.transact(operationId, context.farmContextId, writes);
      for (const record of result.records) {
        current.set(record.id, record);
        this.committedAt.set(record.id, ++this.commandSequence);
      }
      this.records.set(owner, current);
    });
    this.drainWrites();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-data-platform-saving"));
    return true;
  }

  private prepareWrites(owner: DataOwner, sourceKey: string, recordType: string, desired: object[]): DataWrite[] {
      const current = this.records.get(owner) ?? new Map<string, DataRecord>();
      const prefix = browserStableRecordId(this.contextValue!.farmContextId, owner, sourceKey, "");
      const scoped = [...current.values()].filter(record => record.id.startsWith(prefix));
      const bySource = new Map(scoped.map(record => [record.sourceRecordId, record]));
      const desiredIds = new Set<string>();
      const writes: DataWrite[] = [];
      for (const [index, payload] of desired.entries()) {
        const id = payloadId(payload) ?? `document-${index + 1}`;
        desiredIds.add(id);
        const prior = bySource.get(id);
        if (prior && canonical(prior.payload) === canonical(payload) && prior.status === "active") continue;
        writes.push({
          id: prior?.id ?? browserStableRecordId(this.contextValue!.farmContextId, owner, sourceKey, id),
          owner,
          recordType,
          schemaVersion: DATA_PLATFORM_SCHEMA_VERSION,
          expectedVersion: prior?.recordVersion ?? 0,
          status: "active",
          payload,
          sourceOwner: owner,
          sourceRecordId: id,
          sourceRoutineId: null,
        });
      }
      for (const prior of scoped) {
        if (prior.sourceRecordId && !desiredIds.has(prior.sourceRecordId) && prior.status === "active") {
          writes.push({
            id: prior.id,
            owner,
            recordType: prior.recordType,
            schemaVersion: DATA_PLATFORM_SCHEMA_VERSION,
            expectedVersion: prior.recordVersion,
            status: "deleted",
            payload: prior.payload,
            sourceOwner: prior.sourceOwner,
            sourceRecordId: prior.sourceRecordId,
            sourceRoutineId: prior.sourceRoutineId,
          });
        }
      }
      return writes;
  }

  /** Exact-record commands never reconcile absent records against a display page. */
  async commitSourceRecord(owner: DataOwner, sourceKey: string, recordType: string, value: object, expectedVersion: number, status: "active" | "deleted" = "active") {
    return this.commitSourceRecords([{ owner, sourceKey, recordType, value, expectedVersion, status }]);
  }
  async commitSourceRecords(changes: SourceRecordChange[]) {
    await this.flush();
    const context = this.contextValue;
    if (this.state !== "authoritative" || !context) throw new Error("The record service is not ready.");
    const writes: DataWrite[] = changes.map(({ owner, sourceKey, recordType, value, expectedVersion, status = "active" }) => {
      const id = payloadId(value);
      if (!id) throw new Error("The record needs a stable identity.");
      if (!this.canWriteOwner(owner)) throw new Error("This account cannot change that record owner.");
      if (!Number.isInteger(expectedVersion) || expectedVersion < 0) throw new Error("Reload the record before saving.");
      return { id: browserStableRecordId(context.farmContextId, owner, sourceKey, id), owner, recordType, schemaVersion: DATA_PLATFORM_SCHEMA_VERSION, expectedVersion, status, payload: structuredClone(value), sourceOwner: owner, sourceRecordId: id, sourceRoutineId: null };
    });
    if (!writes.length) return;
    const operationId = crypto.randomUUID();
    this.queuedWrites.push(async () => this.acceptCommandResult(await this.client.transact(operationId, context.farmContextId, writes)));
    this.drainWrites();
    await this.flush();
  }

  /** Complete collections remain mandatory for operations that reconcile collections. */
  async runAtomic<T>(change: () => T): Promise<T> {
    await this.flush();
    if (this.state !== "authoritative") return change();
    if (this.stagedWrites) throw new Error("A farm workflow is already being prepared.");
    const originalViews = new Map(this.views), originalSources = new Map(this.sourceViews);
    const staged = new Map<string, { owner: DataOwner; sourceKey: string; recordType: string; values: object[] }>();
    this.stagedWrites = staged;
    let value: T;
    try { value = change(); }
    finally {
      this.stagedWrites = null;
      this.views.clear(); originalViews.forEach((v, k) => this.views.set(k, v));
      this.sourceViews.clear(); originalSources.forEach((v, k) => this.sourceViews.set(k, v));
    }
    const writes = [...staged.values()].flatMap(item => this.prepareWrites(item.owner, item.sourceKey, item.recordType, item.values));
    if (!writes.length) return value;
    const operationId = crypto.randomUUID(), farm = this.contextValue!.farmContextId;
    this.queuedWrites.push(async () => {
      const result = await this.client.transact(operationId, farm, writes);
      this.acceptCommandResult(result);
      for (const event of ["hearthland-garden-records-change", "hearthland-maintenance-change", "hearthland-assets-change", "hearthland-inventory-change"]) window.dispatchEvent(new Event(event));
    });
    this.drainWrites();
    await this.flush();
    return value;
  }

  private drainWrites() {
    this.pending = this.pending.then(async () => {
      while (this.queuedWrites.length && this.state === "authoritative") {
        try { await this.queuedWrites[0](); this.queuedWrites.shift(); }
        catch (error) {
          this.state = "blocked";
          this.error = error instanceof Error ? error.message : String(error);
          if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("hearthland-data-platform-error", { detail: this.error }));
        }
      }
      if (!this.queuedWrites.length && typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-data-platform-saving"));
    });
  }

  async retryWrites() {
    await this.pending;
    if (!this.hasPendingWrites) return;
    this.state = "authoritative";
    this.error = null;
    this.drainWrites();
    await this.flush();
    if (typeof window !== "undefined") window.dispatchEvent(new Event("hearthland-data-platform-ready"));
  }

  async flush() {
    if (this.state === "starting" && this.startPromise) await this.startPromise;
    await this.pending;
    if (this.state === "blocked") throw new Error(this.error ?? "The data platform is blocked.");
  }
}

export const productionDataPlatform = new DataPlatformRuntime(undefined, true);
