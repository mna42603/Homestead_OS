// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { useWorkPage, WorkPageControls } from "./useWorkPage";
import type { DataPage, DataRecord } from "./dataPlatform";

let host: HTMLDivElement, root: Root;
const page = (ids: string[], cursor: string | null = null): DataPage => ({ items: ids.map(id => ({ id, payload: { id } }) as DataRecord), nextCursor: cursor, limit: 2, coverage: "filtered" });
function View({ categoryId = "" }) {
  const work = useWorkPage({ owner: "tasks", workView: "current", categoryId, limit: 2 }, () => [] as { id: string }[], record => record.payload as { id: string });
  return <><ul>{work.items.map(item => <li key={item.id}>{item.id}</li>)}</ul><WorkPageControls page={work} label="tasks"/></>;
}
beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });
const click = async () => { await act(async () => host.querySelector<HTMLButtonElement>("button")!.click()); };

it("loads only one page, keeps prior rows on failure, and retries the same next cursor", async () => {
  const query = vi.spyOn(productionDataPlatform, "queryWork").mockResolvedValueOnce(page(["one", "two"], "two")).mockRejectedValueOnce(new Error("Temporary connection failure")).mockResolvedValueOnce(page(["three"]));
  await act(async () => root.render(<View/>));
  expect(query).toHaveBeenCalledTimes(1);
  expect(host.querySelectorAll("li")).toHaveLength(2);
  await click();
  expect(host.textContent).toContain("Temporary connection failure");
  expect(host.querySelectorAll("li")).toHaveLength(2);
  await click();
  expect([...host.querySelectorAll("li")].map(item => item.textContent)).toEqual(["one", "two", "three"]);
  expect(query.mock.calls.slice(1).map(([input]) => input.afterId)).toEqual(["two", "two"]);
});

it("cancels obsolete filter reads and ignores their late response", async () => {
  let finish!: (page: DataPage) => void;
  const query = vi.spyOn(productionDataPlatform, "queryWork").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(page(["new-filter"]));
  await act(async () => root.render(<View categoryId="old"/>));
  await act(async () => root.render(<View categoryId="new"/>));
  expect(query.mock.calls[0][1]?.aborted).toBe(true);
  await act(async () => finish(page(["stale-filter"])));
  expect(host.textContent).toContain("new-filter");
  expect(host.textContent).not.toContain("stale-filter");
});
