// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DataPlatformRuntime } from "./dataPlatformRuntime";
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
