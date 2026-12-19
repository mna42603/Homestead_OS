// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FieldWorkPanel } from "./FieldWorkPanel";
import type { Participant } from "./participants";
import { createTask, getTask, listTasks } from "./taskRepository";
import { getScheduleByTask, loadSchedule } from "./scheduling";
import { completeTaskOccurrence, createManualTask, taskActionPermission, taskCreationPermission, taskNeedsCompletionDetails } from "./taskOperations";
import { createManualTaskWork } from "./taskOperations";
import { productionDataPlatform } from "./dataPlatformRuntime";

const owner: Participant = { id: "participant-owner", accountId: "account-owner", displayName: "Owner", color: "#345", type: "owner", active: true, updatedAt: "", inactiveLabel: "Owner" };
const child: Participant = { ...owner, id: "participant-child", accountId: "account-child", type: "dependent", displayName: "Child" };
const participants = [owner, child];
const context = (actorId: string | null = owner.accountId) => ({ actorId, participants, surface: "overview" as const });
const input = (id = "manual") => ({ id, occurrenceId: `${id}:occurrence`, title: "Check pasture fence", done: false });
let host: HTMLDivElement;
let mounted: Root | undefined;

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear();
  host = document.createElement("div"); document.body.append(host);
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => { if (mounted) act(() => mounted!.unmount()); mounted = undefined; host.remove(); vi.useRealTimers(); });

describe("manual task journey", () => {
  it("creates one Task and its Schedule atomically without hydrating either owner", async () => {
    const paged = vi.spyOn(productionDataPlatform, "usesPagedWork", "get").mockReturnValue(true);
    const commit = vi.spyOn(productionDataPlatform, "commitSourceRecords").mockResolvedValue();
    const hydrate = vi.spyOn(productionDataPlatform, "ensureWorkOwners");
    try {
      const task = await createManualTaskWork({ ...input("bounded"), dueDate: "2026-10-02", dueTime: "09:00", recurrence: "weekly", checklist: ["Close gate"], verificationRequired: true }, context());
      expect(commit).toHaveBeenCalledTimes(1);
      const changes = commit.mock.calls[0][0];
      expect(changes).toHaveLength(2);
      expect(changes.map(change => change.expectedVersion)).toEqual([0, 0]);
      expect(changes[0]).toMatchObject({ owner: "tasks", value: { id: "bounded", creatorId: owner.id, scheduleId: task.scheduleId, dueDate: "2026-10-02", checklist: ["Close gate"], verificationRequired: true } });
      expect(changes[1]).toMatchObject({ owner: "scheduling", value: { id: task.scheduleId, taskId: "bounded", occurrenceId: "bounded:occurrence", recurrence: "weekly", time: "09:00", dueDate: "2026-10-02" } });
      expect(hydrate).not.toHaveBeenCalled();
    } finally { paged.mockRestore(); commit.mockRestore(); hydrate.mockRestore(); }
  });

  it("rejects missing, inactive and non-manager creators before saving work or a schedule", () => {
    expect(() => createManualTask(input(), context(null))).toThrow("Sign in");
    expect(() => createManualTask(input(), { ...context(), participants: [{ ...owner, active: false }] })).toThrow("inactive");
    expect(() => createManualTask(input(), context(child.accountId))).toThrow("owner or adult manager");
    expect(listTasks()).toHaveLength(0); expect(loadSchedule()).toHaveLength(0);
  });

  it("uses the known participant and local date without inventing an assignee or clock time", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 8, 13, 23, 30));
    const task = createManualTask(input(), context());
    expect(task).toMatchObject({ creatorId: owner.id, dueDate: "2026-09-13", dueTime: "", assigneeIds: [], source: "manual" });
    expect(getScheduleByTask(task.id)?.dueDate).toBe("2026-09-13");
    expect(createManualTask(input(), context()).id).toBe(task.id);
    expect(listTasks()).toHaveLength(1); expect(loadSchedule()).toHaveLength(1);
  });

  it("retains an explicit date and existing work context, then logs completion and schedule once", () => {
    const task = createManualTask({ ...input(), dueDate: "2026-10-02", workInstructions: "Check the north gate", requiredEquipment: ["Gloves"] }, context());
    expect(task).toMatchObject({ dueDate: "2026-10-02", workInstructions: "Check the north gate", requiredEquipment: ["Gloves"] });
    expect(taskNeedsCompletionDetails(task)).toBe(false);
    expect(completeTaskOccurrence(task.id, context()).ok).toBe(true);
    expect(getTask(task.id)?.completionHistory).toMatchObject([{ completedById: owner.id, source: "overview", occurrenceId: task.occurrenceId }]);
    expect(getScheduleByTask(task.id)?.state).toBe("completed");
    expect(completeTaskOccurrence(task.id, context())).toMatchObject({ ok: false, code: "duplicate-completion" });
    expect(getTask(task.id)?.completionHistory).toHaveLength(1);
  });

  it("routes work with configured steps or verification through details", () => {
    expect(taskNeedsCompletionDetails(createTask({ ...input("steps"), checklist: ["Close the gate"] }))).toBe(true);
    expect(taskNeedsCompletionDetails(createTask({ ...input("verify"), verificationRequired: true }))).toBe(true);
  });

  it("requires configured steps and saves their confirmation with the single completion", () => {
    const task = createManualTask({ ...input("checklist"), checklist: ["Close the gate", "Check the latch"] }, context());
    expect(completeTaskOccurrence(task.id, context())).toMatchObject({ ok: false, code: "invalid-state" });
    expect(getTask(task.id)?.completionHistory).toHaveLength(0);
    expect(completeTaskOccurrence(task.id, { ...context(), checkedSteps: ["Close the gate", "Check the latch"] }).ok).toBe(true);
    expect(getTask(task.id)?.completionHistory[0].checkedSteps).toEqual(["Close the gate", "Check the latch"]);
  });

  it("does not substitute a cached signed-in account for an explicitly absent actor", () => {
    sessionStorage.setItem("hearthland.auth.account.v1", JSON.stringify({ id: owner.accountId }));
    expect(taskCreationPermission(context(null))).toMatchObject({ ok: false, code: "actor-unavailable" });
  });
});

describe("field completion uses the shared permission and history rules", () => {
  it("lets an eligible household participant finish unassigned work without a second log form", async () => {
    const task = createManualTask({ ...input(), visibility: "household" }, context());
    expect(taskActionPermission(task, context(child.accountId), "complete").ok).toBe(true);
    const onResult = vi.fn();
    act(() => { mounted = createRoot(host); mounted.render(<FieldWorkPanel task={task} actor={child} participants={participants} viewer={child} manager={false} surface="tasks" onResult={onResult} />); });
    const optional = host.querySelector("details");
    expect(optional?.open).toBe(false);
    const complete = [...host.querySelectorAll("button")].find(button => button.textContent === "Complete work")!;
    expect(complete.disabled).toBe(false);
    await act(async () => complete.click());
    expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ ok: true }));
    expect(getTask(task.id)?.completionHistory).toMatchObject([{ completedById: child.id, notes: "", actualDurationMinutes: null }]);
    expect(getScheduleByTask(task.id)?.state).toBe("completed");
  });

  it("explains missing identity and provides sign-in rather than an unexplained disabled action", () => {
    const task = createTask(input());
    act(() => { mounted = createRoot(host); mounted.render(<FieldWorkPanel task={task} actor={null} participants={[]} viewer={null} manager={false} surface="tasks" onResult={() => undefined} />); });
    expect(host.querySelector('a[href="#setup/users"]')?.textContent).toBe("Open sign in");
    expect([...host.querySelectorAll("button")].find(button => button.textContent === "Complete work")?.disabled).toBe(true);
  });
});
