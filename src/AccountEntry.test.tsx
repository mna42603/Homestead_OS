// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const api = vi.hoisted(() => ({ bootstrapStatus: vi.fn(), login: vi.fn(), bootstrapOwner: vi.fn(), localApiRequest: vi.fn(), confirmAccountPassword: vi.fn() }));
vi.mock("./userAccounts", () => api);
import { AccountEntry, signedInDestination } from "./AccountEntry";
let host: HTMLDivElement, root: ReturnType<typeof createRoot>;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.resetAllMocks();
  host = document.createElement("div"); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); });
it("shows editable sign-in fields while the host check is still pending", async () => {
  let finish!: (value: {needs_owner:boolean}) => void;
  api.bootstrapStatus.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  await act(async () => root.render(<AccountEntry />));
  expect(host.querySelector<HTMLInputElement>('input[name="username"]')?.disabled).toBe(false);
  expect(host.querySelector('button[type="submit"]')?.hasAttribute("disabled")).toBe(true);
  expect(host.textContent).toContain("Connecting to your homestead");
  expect(api.localApiRequest).not.toHaveBeenCalled();
  await act(async () => finish({ needs_owner:false }));
  expect(host.querySelector('button[type="submit"]')?.hasAttribute("disabled")).toBe(false);
  expect(host.textContent).toContain("Forgot your owner password?");
});
it("offers retry for host failure and supports first-owner setup afterward", async () => {
  api.bootstrapStatus.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({needs_owner:true});
  await act(async () => root.render(<AccountEntry />));
  expect(host.textContent).toContain("Cannot reach your homestead");
  await act(async () => [...host.querySelectorAll("button")].find(button => button.textContent === "Retry connection")!.click());
  expect(host.textContent).toContain("Create the homestead owner");
  expect(host.querySelector('input[name="password"]')?.getAttribute("minlength")).toBe("10");
  expect(host.querySelector('input[name="bootstrapToken"]')).not.toBeNull();
});

it("opens daily work after ordinary sign-in and preserves intentional deep links", () => {
  expect(signedInDestination("")).toBe("#tasks");
  expect(signedInDestination("#setup/users")).toBe("#tasks");
  expect(signedInDestination("#calendar")).toBe("#calendar");
  expect(signedInDestination("", true)).toBe("#setup/profile");
});
