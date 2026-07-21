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

  constructor(private readonly client: RuntimeClient = defaultClient()) {}

  start(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">): Promise<void> {
    if (this.state === "authoritative") return Promise.resolve();
    if (this.startPromise) return this.startPromise;
    this.state = "starting";
    this.startPromise = this.initialize(storage).catch(error => {
      this.state = "blocked";
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    });
    return this.startPromise;
  }

  private async initialize(storage: Pick<Storage, "length" | "key" | "getItem" | "setItem">) {
    this.contextValue = await this.client.context();
    const plan = await planBrowserMigration(storage, this.contextValue.farmContextId);
    if (plan.state !== "ready") throw new Error(`SQLite migration blocked: ${plan.errors.join(" ")}`);
    if (plan.items.length) {
      await this.client.migrate(plan);
      let retired: Record<string, string> = {};
      try { retired = JSON.parse(storage.getItem(RETIRED_BROWSER_SOURCES_KEY) ?? "{}") as Record<string, string>; }
      catch { throw new Error("The retired browser-source ledger is unreadable."); }
      for (const item of plan.items) retired[item.storageKey] = item.contentHash;
      storage.setItem(RETIRED_BROWSER_SOURCES_KEY, JSON.stringify(retired));
    }
    for (const owner of platformOwners) await this.hydrate(owner);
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
    if (this.state !== "authoritative") return null;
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
    if (this.state !== "authoritative" || !this.contextValue) return null;
    const viewKey = `${owner}:${sourceKey}`;
    const optimistic = this.sourceViews.get(viewKey);
    if (optimistic) return optimistic.map(value => structuredClone(value as T));
    const prefix = browserStableRecordId(this.contextValue.farmContextId, owner, sourceKey, "");
    return [...(this.records.get(owner)?.values() ?? [])]
      .filter(record => record.status === "active" && record.id.startsWith(prefix))
      .map(record => structuredClone(record.payload as T));
  }

  readDocument<T extends object>(owner: DataOwner, sourceKey: string): T | null {
    return this.readSourceCollection<T>(owner, sourceKey)?.[0] ?? null;
  }

  writeDocument(owner: DataOwner, sourceKey: string, recordType: string, value: object): boolean {
    return this.writeSourceCollection(owner, sourceKey, recordType, [value]);
  }

  writeSourceCollection(owner: DataOwner, sourceKey: string, recordType: string, values: object[]): boolean {
    if (this.state !== "authoritative" || !this.contextValue) return false;
    const desired = structuredClone(values);
    this.views.set(owner, desired);
    this.sourceViews.set(`${owner}:${sourceKey}`, desired);
    const context = this.contextValue;
    this.pending = this.pending.then(async () => {
      const current = this.records.get(owner) ?? new Map<string, DataRecord>();
      const prefix = browserStableRecordId(context.farmContextId, owner, sourceKey, "");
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
          id: prior?.id ?? browserStableRecordId(context.farmContextId, owner, sourceKey, id),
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
      if (!writes.length) return;
      const result = await this.client.transact(crypto.randomUUID(), context.farmContextId, writes);
      for (const record of result.records) {
        if (record.status === "deleted") current.delete(record.id);
        else current.set(record.id, record);
      }
      this.records.set(owner, current);
    }).catch(error => {
      this.state = "blocked";
      this.error = error instanceof Error ? error.message : String(error);
      if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("hearthland-data-platform-error", { detail: this.error }));
    });
    return true;
  }

  async flush() {
    await this.pending;
    if (this.state === "blocked") throw new Error(this.error ?? "The data platform is blocked.");
  }
}

export const productionDataPlatform = new DataPlatformRuntime();
