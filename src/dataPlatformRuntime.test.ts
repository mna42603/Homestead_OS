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

it("opens paged daily work without hydrating history and refuses collection replacement until complete", async () => {
  localStorage.clear();
  const current = record({ id: "task-1", title: "Current work" });
  const history = { ...record({ id: "history", title: "Old work", done: true }), id: "farm%3Ahome:tasks:homestead.chores.v1:history", sourceRecordId: "history" };
  const list = vi.fn(async ({ owner }: { owner?: string }) => page(owner === "tasks" ? [current, history] : []));
  const queryWork = vi.fn(async () => ({ ...page([current]), coverage: "filtered" as const }));
  const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["context", "tasks", "calendar", "scheduling"] }), list, queryWork, migrate: vi.fn(), transact: vi.fn() }, true);
  await runtime.start(localStorage);
  expect(list.mock.calls.some(([query]) => ["tasks", "calendar", "scheduling"].includes(query.owner ?? ""))).toBe(false);
  await runtime.queryWork({ owner: "tasks", workView: "current", limit: 100 });
  expect(runtime.ownerState("tasks")).toBe("pending");
  expect(runtime.cachedSourceRecord("tasks", "homestead.chores.v1", "task-1")).toEqual(current.payload);
  expect(() => runtime.writeCollection("tasks", "task", [])).toThrow("still loading");
  await runtime.ensureWorkOwners();
  expect(runtime.readCollection("tasks")).toEqual([current.payload, history.payload]);
});

it("does not revive completed or deleted records from a stale display query", async () => {
  localStorage.clear();
  let release!: (value: DataPage) => void;
  const current = record({ id: "task-1", title: "Work", done: false });
  const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["tasks"] }), list: async () => page(), queryWork: () => new Promise(resolve => { release = resolve; }), migrate: vi.fn(), transact: vi.fn() }, true);
  await runtime.start(localStorage);
  const loading = runtime.queryWork({ owner: "tasks", workView: "current" });
  runtime.acceptCommandResult({ operationId: "delete", replayed: false, records: [{ ...current, status: "deleted", recordVersion: 2 }] });
  release({ ...page([current]), coverage: "filtered" });
  await expect(loading).rejects.toThrow("Work changed while loading");
  expect(runtime.cachedSourceRecord("tasks", "homestead.chores.v1", "task-1")).toBeNull();
  expect(runtime.ownerState("tasks")).toBe("pending");
});

it("does not retain a stale display record that disappeared before a complete owner read", async () => {
  localStorage.clear();
  const current = record({ id: "task-1", title: "Deleted by another client" });
  const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["tasks"] }), list: async () => page(), queryWork: async () => ({ ...page([current]), coverage: "filtered" }), migrate: vi.fn(), transact: vi.fn() }, true);
  await runtime.start(localStorage);
  await runtime.queryWork({ owner: "tasks", workView: "current" });
  await runtime.ensureOwner("tasks");
  expect(runtime.readCollection("tasks")).toEqual([]);
});

it("refuses to mark a filtered work page as a complete owner or save over unseen history", async () => {
  localStorage.clear();
  const transact = vi.fn();
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: "f", restricted: true, readableOwners: ["tasks"] }),
    list: async () => ({ ...page(), coverage: "filtered" }),
    migrate: vi.fn(), transact,
  });
  await expect(runtime.start(localStorage)).rejects.toThrow("partial work view");
  expect(runtime.ownerState("tasks")).toBe("error");
  expect(() => runtime.writeCollection("tasks", "task", [])).toThrow("Saving is paused");
  expect(transact).not.toHaveBeenCalled();
});

it.each(["active", "deleted"])("preserves a committed %s record when an older background page arrives", async status => {
  localStorage.clear();
  let release!: () => void;
  const original: DataRecord = { ...record({ id: "expense-1", totalCents: 100 }), id: "farm%3Ahome:accounting:hearthland.expenses.v1:expense-1", owner: "accounting", recordType: "expense", sourceOwner: "accounting", sourceRecordId: "expense-1" };
  const list = vi.fn(async ({ owner, recordType }: { owner?: string; recordType?: string }) => owner === "accounting" && !recordType
    ? new Promise<DataPage>(resolve => { release = () => resolve(page([original])); }) : page());
  const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home", restricted: true, readableOwners: ["tasks", "calendar", "accounting"] }), list, migrate: vi.fn(), transact: vi.fn() }, true);
  await runtime.start(localStorage);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const committed: DataRecord = { ...original, recordVersion: 2, status: status as DataRecord["status"], payload: { id: "expense-1", totalCents: 200 } };
  runtime.acceptCommandResult({ operationId: "saved-in-flight", replayed: false, records: [committed] });
  release();
  await runtime.ensureOwner("accounting");
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual(status === "active" ? [committed.payload] : []);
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


describe("maintenance transaction boundaries", () => {
  const writes = [
    ["property", "hearthland.property.maintenance.v1", "maintenance-repository", { plans: [{ id: "plan-1" }] }],
    ["tasks", "homestead.chores.v1", "task", { id: "task-1" }],
    ["scheduling", "hearthland.schedule.v2", "schedule", { id: "schedule-1" }],
    ["calendar", "hearthland.calendar.events.v1", "event", { id: "event-1" }],
  ] as const;
  it.each([0, 1, 2, 3])("rolls back when preparation fails after boundary %s", async boundary => {
    localStorage.clear(); const transact = vi.fn();
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate: vi.fn(), list: async () => page(), transact });
    await runtime.start(localStorage);
    await expect(runtime.runAtomic(() => {
      writes.forEach(([owner, source, type, payload], index) => {
        runtime.writeSourceCollection(owner, source, type, [payload]);
        if (index === boundary) throw new Error("Injected failure");
      });
    })).rejects.toThrow("Injected failure");
    expect(transact).not.toHaveBeenCalled();
    for (const [owner, source] of writes) expect(runtime.readSourceCollection(owner, source)).toEqual([]);
  });
  it("retries an uncertain save using the same operation and every linked record", async () => {
    localStorage.clear();
    const transact = vi.fn().mockRejectedValueOnce(new Error("Response lost"))
      .mockImplementation(async (operationId, _farm, batch) => ({ operationId, replayed: true, records: batch.map((write: object) => ({ ...record({}), ...write, recordVersion: 1 })) }));
    const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "installation:home", farmContextId: "farm:home" }), migrate: vi.fn(), list: async () => page(), transact });
    await runtime.start(localStorage);
    await expect(runtime.runAtomic(() => writes.forEach(([owner, source, type, payload]) => runtime.writeSourceCollection(owner, source, type, [payload])))).rejects.toThrow("Response lost");
    expect(runtime.readCollection("tasks")).toEqual([]);
    await runtime.retryWrites();
    expect(transact.mock.calls[1]).toEqual(transact.mock.calls[0]);
    expect(transact.mock.calls[0][2]).toHaveLength(4);
    expect(runtime.hasPendingWrites).toBe(false);
    expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1" }]);
  });
});


it("round-trips partitioned Garden writes and keeps subsequent edits bounded", async () => {
  localStorage.clear();
  const transact = vi.fn(async (operationId: string, _farm: string, writes: any[]) => ({ operationId, replayed:false, records:writes.map(write=>({...record({}),...write,recordVersion:(write.expectedVersion??0)+1})) }));
  const runtime = new DataPlatformRuntime({context:async()=>({installationId:"installation:home",farmContextId:"farm:home"}),migrate:vi.fn(),list:async()=>page(),transact});
  await runtime.start(localStorage);
  const value={schemaVersion:2,plans:Array.from({length:3000},(_,i)=>({id:`p${i}`,notes:"Synthetic field observations".repeat(5)})),placements:[],specimens:[],riskObservations:[],mitigationPlans:[]};
  runtime.writeDocument("garden","hearthland.garden.records.v1","garden-records",value);
  await runtime.flush();
  expect(runtime.readDocument("garden","hearthland.garden.records.v1")).toEqual(value);
  value.plans[1000].notes="Actual field observation";
  await runtime.runAtomic(()=>runtime.writeDocument("garden","hearthland.garden.records.v1","garden-records",value));
  expect(transact.mock.calls[1][2]).toHaveLength(1);
  expect(runtime.readDocument("garden","hearthland.garden.records.v1")).toEqual(value);
});


it("opens coordination while secondary owners load and refuses writes to unloaded records", async () => {
  localStorage.clear(); let finish!: () => void;
  const list = vi.fn(async ({owner}: {owner?: string}) => owner === "accounting" ? new Promise<DataPage>(resolve => { finish=()=>resolve(page()); }) : page());
  const transact = vi.fn(async(operationId: string,_farm: string,writes:any[])=>({operationId,replayed:false,records:writes.map(write=>({...record({}),...write,recordVersion:1}))}));
  const runtime = new DataPlatformRuntime({context:async()=>({installationId:"i",farmContextId:"f",readableOwners:["tasks","calendar","accounting"]}),list,migrate:vi.fn(),transact},true);
  await runtime.start(localStorage);
  expect(runtime.state).toBe("authoritative");
  expect(runtime.ownerState("accounting")).toBe("loading");
  expect(runtime.readCollection("tasks")).toEqual([]);
  let thrown:unknown;try{runtime.readSourceCollection("accounting","hearthland.expenses.v1");}catch(error){thrown=error;}
  expect(thrown).toBeInstanceOf(Promise);
  expect(()=>runtime.writeSourceCollection("accounting","hearthland.expenses.v1","expense",[])).toThrow("still loading");
  runtime.writeCollection("tasks","task",[{id:"live-task"}]);await runtime.flush();expect(transact).toHaveBeenCalledTimes(1);
  finish();await thrown;
  expect(runtime.ownerState("accounting")).toBe("ready");
});
it("keeps secondary failure local, retries it, and never prefetches a denied owner", async () => {
  localStorage.clear();let fail=true;
  const list=vi.fn(async({owner}:{owner?:string})=>{if(owner==="accounting"&&fail)throw new Error("Secondary unavailable");return page();});
  const runtime = new DataPlatformRuntime({context:async()=>({installationId:"i",farmContextId:"f",restricted:true,readableOwners:["tasks","calendar","accounting"]}),list,migrate:vi.fn(),transact:vi.fn()},true);
  await runtime.start(localStorage);
  await vi.waitFor(()=>expect(runtime.ownerState("accounting")).toBe("error"));
  expect(runtime.state).toBe("authoritative");
  expect(()=>runtime.readSourceCollection("accounting","hearthland.expenses.v1")).toThrow("Secondary unavailable");
  expect(runtime.readCollection("tasks")).toEqual([]);
  await runtime.ensureOwner("garden");expect(list.mock.calls.some(([query])=>query.owner==="garden")).toBe(false);
  fail=false;await runtime.retryOwnerLoads();expect(runtime.ownerState("accounting")).toBe("ready");
});
