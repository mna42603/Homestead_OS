// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FieldWorkPanel } from "./FieldWorkPanel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import * as api from "./localApi";
import { createTask } from "./taskRepository";
import type { Participant } from "./participants";
import type { Task } from "./taskDomain";

const worker: Participant = { id: "worker", accountId: "worker-account", type: "employee", displayName: "Worker", color: "#345", active: true, updatedAt: "", inactiveLabel: "Worker" };
const context = { assetSnapshot: { id: "asset", name: "Current tractor" }, locationSnapshot: { id: "barn", name: "Current barn" }, readingRequirement: { kind: "hours", latest: { value: 100 } } };
let host: HTMLDivElement, root: Root, task: Task;
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  productionDataPlatform.state = "compatibility";
  task = createTask({ id: "service", title: "QA oil service", done: false, source: "property", sourceRecordId: "asset", sourceRoutineId: "plan", primaryAssetId: "asset", assigneeIds: [worker.id] });
  productionDataPlatform.state = "authoritative";
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { act(() => root.unmount()); host.remove(); productionDataPlatform.state = "compatibility"; vi.restoreAllMocks(); });
const render = (actor = worker) => root.render(<FieldWorkPanel task={task} actor={actor} participants={[worker, actor]} viewer={actor} manager={false} surface="tasks" onResult={() => undefined} />);
const submit = () => [...host.querySelectorAll("button")].find(button => button.textContent === "Complete work")!;

it("shows scoped current work details and meter input without reading the private maintenance repository", async () => {
  const read = productionDataPlatform.readDocument.bind(productionDataPlatform);
  vi.spyOn(productionDataPlatform, "readDocument").mockImplementation((owner, key) => { if (owner === "property") throw new Error("Private Property document"); return read(owner, key); });
  let resolve!: (value: typeof context) => void;
  vi.spyOn(api, "localApiRequest").mockReturnValue(new Promise(done => { resolve = done; }));
  act(() => render()); expect(submit().disabled).toBe(true);
  await act(async () => { resolve(context); });
  expect(host.textContent).toContain("Current tractor"); expect(host.textContent).toContain("Current barn");
  expect(host.textContent).toContain("Previous: 100"); expect(submit().disabled).toBe(false);
  await act(async () => submit().click());
  expect(host.textContent).toContain("Enter the current hours reading");
  expect(api.localApiRequest).toHaveBeenCalledTimes(1);
});

it("keeps completion disabled when current work details fail and provides a retry", async () => {
  vi.spyOn(api, "localApiRequest").mockRejectedValueOnce(new Error("Service unavailable")).mockResolvedValue(context);
  await act(async () => render()); expect(submit().disabled).toBe(true); expect(host.textContent).toContain("Service unavailable");
  await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Retry work details")!.click());
  expect(submit().disabled).toBe(false); expect(host.textContent).toContain("Current tractor");
});

it("discards a work-context response after switching participants", async () => {
  let resolve!: (value: typeof context) => void;
  vi.spyOn(api, "localApiRequest").mockReturnValue(new Promise(done => { resolve = done; }));
  act(() => render());
  act(() => render({ ...worker, id: "unassigned", accountId: "another-account" }));
  await act(async () => { resolve(context); });
  expect(host.textContent).not.toContain("Current tractor");
  expect(host.textContent).toContain("not assigned or authorized");
});
