import type { OperationResult } from "./taskOperations";

export type OverviewChoreOutcome = { error: string; changed: boolean };

/** Home-screen checkbox. Tasks that need extra evidence open the work form. Everything else saves, and a failure stays on this page. */
export async function runOverviewChoreAction(input: {
  done: boolean;
  needsDetails: boolean;
  serverCompletion: boolean;
  openWork: () => void;
  completeOnServer: () => Promise<OperationResult>;
  ensureReady: () => Promise<void>;
  runAtomic: <T>(change: () => T) => Promise<T>;
  completeLocal: () => OperationResult;
  reopenLocal: () => OperationResult;
}): Promise<OverviewChoreOutcome> {
  if (!input.done && input.needsDetails) {
    input.openWork();
    return { error: "", changed: false };
  }
  try {
    if (!input.done && input.serverCompletion) {
      const operation = await input.completeOnServer();
      return { error: operation.ok ? "" : operation.message, changed: operation.ok };
    }
    await input.ensureReady();
    await input.runAtomic(() => {
      const value = input.done ? input.reopenLocal() : input.completeLocal();
      if (!value.ok) throw new Error(value.message);
      return value;
    });
    return { error: "", changed: true };
  } catch (reason) {
    return { error: reason instanceof Error ? reason.message : "Could not save this task.", changed: false };
  }
}
