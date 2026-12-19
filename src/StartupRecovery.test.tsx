// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as userAccounts from "./userAccounts";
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

it("offers account switching after an authorization startup failure without changing import choices", async () => {
  vi.spyOn(userAccounts, "loadSessionAccount").mockReturnValue({ id: "limited" } as userAccounts.UserAccount);
  const logout = vi.spyOn(userAccounts, "logout").mockResolvedValue(undefined);
  const retry = vi.fn().mockResolvedValue(undefined), host = document.createElement("div"), root = createRoot(host);
  try {
    await act(async () => root.render(<StartupRecovery error="The account cannot view this record owner." retry={retry} />));
    await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Sign out and use another account")!.click());
    expect(logout).toHaveBeenCalledOnce();
    expect(retry).toHaveBeenCalledOnce();
    expect(window.location.hash).toBe("#setup/users");
    expect(localStorage.getItem(INSTALLED_RECORDS_ONLY_KEY)).toBeNull();
  } finally { await act(async () => root.unmount()); }
});
