// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { StartupRecovery } from "./StartupRecovery";
import { DataPlatformClient } from "./dataPlatform";
import { INSTALLED_RECORDS_ONLY_KEY } from "./dataPlatformRuntime";
beforeEach(() => { localStorage.clear(); (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; });
afterEach(() => vi.restoreAllMocks());
it("only skips import after an explicit choice, preserving browser data", async () => {
  localStorage.setItem("homestead.chores.v1", '[{"id":"synthetic-browser-task"}]');
  vi.spyOn(DataPlatformClient.prototype, "context").mockResolvedValue({ farmContextId: "farm:synthetic", installationId: "installation:synthetic" });
  const retry = vi.fn().mockResolvedValue(undefined), host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<StartupRecovery error="Browser records overlap" retry={retry} />));
    expect(localStorage.getItem(INSTALLED_RECORDS_ONLY_KEY)).toBeNull();
    await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Continue with installed records")!.click());
    expect(localStorage.getItem(INSTALLED_RECORDS_ONLY_KEY)).toBe("farm:synthetic");
    expect(localStorage.getItem("homestead.chores.v1")).toContain("synthetic-browser-task");
    expect(retry).toHaveBeenCalledOnce();
  } finally { await act(async () => root.unmount()); }
});
