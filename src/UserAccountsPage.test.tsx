// @vitest-environment jsdom

import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const account = { id: "owner", username: "owner", display_name: "Owner", role: "owner", birth_date: null, sex: null, color: "#345678", permissions: { "*": "manage" }, active: true, created_at: "2026-01-01", updated_at: "2026-01-01" } as const;
  return { account, createAccount: vi.fn(async () => account) };
});

vi.mock("./userAccounts", () => ({
  bootstrapStatus: vi.fn(async () => ({ needs_owner: false })),
  currentAccount: vi.fn(async () => mocks.account),
  loadSessionAccount: vi.fn(() => mocks.account),
  listAccounts: vi.fn(async () => [mocks.account]),
  createAccount: mocks.createAccount,
  deactivateAccount: vi.fn(async () => undefined),
  logout: vi.fn(async () => undefined),
}));
vi.mock("./identityManagementModel", () => ({ synchronizeAccountCache: vi.fn() }));
vi.mock("./MembershipManagement", () => ({ MembershipManagement: () => null }));

import { UserAccountsPage } from "./UserAccountsPage";

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;

beforeEach(() => {
  (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  mocks.createAccount.mockClear();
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
  it("does not promise unsupported VPN sign-in after creating an account", async () => {
    await act(async () => { root.render(<UserAccountsPage />); await new Promise((resolve) => setTimeout(resolve, 0)); });
    const add = [...host.querySelectorAll("button")].find((button) => button.textContent?.includes("Add account"))!;
    await act(async () => add.click());
    expect(host.textContent).toContain("Choose the person’s role and sign-in details first."); const profile = host.querySelector<HTMLDetailsElement>("details.account-profile-details"); expect(profile?.open).toBe(false); expect(profile?.querySelector("summary")?.textContent).toContain("Optional profile details"); const inputs = [...host.querySelectorAll<HTMLInputElement>(".account-modal input")];
    await act(async () => { setInput(inputs[0], "Taylor"); setInput(inputs[1], "taylor"); setInput(inputs[2], "correct-horse-battery"); });
    await act(async () => { host.querySelector<HTMLFormElement>(".account-modal")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })); await new Promise((resolve) => setTimeout(resolve, 0)); });
    expect(mocks.createAccount).toHaveBeenCalled();
    expect(host.textContent).toContain("configured local account service");
    expect(host.textContent).not.toContain("VPN-connected device");
  });
});