// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initializeContextAuthority } from "./contextModel";
import { productionDataPlatform } from "./dataPlatformRuntime";
import { completeTaskOccurrence } from "./taskOperations";
import { createTask } from "./taskRepository";
import { TodoPage } from "./TodoPage";
import type { Participant } from "./participants";

const account = { id: "owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
const owner: Participant = { id: "participant-owner", accountId: "owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); sessionStorage.clear(); document.body.innerHTML = "";
  initializeContextAuthority(localStorage);
  sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify(account));
  host = document.createElement("div"); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); vi.restoreAllMocks(); });

async function openTask(title: string) {
  const taskButton = [...document.querySelectorAll<HTMLButtonElement>(".task-open")].find((button) => button.textContent?.includes(title));
  expect(taskButton).toBeTruthy();
  await act(async () => taskButton!.click());
  return document.querySelector<HTMLElement>('.task-detail[role="dialog"]')!;
}

describe("completed task occurrence actions", () => {
  it("hides Delete occurrence on a completed task and keeps Reopen available", async () => {
    const task = createTask({ id: "task:done", occurrenceId: "task:done:occ", title: "Finished audit task", done: false, assigneeIds: [] });
    expect(completeTaskOccurrence(task.id, { actorId: owner.accountId, participants: [owner], surface: "tasks" }).ok).toBe(true);
    await act(async () => root.render(<TodoPage />));
    await act(async () => [...document.querySelectorAll("button")].find((button) => button.textContent === "completed")!.click());
    const dialog = await openTask("Finished audit task");
    expect(dialog).toBeTruthy();
    expect([...dialog.querySelectorAll("button")].some((button) => button.textContent?.includes("Delete occurrence"))).toBe(false);
    expect([...dialog.querySelectorAll("button")].some((button) => button.textContent?.includes("Reopen"))).toBe(true);
    expect(dialog.textContent).toContain("Append correction");
  });

  it("still offers Delete occurrence for an open task", async () => {
    createTask({ id: "task:open", occurrenceId: "task:open:occ", title: "Open audit task", done: false, assigneeIds: [] });
    await act(async () => root.render(<TodoPage />));
    const dialog = await openTask("Open audit task");
    expect([...dialog.querySelectorAll("button")].some((button) => button.textContent?.includes("Delete occurrence"))).toBe(true);
  });

  it("announces an operational error inside the open task detail dialog", async () => {
    createTask({ id: "task:error", occurrenceId: "task:error:occ", title: "Archive error task", done: false, assigneeIds: [] });
    vi.spyOn(window, "confirm").mockReturnValue(true);
    vi.spyOn(productionDataPlatform, "ensureWorkOwners").mockResolvedValue();
    vi.spyOn(productionDataPlatform, "runAtomic").mockRejectedValue(new Error("Could not archive this occurrence."));
    await act(async () => root.render(<TodoPage />));
    const dialog = await openTask("Archive error task");
    const destroy = [...dialog.querySelectorAll("button")].find((button) => button.textContent?.includes("Delete occurrence"))!;
    await act(async () => destroy.click());
    const alert = dialog.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Could not archive this occurrence.");
    expect(alert?.classList.contains("form-error")).toBe(true);
    expect(document.querySelector(".todo-page > .operational-error")).toBeNull();
  });
});
