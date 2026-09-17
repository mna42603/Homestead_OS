// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataPlatformRuntime, INSTALLED_RECORDS_ONLY_KEY } from "./dataPlatformRuntime";
import { rememberBootstrapDefault } from "./bootstrapDefaults";
import { RETIRED_BROWSER_SOURCES_KEY, type BrowserMigrationPlan, type DataPage, type DataRecord, type DataTransactionResult } from "./dataPlatform";

const page = (items: DataRecord[] = []): DataPage => ({ items, nextCursor: null, limit: 500 });
const record = (payload: object, version = 1): DataRecord => ({
  id: "farm%3Ahome:tasks:homestead.chores.v1:task-1",
  farmContextId: "farm:home",
  owner: "tasks",
  recordType: "chores",
  schemaVersion: 5,
  recordVersion: version,
  status: "active",
  payload,
  sourceOwner: "tasks",
  sourceRecordId: "task-1",
  sourceRoutineId: null,
  createdAt: "2026-07-20T00:00:00Z",
  updatedAt: "2026-07-20T00:00:00Z",
  deletedAt: null,
});

describe("production data platform runtime", () => {
  beforeEach(() => localStorage.clear());

  it("does not report writes flushed while startup migration is still pending", async () => {
    let ready!: (context: { installationId: string; farmContextId: string }) => void;
    const context=new Promise<{ installationId: string; farmContextId: string }>(resolve => { ready=resolve; });
    const runtime=new DataPlatformRuntime({context:()=>context,migrate:vi.fn(),list:async()=>page(),transact:vi.fn()});
    const started=runtime.start(localStorage);
    let flushed=false;
    const pending=runtime.flush().then(()=>{flushed=true;});
    await Promise.resolve();
    expect(flushed).toBe(false);
    ready({installationId:"installation:home",farmContextId:"farm:home"});
    await started; await pending;
    expect(flushed).toBe(true);
    expect(runtime.state).toBe("authoritative");
  });

  it("retains failed and queued saves without falling back, and retries the same operation ID", async () => {
    const original = record({ id: "task-1", title: "Before" });
    const transact = vi.fn().mockRejectedValueOnce(new Error("Service stopped"))
      .mockImplementation(async (operationId: string, _farm: string, writes: any[]) => ({ operationId, records: writes.map(write => ({ ...original, ...write, recordVersion: (write.expectedVersion ?? 0) + 1 })), replayed: false }));
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate: vi.fn(), list: async ({ owner }) => page(owner === "tasks" ? [original] : []), transact });
    await runtime.start(localStorage);
    runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "First change" }]);
    runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "Second change" }]);
    await expect(runtime.flush()).rejects.toThrow("Service stopped");
    expect(transact).toHaveBeenCalledTimes(1);
    expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Second change" }]);
    expect(() => runtime.writeCollection("tasks", "task", [])).toThrow("Saving is paused");
    expect(localStorage.getItem("homestead.chores.v1")).toBeNull();
    await runtime.retryWrites();
    expect(transact).toHaveBeenCalledTimes(3);
    expect(transact.mock.calls[0][0]).toBe(transact.mock.calls[1][0]);
    expect(transact.mock.calls[2][2][0].expectedVersion).toBe(2);
    expect(runtime.hasPendingWrites).toBe(false);
    expect(runtime.state).toBe("authoritative");
  });

  it("can retry startup after the local service returns", async () => {
    const context = vi.fn().mockRejectedValueOnce(new Error("Service offline")).mockResolvedValue({ installationId: "installation:home", farmContextId: "farm:home" });
    const runtime = new DataPlatformRuntime({ context, migrate: vi.fn(), list: async () => page(), transact: vi.fn() });
    await expect(runtime.start(localStorage)).rejects.toThrow("Service offline");
    await runtime.start(localStorage);
    expect(runtime.state).toBe("authoritative");
    expect(runtime.error).toBeNull();
  });

  it("retains the browser copy when the owner chooses installed records for this farm", async () => {
    const browserCopy = JSON.stringify([{ id: "task-1", title: "Browser copy" }]);
    localStorage.setItem("homestead.chores.v1", browserCopy);
    localStorage.setItem(INSTALLED_RECORDS_ONLY_KEY, "farm:home");
    const migrate = vi.fn();
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate, list: async ({ owner }) => page(owner === "tasks" ? [record({ id: "task-1", title: "Installed copy" })] : []), transact: vi.fn() });
    await runtime.start(localStorage);
    expect(migrate).not.toHaveBeenCalled();
    expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Installed copy" }]);
    expect(localStorage.getItem("homestead.chores.v1")).toBe(browserCopy);
    expect(localStorage.getItem(RETIRED_BROWSER_SOURCES_KEY)).toBeNull();
  });

  it("keeps an established setup document when a fresh browser generates untouched defaults", async () => {
    const key = "hearthland.context.registry.v1";
    localStorage.setItem(key, JSON.stringify({ activeFarmContextId: "farm:new-default" }));
    rememberBootstrapDefault(localStorage, key);
    const saved = { ...record({ activeFarmContextId: "farm:established" }), owner: "context" as const, id: "farm%3Ahome:context:hearthland.context.registry.v1:document-1", sourceOwner: "context", sourceRecordId: "document-1" };
    const migrate = vi.fn();
    const client = { context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate, list: async ({ owner }: { owner?: string }) => page(owner === "context" ? [saved] : []), transact: vi.fn() };
    const runtime = new DataPlatformRuntime(client);
    await runtime.start(localStorage);
    expect(migrate).not.toHaveBeenCalled();
    expect(runtime.readDocument("context", key)).toEqual(saved.payload);
    expect(localStorage.getItem(key)).toContain("farm:new-default");
    expect(localStorage.getItem(RETIRED_BROWSER_SOURCES_KEY)).toContain(key);
    // A subsequent launch also preserves the saved document.
    await new DataPlatformRuntime(client).start(localStorage);
    expect(migrate).not.toHaveBeenCalled();
  });

  it("does not classify edited setup data as an untouched generated default", async () => {
    const key = "hearthland.context.registry.v1";
    localStorage.setItem(key, JSON.stringify({ name: "Default" }));
    rememberBootstrapDefault(localStorage, key);
    localStorage.setItem(key, JSON.stringify({ name: "User's farm" }));
    const migrate = vi.fn();
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate, list: async () => page(), transact: vi.fn() });
    await runtime.start(localStorage);
    expect(migrate).toHaveBeenCalledOnce();
    expect(migrate.mock.calls[0][0].items[0].records[0].payload).toEqual({ name: "User's farm" });
  });

  it("plans migration before hydrating the SQLite read model", async () => {
    localStorage.setItem("homestead.chores.v1", JSON.stringify([{ id: "task-1", title: "Feed" }]));
    const calls: string[] = [];
    const client = {
      context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }),
      migrate: async (plan: BrowserMigrationPlan) => { calls.push(`migrate:${plan.items.length}`); },
      list: async ({ owner }: { owner?: string }) => { calls.push(`list:${owner}`); return page(owner === "tasks" ? [record({ id: "task-1", title: "Feed" })] : []); },
      transact: vi.fn<() => Promise<DataTransactionResult>>(),
    };
    const runtime = new DataPlatformRuntime(client);
    await runtime.start(localStorage);
    expect(calls[0]).toBe("migrate:1");
    expect(localStorage.getItem(RETIRED_BROWSER_SOURCES_KEY)).toContain("homestead.chores.v1");
    expect(runtime.state).toBe("authoritative");
    expect(runtime.readCollection<{ id: string; title: string }>("tasks")).toEqual([{ id: "task-1", title: "Feed" }]);
  });

  it("blocks before migration when a source cannot be assigned safely", async () => {
    localStorage.setItem("hearthland.unknown.v1", "{}");
    const client = {
      context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }),
      migrate: vi.fn(),
      list: vi.fn(),
      transact: vi.fn(),
    };
    const runtime = new DataPlatformRuntime(client);
    await expect(runtime.start(localStorage)).rejects.toThrow("migration blocked");
    expect(client.migrate).not.toHaveBeenCalled();
    expect(runtime.state).toBe("blocked");
  });

  it("writes changed collections only through a versioned SQLite transaction", async () => {
    const original = record({ id: "task-1", title: "Feed" });
    const updated = record({ id: "task-1", title: "Feed and water" }, 2);
    const transact = vi.fn(async (_operation: string, _farm: string, writes: any[]) => ({ operationId: "operation-1", records: [updated], replayed: false, writes }));
    const client = {
      context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }),
      migrate: vi.fn(),
      list: async ({ owner }: { owner?: string }) => page(owner === "tasks" ? [original] : []),
      transact,
    };
    const runtime = new DataPlatformRuntime(client);
    await runtime.start(localStorage);
    expect(runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "Feed and water" }])).toBe(true);
    expect(runtime.readCollection<{ id: string; title: string }>("tasks")?.[0].title).toBe("Feed and water");
    await runtime.flush();
    expect(transact).toHaveBeenCalledOnce();
    expect(transact.mock.calls[0][2][0]).toMatchObject({ expectedVersion: 1, payload: { id: "task-1", title: "Feed and water" } });
    expect(localStorage.getItem("homestead.chores.v1")).toBeNull();
  });

  it("keeps source-scoped documents authoritative even when the payload has no ID", async () => {
    const transact = vi.fn(async (_operation: string, farm: string, writes: any[]) => ({
      operationId: "operation-document",
      records: writes.map((write: any) => ({
        ...record(write.payload),
        id: write.id,
        farmContextId: farm,
        owner: write.owner,
        recordType: write.recordType,
        sourceOwner: write.sourceOwner,
        sourceRecordId: write.sourceRecordId,
      })),
      replayed: false,
    }));
    const client = {
      context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }),
      migrate: vi.fn(),
      list: async () => page(),
      transact,
    };
    const runtime = new DataPlatformRuntime(client);
    await runtime.start(localStorage);
    expect(runtime.writeDocument("garden", "hearthland.garden.climate.v1", "climate", { zone: "6b" })).toBe(true);
    expect(runtime.readDocument<{ zone: string }>("garden", "hearthland.garden.climate.v1")).toEqual({ zone: "6b" });
    await runtime.flush();
    expect(transact.mock.calls[0][2][0]).toMatchObject({
      sourceOwner: "garden",
      sourceRecordId: "document-1",
      payload: { zone: "6b" },
    });
  });
});


it("hydrates only authorized owners and keeps restricted startup projections read-only", async () => {
  localStorage.clear();
  localStorage.setItem("hearthland.unknown-private-owner.v1", "PRIVATE");
  const list = vi.fn(async ({owner}: {owner?: string}) => page(owner === "tasks" ? [record({id:"task-1",title:"Allowed"})] : []));
  const migrate = vi.fn(), transact = vi.fn();
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId:"installation:home", farmContextId:"farm:home", restricted:true, readableOwners:["tasks"], writableOwners:["tasks"], sharedDocuments:[{owner:"identity",sourceKey:"self",payload:{id:"self"}}] }),
    list, migrate, transact,
  });
  await runtime.start(localStorage);
  expect(list.mock.calls.map(call=>call[0].owner)).toEqual(["tasks"]);
  expect(migrate).not.toHaveBeenCalled();
  expect(runtime.readCollection("property")).toEqual([]);
  expect(runtime.readDocument("identity","self")).toEqual({id:"self"});
  expect(()=>runtime.readDocument("identity","other-person")).toThrow(/cannot read/);
  expect(()=>runtime.writeDocument("identity","self","identity",{id:"other"})).toThrow(/read-only/);
  expect(()=>runtime.writeDocument("property","asset","asset",{id:"asset"})).toThrow(/cannot change/);
  expect(runtime.hasPendingWrites).toBe(false);
  expect(transact).not.toHaveBeenCalled();
  expect(localStorage.getItem("hearthland.unknown-private-owner.v1")).toBe("PRIVATE");
});


it("finishes coordination before lower-priority records with at most four parallel reads", async () => {
  localStorage.clear();
  const pending = new Map<string, () => void>();
  let active = 0, maximum = 0;
  const list = vi.fn(({ owner }: { owner?: string }) => new Promise<ReturnType<typeof page>>(resolve => {
    active++; maximum = Math.max(maximum, active);
    pending.set(owner!, () => { active--; resolve(page()); });
  }));
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId:"i", farmContextId:"f", restricted:true, readableOwners:["accounting", "livestock", "calendar", "tasks", "settings", "identity", "context", "scheduling"] }),
    list, migrate: vi.fn(), transact: vi.fn(),
  });
  const started = runtime.start(localStorage);
  await vi.waitFor(() => expect(pending.size).toBe(4));
  expect([...pending.keys()]).toEqual(["context", "identity", "settings", "tasks"]);
  for (const release of pending.values()) release(); pending.clear();
  await vi.waitFor(() => expect(pending.size).toBe(2));
  expect([...pending.keys()]).toEqual(["calendar", "scheduling"]);
  expect(runtime.state).toBe("starting");
  for (const release of pending.values()) release(); pending.clear();
  await vi.waitFor(() => expect(pending.size).toBe(2));
  expect([...pending.keys()]).toEqual(["accounting", "livestock"]);
  for (const release of pending.values()) release();
  await started;
  expect(maximum).toBe(4);
  expect(runtime.state).toBe("authoritative");
});

it("settles a failed startup batch before retry and never starts lower-priority reads", async () => {
  localStorage.clear();
  let release!: () => void;
  const list = vi.fn(({ owner }: { owner?: string }) => owner === "tasks"
    ? Promise.reject(new Error("Host unavailable"))
    : new Promise<ReturnType<typeof page>>(resolve => { release = () => resolve(page()); }));
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId:"i", farmContextId:"f", restricted:true, readableOwners:["tasks", "calendar", "accounting"] }),
    list, migrate: vi.fn(), transact: vi.fn(),
  });
  const result = runtime.start(localStorage).catch(error => error);
  await vi.waitFor(() => expect(list).toHaveBeenCalledTimes(2));
  expect(runtime.state).toBe("starting");
  release();
  expect((await result).message).toBe("Host unavailable");
  expect(runtime.state).toBe("blocked");
  expect(list.mock.calls.map(call => call[0].owner)).toEqual(["tasks", "calendar"]);
});


describe("atomic farm workflows", () => {
  it("sends the final task and calendar states in one transaction and retains the original view until saved", async () => {
    localStorage.clear();
    const original = record({ id: "task-1", title: "Before" });
    let finish!: (result: DataTransactionResult) => void;
    const transact = vi.fn((operationId: string, _farm: string, writes: any[]) => new Promise<DataTransactionResult>(resolve => { finish = () => resolve({ operationId, records: writes.map(write => ({ ...original, ...write, recordVersion: 2 })), replayed: false }); }));
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate: vi.fn(), list: async ({ owner }) => page(owner === "tasks" ? [original] : []), transact });
    await runtime.start(localStorage);
    const saving = runtime.runAtomic(() => {
      runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "Intermediate" }]);
      runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "After" }]);
      runtime.writeCollection("scheduling", "schedule", [{ id: "schedule-1", state: "completed" }]);
    });
    await vi.waitFor(() => expect(transact).toHaveBeenCalledTimes(1));
    expect(transact.mock.calls[0][2]).toHaveLength(2);
    expect(transact.mock.calls[0][2][0].payload.title).toBe("After");
    expect(runtime.readCollection("tasks")).toEqual([original.payload]);
    finish({} as DataTransactionResult); await saving;
    expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "After" }]);
  });
  it("discards every staged record if a linked workflow fails before saving", async () => {
    localStorage.clear(); const transact = vi.fn();
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate: vi.fn(), list: async () => page(), transact });
    await runtime.start(localStorage);
    await expect(runtime.runAtomic(() => { runtime.writeCollection("tasks", "task", [{ id: "task-1" }]); throw new Error("Missing source"); })).rejects.toThrow("Missing source");
    expect(transact).not.toHaveBeenCalled(); expect(runtime.readCollection("tasks")).toEqual([]);
  });
});
