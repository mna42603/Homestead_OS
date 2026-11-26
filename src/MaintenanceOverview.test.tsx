// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MaintenanceOverview } from "./MaintenanceOverview";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { completeTaskWork } from "./taskOperations";
import type { DataRecord } from "./dataPlatform";

vi.mock("./taskOperations", async () => {
  const actual = await vi.importActual<typeof import("./taskOperations")>("./taskOperations");
  return { ...actual, completeTaskWork: vi.fn() };
});

afterEach(() => { vi.clearAllMocks(); document.body.innerHTML = ""; });

const taskRecord = { id: "task-1", payload: { id: "task-1", title: "Oil change", done: false, dueDate: "2026-11-01", status: "open", source: "manual" } } as DataRecord;

it("completes a simple maintenance task from the home list and shows the result", async () => {
  vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
  vi.spyOn(productionDataPlatform, "queryWork").mockResolvedValue({ items: [taskRecord], nextCursor: null, limit: 6, coverage: "filtered" });
  vi.mocked(completeTaskWork).mockResolvedValue({ ok: true, task: { verificationRequired: false }, schedule: null, nextOccurrence: null } as Awaited<ReturnType<typeof completeTaskWork>>);
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  await act(async () => root.render(<MaintenanceOverview />));
  const complete = [...host.querySelectorAll("button")].find(button => button.textContent === "Complete");
  expect(complete).toBeTruthy();
  await act(async () => complete!.click());
  expect(completeTaskWork).toHaveBeenCalledWith("task-1", expect.objectContaining({ surface: "overview" }));
  expect(host.textContent).toContain("Maintenance completed.");
  await act(async () => root.unmount());
});

it("keeps a maintenance save failure on the home page", async () => {
  vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
  vi.spyOn(productionDataPlatform, "queryWork").mockResolvedValue({ items: [taskRecord], nextCursor: null, limit: 6, coverage: "filtered" });
  vi.mocked(completeTaskWork).mockRejectedValue(new Error("The local service did not respond."));
  const host = document.createElement("div"); document.body.append(host); const root = createRoot(host);
  await act(async () => root.render(<MaintenanceOverview />));
  const complete = [...host.querySelectorAll("button")].find(button => button.textContent === "Complete")!;
  await act(async () => complete.click());
  expect(host.textContent).toContain("The local service did not respond.");
  await act(async () => root.unmount());
});
