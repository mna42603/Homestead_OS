// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from "vitest";
import { DataPlatformRuntime } from "./dataPlatformRuntime";
import { browserStableRecordId, type DataPage, type DataRecord, type DataTransactionResult } from "./dataPlatform";

const page = (items: DataRecord[] = []): DataPage => ({ items, nextCursor: null, limit: 500 });
const task = (id: string, title: string, farm = "farm:home"): DataRecord => ({
  id: browserStableRecordId(farm, "tasks", "homestead.chores.v1", id),
  farmContextId: farm,
  owner: "tasks",
  recordType: "task",
  schemaVersion: 6,
  recordVersion: 1,
  status: "active",
  payload: { id, title },
  sourceOwner: "tasks",
  sourceRecordId: id,
  sourceRoutineId: null,
  createdAt: "2026-09-18T00:00:00Z",
  updatedAt: "2026-09-18T00:00:00Z",
  deletedAt: null,
});
const expense = (id: string, farm = "farm:home"): DataRecord => ({
  ...task(id, id, farm),
  id: browserStableRecordId(farm, "accounting", "hearthland.expenses.v1", id),
  owner: "accounting",
  recordType: "expense",
  sourceOwner: "accounting",
  sourceRecordId: id,
  payload: { id, totalCents: 2500 },
});

beforeEach(() => localStorage.clear());

it("makes Tasks and Calendar usable while a slow accounting owner is still loading", async () => {
  let release!: () => void;
  const list = vi.fn(async ({ owner, recordType }: { owner?: string; recordType?: string }) => owner === "accounting" && !recordType
    ? new Promise<DataPage>(resolve => { release = () => resolve(page([expense("expense-1")])); })
    : page(owner === "tasks" ? [task("task-1", "Feed")] : []));
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["tasks", "calendar", "scheduling", "accounting"] }),
    list, migrate: vi.fn(), transact: vi.fn(),
  }, true);
  await runtime.start(localStorage);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(runtime.state).toBe("authoritative");
  expect(runtime.ownerState("tasks")).toBe("ready");
  expect(runtime.ownerState("calendar")).toBe("ready");
  expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Feed" }]);
  expect(runtime.ownerState("accounting")).toBe("loading");
  expect(() => runtime.writeSourceCollection("accounting", "hearthland.expenses.v1", "expense", [])).toThrow("still loading");
  release();
  await runtime.ensureOwner("accounting");
  expect(runtime.ownerState("accounting")).toBe("ready");
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual([{ id: "expense-1", totalCents: 2500 }]);
});

it("keeps a failed secondary owner from looking empty and retries it without blocking Tasks", async () => {
  let fail = true;
  const saved = expense("expense-1");
  const list = vi.fn(async ({ owner }: { owner?: string }) => {
    if (owner === "accounting" && fail) throw new Error("Accounting unavailable");
    return page(owner === "accounting" ? [saved] : owner === "tasks" ? [task("task-1", "Feed")] : []);
  });
  const transact = vi.fn();
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["tasks", "calendar", "accounting"] }),
    list, migrate: vi.fn(), transact,
  }, true);
  await runtime.start(localStorage);
  await vi.waitFor(() => expect(runtime.ownerState("accounting")).toBe("error"));
  expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Feed" }]);
  expect(() => runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toThrow("Accounting unavailable");
  expect(() => runtime.writeSourceCollection("accounting", "hearthland.expenses.v1", "expense", [])).toThrow("Accounting unavailable");
  expect(transact).not.toHaveBeenCalled();
  fail = false;
  await runtime.retryOwnerLoads();
  expect(runtime.ownerState("accounting")).toBe("ready");
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual([saved.payload]);
});

it("never prefetches a denied owner and reports it as denied rather than empty-ready work", async () => {
  const list = vi.fn(async (_query: { owner?: string }) => page());
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: "farm:home", restricted: true, readableOwners: ["tasks", "calendar"], writableOwners: ["tasks"] }),
    list, migrate: vi.fn(), transact: vi.fn(),
  }, true);
  await runtime.start(localStorage);
  await runtime.ensureOwner("accounting");
  await runtime.ensureOwner("garden");
  await runtime.ensureOwner("livestock");
  expect(list.mock.calls.every(([query]) => !["accounting", "garden", "livestock"].includes(query.owner ?? ""))).toBe(true);
  expect(runtime.ownerState("accounting")).toBe("denied");
  expect(runtime.ownerState("garden")).toBe("denied");
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual([]);
});

it("saves daily work while a background owner read is still in flight", async () => {
  let release!: () => void;
  const original = task("task-1", "Feed");
  const list = vi.fn(async ({ owner, recordType }: { owner?: string; recordType?: string }) => owner === "accounting" && !recordType
    ? new Promise<DataPage>(resolve => { release = () => resolve(page([expense("expense-1")])); })
    : page(owner === "tasks" ? [original] : []));
  const transact = vi.fn(async (operationId: string, _farm: string, writes: Array<{ payload: unknown; expectedVersion: number | null }>) => ({
    operationId, replayed: false,
    records: writes.map(write => ({ ...original, ...write, payload: write.payload as object, recordVersion: (write.expectedVersion ?? 0) + 1 })),
  } satisfies DataTransactionResult));
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: "farm:home", readableOwners: ["tasks", "calendar", "accounting"] }),
    list, migrate: vi.fn(), transact,
  }, true);
  await runtime.start(localStorage);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  expect(runtime.ownerState("accounting")).toBe("loading");
  expect(runtime.writeCollection("tasks", "task", [{ id: "task-1", title: "Feed and water" }])).toBe(true);
  await runtime.flush();
  expect(transact).toHaveBeenCalledOnce();
  expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Feed and water" }]);
  release();
  await runtime.ensureOwner("accounting");
  expect(runtime.readCollection("tasks")).toEqual([{ id: "task-1", title: "Feed and water" }]);
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual([{ id: "expense-1", totalCents: 2500 }]);
});

it("isolates cached farm records across account switches and ignores the previous farm's late read", async () => {
  let releaseFirst!: (value: DataPage) => void;
  const firstFarmTask = task("task-a", "Farm A chores", "farm:a");
  const secondFarmTask = task("task-b", "Farm B chores", "farm:b");
  let farm = "farm:a";
  const list = vi.fn(async ({ owner, farmContextId, recordType }: { owner?: string; farmContextId: string; recordType?: string }) => {
    if (farmContextId === "farm:a" && owner === "accounting" && !recordType) {
      return new Promise<DataPage>(resolve => { releaseFirst = resolve; });
    }
    if (owner === "tasks") return page(farmContextId === "farm:a" ? [firstFarmTask] : [secondFarmTask]);
    return page();
  });
  const runtime = new DataPlatformRuntime({
    context: async () => ({ installationId: "i", farmContextId: farm, readableOwners: ["tasks", "calendar", "accounting"] }),
    list, migrate: vi.fn(), transact: vi.fn(),
  }, true);
  await runtime.start(localStorage);
  await vi.waitFor(() => expect(releaseFirst).toBeTypeOf("function"));
  expect(runtime.readCollection("tasks")).toEqual([firstFarmTask.payload]);
  runtime.discardCachedFarm();
  expect(() => runtime.readCollection("tasks")).toThrow("Account records were cleared");
  expect(() => runtime.writeCollection("tasks", "task", [])).toThrow("Account records were cleared");
  releaseFirst(page([expense("expense-a", "farm:a")]));
  farm = "farm:b";
  await runtime.start(localStorage);
  expect(runtime.readCollection("tasks")).toEqual([secondFarmTask.payload]);
  expect(runtime.cachedSourceRecord("tasks", "homestead.chores.v1", "task-a")).toBeNull();
  await runtime.ensureOwner("accounting");
  expect(runtime.readSourceCollection("accounting", "hearthland.expenses.v1")).toEqual([]);
});
