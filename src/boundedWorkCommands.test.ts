// @vitest-environment jsdom
import { expect, it, vi } from "vitest";
import { DataPlatformRuntime } from "./dataPlatformRuntime";
import type { DataWrite } from "./dataPlatform";

it("saves one record without hydrating history and retries the same lost-response operation", async () => {
  localStorage.clear();
  const list = vi.fn(async (_input: { owner?: string }) => ({ items: [], nextCursor: null, limit: 100 }));
  const transact = vi.fn().mockRejectedValueOnce(new Error("Response lost")).mockImplementation(async (operationId: string, farmContextId: string, writes: DataWrite[]) => ({ operationId, replayed: true, records: writes.map(write => ({ ...write, farmContextId, recordVersion: 1, createdAt: "2026-09-19", updatedAt: "2026-09-19", deletedAt: null })) }));
  const runtime = new DataPlatformRuntime({ context: async () => ({ installationId: "test", farmContextId: "farm:test", readableOwners: ["calendar"] }), list, queryWork: async () => ({ items: [], nextCursor: null, limit: 100, coverage: "filtered" }), migrate: vi.fn(), transact }, true);
  await runtime.start(localStorage);
  await expect(runtime.commitSourceRecord("calendar", "hearthland.calendar.events.v1", "calendar-event", { id: "visit", title: "Visit" }, 0)).rejects.toThrow("Response lost");
  await runtime.retryWrites();
  expect(transact.mock.calls[0]).toEqual(transact.mock.calls[1]);
  expect(transact.mock.calls[1][2]).toHaveLength(1);
  expect(transact.mock.calls[1][2][0]).toMatchObject({ expectedVersion: 0, status: "active", sourceRecordId: "visit" });
  expect(list.mock.calls.some(([input]) => input.owner === "calendar")).toBe(false);
  expect(runtime.ownerState("calendar")).toBe("pending");
  expect(runtime.cachedSourceRecord("calendar", "hearthland.calendar.events.v1", "visit")).toEqual({ id: "visit", title: "Visit" });
});