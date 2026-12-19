// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  class LocalApiError extends Error {
    constructor(message: string, readonly status?: number) {
      super(message);
      this.name = "LocalApiError";
    }
  }
  const account = { id: "owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
  return {
    account,
    LocalApiError,
    bootstrapStatus: vi.fn(),
    currentAccount: vi.fn(),
    loadSessionAccount: vi.fn(),
    listAccounts: vi.fn(),
    createAccount: vi.fn(),
    deactivateAccount: vi.fn(),
    logout: vi.fn(),
    confirmAccountPassword: vi.fn(),
    startPlatform: vi.fn(),
    synchronizeAccountCache: vi.fn(),
  };
});

vi.mock("./userAccounts", () => ({
  LocalApiError: mocks.LocalApiError,
  bootstrapStatus: mocks.bootstrapStatus,
  currentAccount: mocks.currentAccount,
  loadSessionAccount: mocks.loadSessionAccount,
  listAccounts: mocks.listAccounts,
  createAccount: mocks.createAccount,
  deactivateAccount: mocks.deactivateAccount,
  logout: mocks.logout,
  confirmAccountPassword: mocks.confirmAccountPassword,
}));
vi.mock("./identityManagementModel", () => ({ synchronizeAccountCache: mocks.synchronizeAccountCache }));
vi.mock("./dataPlatformRuntime", () => ({ productionDataPlatform: { start: mocks.startPlatform } }));
vi.mock("./MembershipManagement", () => ({ MembershipManagement: () => null }));

import { UserAccountsPage } from "./UserAccountsPage";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.bootstrapStatus.mockReset().mockResolvedValue({ needs_owner: false });
  mocks.startPlatform.mockReset().mockResolvedValue(undefined);
  mocks.synchronizeAccountCache.mockReset();
  mocks.currentAccount.mockReset().mockResolvedValue(mocks.account);
  mocks.loadSessionAccount.mockReset().mockReturnValue(mocks.account);
  mocks.listAccounts.mockReset().mockResolvedValue([mocks.account]);
  mocks.createAccount.mockReset().mockResolvedValue(mocks.account);
  mocks.deactivateAccount.mockReset().mockResolvedValue(undefined);
  mocks.logout.mockReset().mockResolvedValue(undefined);
  mocks.confirmAccountPassword.mockReset().mockResolvedValue({ elevated_until: "2026-09-15" });
  document.body.innerHTML = "";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => root.unmount());

function setInput(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("account creation guidance", () => {
  it("does not update identity or enable account management until migration finishes", async () => {
    let ready!: () => void;
    mocks.startPlatform.mockImplementation(() => new Promise<void>(resolve => { ready=resolve; }));
    await act(async () => { root.render(<UserAccountsPage />); });
    expect(mocks.synchronizeAccountCache).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain("Add account");
    await act(async () => { ready(); });
    expect(mocks.synchronizeAccountCache).toHaveBeenCalledWith([mocks.account],mocks.account.id);
    expect(document.body.textContent).toContain("Add account");
  });
  it("lets a limited account sign out without writing shared identity or listing other accounts", async () => {
    const child = { ...mocks.account, id: "child", display_name: "Child", role: "child", permissions: { tasks: "participate" } };
    mocks.currentAccount.mockResolvedValue(child);
    mocks.loadSessionAccount.mockReturnValue(child);
    await act(async () => { root.render(<UserAccountsPage />); });
    expect(mocks.synchronizeAccountCache).not.toHaveBeenCalled();
    expect(mocks.listAccounts).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain("Signed in as child");
    expect(document.body.textContent).not.toContain("Add account");
    const signOut = [...document.querySelectorAll("button")].find(button => button.textContent === "Sign out")!;
    await act(async () => signOut.click());
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain("Sign in to manage users");
  });
  it("focuses deactivation confirmation and elevates before removing account access", async () => {
    const other = { ...mocks.account, id: "other", display_name: "Other user", role: "employee" };
    mocks.listAccounts.mockResolvedValueOnce([mocks.account, other]).mockResolvedValue([mocks.account, { ...other, active: false }]);
    await act(async () => { root.render(<UserAccountsPage />); await new Promise(resolve => setTimeout(resolve, 0)); });
    await act(async () => document.querySelector<HTMLButtonElement>('[aria-label="Deactivate Other user"]')!.click());
    const form = document.querySelector<HTMLFormElement>('[aria-label="Confirm account deactivation"]')!, password = form.querySelector("input")!;
    expect(document.activeElement).toBe(password);
    await act(async () => setInput(password, "Synthetic-password"));
    await act(async () => { form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await new Promise(resolve => setTimeout(resolve, 0)); });
    expect(mocks.confirmAccountPassword).toHaveBeenCalledWith("Synthetic-password");
    expect(mocks.deactivateAccount).toHaveBeenCalledWith("other");
    expect(mocks.confirmAccountPassword.mock.invocationCallOrder[0]).toBeLessThan(mocks.deactivateAccount.mock.invocationCallOrder[0]);
    expect(document.querySelector('[aria-label="Confirm account deactivation"]')).toBeNull();
    expect(document.body.textContent).toContain("history is retained");
  });
  it("dismisses the account form with Escape", async () => {
    await act(async () => { root.render(<UserAccountsPage />); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Add account"))!;

    add.focus();
    await act(async () => { add.click(); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const dialog = document.querySelector<HTMLFormElement>(".account-modal")!;
    expect(dialog).not.toBeNull();
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-label")).toBe("Add a person");
    expect(document.activeElement).toBe(dialog.querySelector('[aria-label="Close account form"]'));

    await act(async () => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(document.querySelector(".account-modal")).toBeNull();
    expect(document.activeElement).toBe(add);
  });

  it("does not promise unsupported VPN sign-in after creating an account", async () => {
    await act(async () => { root.render(<UserAccountsPage />); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const add = [...document.querySelectorAll("button")].find((button) => button.textContent?.includes("Add account"))!;
    await act(async () => add.click());
    expect(document.body.textContent).toContain("Choose the person");
    const profile = document.querySelector<HTMLDetailsElement>("details.account-profile-details");
    expect(profile?.open).toBe(false);
    expect(profile?.querySelector("summary")?.textContent).toContain("Optional profile details");
    const inputs = [...document.querySelectorAll<HTMLInputElement>(".account-modal input")];
    await act(async () => { setInput(inputs[0], "Taylor"); setInput(inputs[1], "taylor"); setInput(inputs[2], "correct-horse-battery"); });
    await act(async () => { document.querySelector<HTMLFormElement>(".account-modal")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(mocks.createAccount).toHaveBeenCalled();
    expect(mocks.confirmAccountPassword).toHaveBeenCalledOnce();
    expect(document.body.textContent).toContain("configured local account service");
    expect(document.body.textContent).not.toContain("VPN-connected device");
  });

  it("returns an expired session to sign-in instead of showing a service outage", async () => {
    mocks.currentAccount.mockRejectedValueOnce(new mocks.LocalApiError("Sign in to continue.", 401));

    await act(async () => { root.render(<UserAccountsPage />); await new Promise((resolve) => setTimeout(resolve, 0)); });

    expect(document.body.textContent).toContain("Sign in to manage users");
    expect(document.body.textContent).not.toContain("Account service unavailable");
    expect(document.body.textContent).not.toContain("Start the local account service");
  });
});
