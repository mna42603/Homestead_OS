// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { DataPlatformClient } from "./dataPlatform";
import { localApiRequest } from "./localApi";

vi.mock("./localApi", () => ({ localApiRequest: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it("requests one bounded current-work page without introducing an overdue cutoff", async () => {
  const page = { items: [], nextCursor: "cursor:next", limit: 25, coverage: "filtered" };
  vi.mocked(localApiRequest).mockResolvedValue(page);
  expect(await new DataPlatformClient().queryWork({ farmContextId: "farm:home", owner: "tasks", workView: "current", limit: 25, afterId: "cursor:prior" })).toEqual(page);
  const url = new URL(String(vi.mocked(localApiRequest).mock.calls[0][0]), "http://localhost");
  expect(Object.fromEntries(url.searchParams)).toEqual({ farmContextId: "farm:home", owner: "tasks", workView: "current", limit: "25", afterId: "cursor:prior" });
});

it("sends the inclusive Calendar window and rejects an older host that ignores filters", async () => {
  vi.mocked(localApiRequest).mockResolvedValue({ items: [], nextCursor: null, limit: 100 });
  await expect(new DataPlatformClient().queryWork({ farmContextId: "farm:home", owner: "calendar", workView: "calendar", fromDate: "2026-09-19", throughDate: "2026-09-25" })).rejects.toThrow("Update the local service");
  const url = new URL(String(vi.mocked(localApiRequest).mock.calls[0][0]), "http://localhost");
  expect(url.searchParams.get("fromDate")).toBe("2026-09-19");
  expect(url.searchParams.get("throughDate")).toBe("2026-09-25");
});

it("requests one bounded search page and rejects an older host that ignores search", async () => {
  const page = { items: [], nextCursor: null, limit: 30, coverage: "filtered" };
  vi.mocked(localApiRequest).mockResolvedValueOnce(page).mockResolvedValueOnce({ items: [], nextCursor: null, limit: 30 });
  expect(await new DataPlatformClient().searchRecords({ farmContextId: "farm:home", owner: "tasks", search: "fence", limit: 30 })).toEqual(page);
  const url = new URL(String(vi.mocked(localApiRequest).mock.calls[0][0]), "http://localhost");
  expect(Object.fromEntries(url.searchParams)).toEqual({ farmContextId: "farm:home", owner: "tasks", search: "fence", limit: "30" });
  await expect(new DataPlatformClient().searchRecords({ farmContextId: "farm:home", owner: "calendar", search: "fence" })).rejects.toThrow("Update the local service");
});
