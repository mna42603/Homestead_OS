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
} from "./dataPlatform";

export type PlatformRuntimeState = "compatibility" | "starting" | "authoritative" | "blocked";
export const INSTALLED_RECORDS_ONLY_KEY = "homestead.migration.installed-only.v1";

type RuntimeClient = {
  context(): Promise<DataContext>;
  list(input: { farmContextId: string; owner?: DataOwner; status?: string; afterId?: string; limit?: number }): Promise<DataPage>;
  transact(operationId: string, farmContextId: string, writes: DataWrite[]): Promise<DataTransactionResult>;
  migrate(plan: BrowserMigrationPlan): Promise<unknown>;
};

const defaultClient = (): RuntimeClient => {
  const client = new DataPlatformClient();
  return {
    context: () => client.context(),
    list: input => client.list(input),
    transact: (operationId, farmContextId, writes) => client.transact(operationId, farmContextId, writes),
    migrate: plan => executeBrowserMigration(plan),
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
  private contextValue: DataContext | null = null;
  private readonly records = new Map<DataOwner, Map<string, DataRecord>>();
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
    for (const record of result.records) {
      const records = this.records.get(record.owner) ?? new Map<string, DataRecord>();
      records.set(record.id, structuredClone(record));
      this.records.set(record.owner, records);
      this.views.set(record.owner, [...records.values()].filter(item => item.status === "active").map(item => structuredClone(item.payload as object)));
      for (const key of this.sourceViews.keys()) if (key.startsWith(record.owner + ":")) this.sourceViews.delete(key);
    }
    for (const event of ["hearthland-task-change", "hearthland-schedule-change", "hearthland-calendar-change", "hearthland-garden-records-change", "hearthland-maintenance-change"]) window.dispatchEvent(new Event(event));
  }
  get hasPendingWrites() { return this.queuedWrites.length > 0; }

  constructor(private readonly client: RuntimeClient = defaultClient()) {}

  start(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">): Promise<void> {
    if (this.hasPendingWrites) return this.retryWrites();
    if (this.state === "authoritative") return Promise.resolve();
    if (this.startPromise) return this.startPromise;
    this.state = "starting";
    this.startPromise = this.initialize(storage).catch(error => {
      this.startPromise = null;
      this.state = "blocked";
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    });
    return this.startPromise;
  }

  private async initialize(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">) {
    this.contextValue = await this.client.context();
    const migrationStorage = this.isRestricted || storage.getItem(INSTALLED_RECORDS_ONLY_KEY) === this.contextValue.farmContextId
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
    const priority: DataOwner[] = ["context", "identity", "settings", "tasks", "calendar", "scheduling"];
    const phases = [priority.filter(owner => permitted.includes(owner)), permitted.filter(owner => !priority.includes(owner))];
    // Coordination finishes first. Bound remote reads and finish each batch even
    // on failure before permitting retry; migration stays ordered above.
    for (const owners of phases) {
      for (let offset = 0; offset < owners.length; offset += 4) {
        const results = await Promise.allSettled(owners.slice(offset, offset + 4).map(owner => this.hydrate(owner)));
        const failed = results.find(result => result.status === "rejected");
        if (failed?.status === "rejected") throw failed.reason;
      }
    }
    if (supersededDefaults.size) {
      const retired = JSON.parse(storage.getItem(RETIRED_BROWSER_SOURCES_KEY) ?? "{}");
      storage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify({ ...retired, ...Object.fromEntries(supersededDefaults) }));
    }
    this.state = "authoritative";
    this.error = null;
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("hearthland-data-platform-ready"));
      window.dispatchEvent(new Event("hearthland-task-change"));
      window.dispatchEvent(new Event("hearthland-calendar-change"));
      window.dispatchEvent(new Event("hearthland-schedule-change"));
    }
  }

  private async hydrate(owner: DataOwner) {
    if (!this.contextValue) throw new Error("Canonical data context is unavailable.");
    const records = new Map<string, DataRecord>();
    let afterId: string | undefined;
    do {
      const page = await this.client.list({ farmContextId: this.contextValue.farmContextId, owner, status: "active", afterId, limit: 500 });
      page.items.forEach(record => records.set(record.id, record));
      afterId = page.nextCursor ?? undefined;
    } while (afterId);
    this.records.set(owner, records);
    this.views.set(owner, [...records.values()].filter(record => record.status === "active").map(record => structuredClone(record.payload as object)));
  }

  readCollection<T extends object>(owner: DataOwner): T[] | null {
    if (this.state !== "authoritative" && !(this.state === "blocked" && this.contextValue)) return null;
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
    if (!this.contextValue || !["authoritative", "blocked"].includes(this.state)) return null;
    const shared = this.contextValue.sharedDocuments?.find(item => item.owner === owner && item.sourceKey === sourceKey);
    if (shared) return [structuredClone(shared.payload as T)];
    if (this.contextValue.readableOwners && !this.contextValue.readableOwners.includes(owner)) return [];
    const viewKey = `${owner}:${sourceKey}`;
    const optimistic = this.sourceViews.get(viewKey);
    if (optimistic) return optimistic.map(value => structuredClone(value as T));
    const prefix = browserStableRecordId(this.contextValue.farmContextId, owner, sourceKey, "");
    return [...(this.records.get(owner)?.values() ?? [])]
      .filter(record => record.status === "active" && record.id.startsWith(prefix))
      .map(record => structuredClone(record.payload as T));
  }

  readDocument<T extends object>(owner: DataOwner, sourceKey: string): T | null {
    const value = this.readSourceCollection<T>(owner, sourceKey)?.[0];
    if (!value && this.isRestricted && !this.contextValue?.readableOwners?.includes(owner)) throw new Error("This account cannot read that document.");
    return value ?? null;
  }

  writeDocument(owner: DataOwner, sourceKey: string, recordType: string, value: object): boolean {
    return this.writeSourceCollection(owner, sourceKey, recordType, [value]);
  }

  writeSourceCollection(owner: DataOwner, sourceKey: string, recordType: string, values: object[]): boolean {
    if (this.state === "blocked") throw new Error("Saving is paused. Retry the pending changes before entering more work.");
    if (this.state !== "authoritative" || !this.contextValue) return false;
    if (this.contextValue.sharedDocuments?.some(item => item.owner === owner && item.sourceKey === sourceKey)) throw new Error("This startup view is read-only.");
    if (this.contextValue.writableOwners && !this.contextValue.writableOwners.includes(owner)) throw new Error("This account cannot change that record owner.");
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
        if (record.status === "deleted") current.delete(record.id);
        else current.set(record.id, record);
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

  /** Stage synchronous repository changes and commit their final records together. */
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

export const productionDataPlatform = new DataPlatformRuntime();
