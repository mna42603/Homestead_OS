import { expect, it, vi } from "vitest";
import type { OperationResult } from "./taskOperations";
import { runOverviewChoreAction } from "./overviewChoreAction";

const success = { ok: true, task: {}, schedule: null, nextOccurrence: null } as OperationResult;
const failure = { ok: false, code: "duplicate-completion", message: "Already finished." } as OperationResult;

function harness(overrides: Partial<Parameters<typeof runOverviewChoreAction>[0]> = {}) {
  const calls: string[] = [];
  const input = {
    done: false,
    needsDetails: false,
    serverCompletion: false,
    openWork: () => calls.push("open"),
    completeOnServer: async () => { calls.push("server"); return success; },
    ensureReady: async () => { calls.push("ready"); },
    runAtomic: async <T>(change: () => T) => { calls.push("atomic"); return change(); },
    completeLocal: () => { calls.push("local"); return success; },
    reopenLocal: () => { calls.push("reopen"); return success; },
    ...overrides,
  };
  return { calls, input };
}

it("opens the work form when a task needs checklist, meter, or approval details", async () => {
  const { calls, input } = harness({ needsDetails: true, serverCompletion: true });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "", changed: false });
  expect(calls).toEqual(["open"]);
});

it("completes a simple database task through the local service without loading full history first", async () => {
  const { calls, input } = harness({ serverCompletion: true });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "", changed: true });
  expect(calls).toEqual(["server"]);
});

it("shows a service failure on the home screen", async () => {
  const { input } = harness({ serverCompletion: true, completeOnServer: async () => { throw new Error("The local service did not respond."); } });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "The local service did not respond.", changed: false });
});

it("loads task history before a browser-local completion and keeps the failure message", async () => {
  const { calls, input } = harness({
    runAtomic: async (change) => change(),
    completeLocal: () => failure,
  });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "Already finished.", changed: false });
  expect(calls).toEqual(["ready"]);
});

it("turns a still-loading save into a visible message", async () => {
  const { input } = harness({ ensureReady: async () => { throw new Error("These records are still loading. Wait before saving changes."); } });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "These records are still loading. Wait before saving changes.", changed: false });
});

it("reopens a finished task only after history is ready", async () => {
  const { calls, input } = harness({ done: true, serverCompletion: true });
  await expect(runOverviewChoreAction(input)).resolves.toEqual({ error: "", changed: true });
  expect(calls).toEqual(["ready", "atomic", "reopen"]);
});
